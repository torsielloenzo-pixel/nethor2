-- Les pages immuables sont chargées avant l'index. Seul un catalogue complet est visible.
create table public.n2_promo_images (
 catalog_id text not null check (catalog_id ~ '^[0-9a-f]{64}$'),
 page_no int not null check (page_no between 1 and 100),
 image text not null check (length(image) between 1500 and 1500000 and image like 'data:image/webp;base64,UklGR%'),
 primary key(catalog_id,page_no)
);
create table public.n2_promo_catalogs (
 id text primary key check (id ~ '^[0-9a-f]{64}$'),
 title text not null check(length(title) between 1 and 100),
 starts date, ends date,
 pages jsonb not null check(jsonb_typeof(pages)='array' and jsonb_array_length(pages) between 1 and 100),
 created_at timestamptz not null default now(),
 check((starts is null)=(ends is null) and ends>=starts)
);
alter table public.n2_promo_images enable row level security;
alter table public.n2_promo_catalogs enable row level security;
revoke all on public.n2_promo_images, public.n2_promo_catalogs from public,anon,authenticated;
grant select,insert on public.n2_promo_images, public.n2_promo_catalogs to authenticated;
create policy catalog_read on public.n2_promo_catalogs for select to authenticated
 using ((select private.session_is_active()));
create policy page_read on public.n2_promo_images for select to authenticated
 using ((select private.session_is_active()) and
 ((select private.has_role(array['admin'])) or exists(select from public.n2_promo_catalogs c where c.id=catalog_id)));
create policy page_add on public.n2_promo_images for insert to authenticated
 with check ((select private.session_is_active()) and (select private.has_role(array['admin'])));
create policy catalog_add on public.n2_promo_catalogs for insert to authenticated
 with check ((select private.session_is_active()) and (select private.has_role(array['admin']))
 and (select count(*) from public.n2_promo_images i where i.catalog_id=id and i.page_no<=jsonb_array_length(pages))=jsonb_array_length(pages));
