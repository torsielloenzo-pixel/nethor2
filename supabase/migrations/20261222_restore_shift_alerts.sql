-- Rétablir uniquement les changements d'horaires dans NETHOR.
-- Les autres canaux et préférences individuelles restent inchangés.
alter table public.notification_controls add column if not exists shift_portal_enabled boolean;
update public.notification_controls c set shift_portal_enabled=true
where c.enabled=false and c.shift_portal_enabled is null
  and (c.updated_at at time zone 'Europe/Paris')::date=date '2026-10-14'
  and exists(select from public.profiles p where p.id=c.user_id and p.account_enabled);

create or replace function private.portal_control_for_kind(p_user uuid,p_kind text)
returns boolean language sql stable security definer set search_path=''
as $$
 select coalesce((
  select case when p_kind='planning_shift_change' then coalesce(c.shift_portal_enabled,c.enabled)
              else c.enabled end
  from public.notification_controls c where c.user_id=p_user
 ),true);
$$;
revoke all on function private.portal_control_for_kind(uuid,text) from public,anon,authenticated;

create or replace function private.notification_enabled_for(p_user uuid,p_kind text)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
 with k as (
   select private.notification_rule_for_kind(p_kind) as rule_key
 )
 select
   private.portal_control_for_kind(p_user,p_kind)
   and case
     when (select rule_key from k) is null then true
     else coalesce((select nr.enabled from public.notification_rules nr where nr.key=(select rule_key from k)),true)
   end
   and case
     when p_kind='planning_shift_change' then
       coalesce(
         (
           select np.enabled and np.portal_enabled
           from public.notification_preferences np
           where np.user_id=p_user and np.rule_key='planning_changes'
         ),
         (
           select nr.default_user_enabled and nr.portal_enabled
           from public.notification_rules nr
           where nr.key='planning_changes'
         ),
         true
       )
     else true
   end;
$$;
revoke all on function private.notification_enabled_for(uuid,text) from public,anon,authenticated;

create or replace function private.enforce_notification_control()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
begin
  if not private.portal_control_for_kind(new.user_id,new.kind) then
    return null;
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_notification_control() from public,anon,authenticated;

create or replace function private.filter_planning_notification_portal()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  v_rule_key text;
  v_global_enabled boolean;
  v_global_portal_enabled boolean;

  v_portal_enabled boolean;
begin
  v_rule_key := case
    when new.kind = any(array['manual_edit','import_new','import_replace','reset_day','reset_week','planning_shift_change']) then 'planning_changes'
    when new.kind = 'chat_direct' then 'direct_message'
    when new.kind = any(array['chat_group','chat_general','chat_message']) then 'group_message'
    when new.kind = any(array['absence_request','absence_decision']) then 'absence'
    when new.kind = 'admin_message' then 'admin_message'
    when new.kind = 'app_update' then 'app_update'
    when new.kind = 'maintenance' then 'maintenance'
    when new.kind = 'password_reset_request' then 'security'
    else null
  end;

  if v_rule_key is null then return new; end if;

  select r.enabled,r.portal_enabled
    into v_global_enabled,v_global_portal_enabled
    from public.notification_rules r
   where r.key=v_rule_key;

  if v_global_enabled is false or v_global_portal_enabled is false then
    return null;
  end if;

  if not private.portal_control_for_kind(new.user_id,new.kind) then
    return null;
  end if;

  select p.portal_enabled into v_portal_enabled
    from public.notification_preferences p
   where p.user_id=new.user_id and p.rule_key=v_rule_key;
  if v_portal_enabled is false then
    return null;
  end if;

  return new;
end;
$$;
revoke all on function private.filter_planning_notification_portal() from public,anon,authenticated;

create or replace function private.notify_planning_shift_changes()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  v_target record;
  v_names text[];
  v_old_index integer;
  v_new_index integer;
  v_day date;
  v_old_cells jsonb;
  v_new_cells jsonb;
  v_old_start integer;
  v_new_start integer;
  v_old_slot integer;
  v_new_slot integer;
  v_old_label text;
  v_new_label text;
  v_today date := (current_timestamp at time zone 'Europe/Paris')::date;
  v_rule_enabled boolean;
  v_rule_portal_enabled boolean;
  v_default_user_enabled boolean;
begin
  if old.data is not distinct from new.data then return new; end if;

  select r.enabled,r.portal_enabled,r.default_user_enabled
    into v_rule_enabled,v_rule_portal_enabled,v_default_user_enabled
    from public.notification_rules r
   where r.key='planning_changes';

  if v_rule_enabled is false or v_rule_portal_enabled is false then
    return new;
  end if;

  for v_target in
    select p.id,p.display_name,p.planning_name,p.planning_aliases
    from public.profiles p
    left join public.notification_preferences pref
      on pref.user_id=p.id and pref.rule_key='planning_changes'
    where p.account_enabled=true
      and private.portal_control_for_kind(p.id,'planning_shift_change')
      and coalesce(pref.enabled,v_default_user_enabled,true)=true
      and coalesce(pref.portal_enabled,v_rule_portal_enabled,true)=true
  loop
    select array(
      select distinct private.nethor_planning_name_key(v)
      from unnest(
        array_remove(array[v_target.planning_name,v_target.display_name],null)
        || coalesce(v_target.planning_aliases,'{}'::text[])
      ) names(v)
      where private.nethor_planning_name_key(v)<>''
      order by private.nethor_planning_name_key(v)
    ) into v_names;

    if cardinality(v_names)=0 then continue; end if;

    v_old_index:=null;
    v_new_index:=null;

    select (e.ord-1)::integer into v_old_index
      from jsonb_array_elements(coalesce(old.data->'employees','[]'::jsonb)) with ordinality e(item,ord)
      where private.nethor_planning_name_key(e.item->>'name')=any(v_names)
      order by e.ord limit 1;

    select (e.ord-1)::integer into v_new_index
      from jsonb_array_elements(coalesce(new.data->'employees','[]'::jsonb)) with ordinality e(item,ord)
      where private.nethor_planning_name_key(e.item->>'name')=any(v_names)
      order by e.ord limit 1;

    if v_old_index is null and v_new_index is null then continue; end if;

    v_old_start:=round(coalesce(nullif(old.data->>'startTime','')::numeric,6)*60)::integer;
    v_new_start:=round(coalesce(nullif(new.data->>'startTime','')::numeric,6)*60)::integer;
    v_old_slot:=coalesce(nullif(old.data->>'slotMinutes','')::integer,15);
    v_new_slot:=coalesce(nullif(new.data->>'slotMinutes','')::integer,15);

    for v_day in
      select gs::date
      from generate_series(new.week_start,new.week_start+6,interval '1 day') gs
    loop
      if v_day<v_today then continue; end if;

      v_old_cells:=case
        when v_old_index is null then '[]'::jsonb
        else coalesce(old.data->'days'->(v_day::text)->'cells'->v_old_index,'[]'::jsonb)
      end;
      v_new_cells:=case
        when v_new_index is null then '[]'::jsonb
        else coalesce(new.data->'days'->(v_day::text)->'cells'->v_new_index,'[]'::jsonb)
      end;

      v_old_label:=private.nethor_planning_shift_text(v_old_cells,v_old_start,v_old_slot);
      v_new_label:=private.nethor_planning_shift_text(v_new_cells,v_new_start,v_new_slot);

      if v_old_label is distinct from v_new_label then
        insert into public.planning_notifications(
          user_id,created_by,kind,title,message,planning_date,week_start,target_url
        )
        values(
          v_target.id,
          new.updated_by,
          'planning_shift_change',
          'Horaire modifié',
          to_char(v_day,'DD/MM/YYYY')||' · '||v_old_label||' → '||v_new_label,
          v_day,
          new.week_start,
          null
        );
      end if;
    end loop;
  end loop;

  return new;
end;
$$;
revoke all on function private.notify_planning_shift_changes() from public,anon,authenticated;
