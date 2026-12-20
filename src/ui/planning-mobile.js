// Planning mobile et PWA de Nethor 2, inspiré des cartes Jour/Semaine Nethor 1.
// Présentation uniquement : lecture du modèle de planning déjà autorisé par Supabase.
const safe = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = value => String(value??'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').toLowerCase();
const SHORT=['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];
const dateAt=(start,i)=>{const d=new Date(start+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+i);return d.toISOString().slice(0,10);};
const dateLabel=(date)=>new Date(date+'T12:00:00Z').toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',timeZone:'UTC'});
const duration=value=>Number(value).toLocaleString('fr-FR',{maximumFractionDigits:2})+' h';
const minute=value=>String(Math.floor(value/60)).padStart(2,'0')+':'+String(Math.round(value%60)).padStart(2,'0');
function parisClock(now){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const p=key=>parts.find(x=>x.type===key)?.value||'';
 return {key:p('year')+'-'+p('month')+'-'+p('day'),minute:Number(p('hour'))*60+Number(p('minute'))};
}
// Plusieurs noms exacts du planning peuvent appartenir au même compte.
// Aucune correspondance approximative : seuls les alias affectés sont reconnus.
export function employeeIndices(model,profile){
 if(!profile||!Array.isArray(model?.employees))return [];
 const names=[profile.planning_name,...(Array.isArray(profile.planning_aliases)?profile.planning_aliases:[])].map(norm).filter(Boolean);
 if(!names.length&&norm(profile.display_name))names.push(norm(profile.display_name));
 const aliases=new Set(names);
 if(!aliases.size)return [];
 return model.employees.map((e,i)=>aliases.has(norm(e?.name))?i:-1).filter(i=>i>=0);
}
function buildShifts(cells,first,step){
 let begin=-1,color='',shifts=[];
 for(let i=0;i<=cells.length;i++){
  const next=i<cells.length&&['g','b'].includes(cells[i])?cells[i]:'';
  if(begin!==-1&&next!==color){
   shifts.push({color,start:first+begin*step,end:first+i*step});
   begin=-1;color='';
  }
  if(next&&begin===-1){begin=i;color=next;}
 }
 return shifts;
}
function shiftKind(cells){
 if(!Array.isArray(cells)||!cells.length)return 'unknown';
 if(cells.some(c=>c==='g'||c==='b'))return 'work';
 if(cells.includes('y'))return 'leave';
 if(cells.includes('w'))return 'unavailable';
 if(cells.some(c=>c==='r'))return 'red';
 if(cells.some(c=>c==='o'))return 'orange';
 if(cells.every(c=>c==null||c===''||c==='w'))return 'empty';
 return 'unknown';
}
export function planningMobileData(model,profiles,currentProfile,weekStart){
 const dates=Array.from({length:7},(_,i)=>dateAt(weekStart,i));
 if(!model||!Array.isArray(model.employees)||!model.days)return {dates,employees:[],mineIndex:-1,available:false};
 const minuteStart=Number(model.startTime??6)*60,step=Number(model.slotMinutes)||15;
 const active=(Array.isArray(profiles)?profiles:[]).filter(p=>p.account_enabled===false);
 const excluded=new Set(active.flatMap(p=>[p.planning_name,...(Array.isArray(p.planning_aliases)?p.planning_aliases:[]),p.display_name].map(norm).filter(Boolean)));
 const mineIndices=employeeIndices(model,currentProfile);
 const mineSet=new Set(mineIndices);
 const mineIndex=mineIndices[0]??-1;
 const employees=model.employees.map((emp,i)=>{
  if(excluded.has(norm(emp.name)))return null;
  const records=dates.map(date=>{
   const row=model.days[date]?.cells?.[i];
   const kind=shiftKind(row);
   const shifts=kind==='work'?buildShifts(row,minuteStart,step):[];
   const total=shifts.reduce((sum,s)=>sum+(s.end-s.start)/60,0);
   return {date,kind,shifts,total};
  });
  const total=records.reduce((sum,d)=>sum+d.total,0);
  const contract=emp.excelContractHours!=null&&Number.isFinite(Number(emp.excelContractHours))?Number(emp.excelContractHours):null;
  return {index:i,name:String(emp.name||''),isMe:mineSet.has(i),days:records,total,contract};
 }).filter(Boolean);
 employees.sort((a,b)=>Number(b.isMe)-Number(a.isMe));
 return {dates,employees,mineIndex,mineIndices,available:true};
}
const person=emp=>{
 const initials=String(emp.name||'?').trim().split(/\s+/).slice(0,2).map(part=>part[0]||'').join('').toUpperCase();
 return '<span class="n2pm-avatar" aria-hidden="true">'+safe(initials)+'</span><span class="n2pm-person-name"><strong>'+safe(emp.name)+'</strong>'+(emp.isMe?'<small>Mon planning</small>':'')+'</span>';
};
function statusLabel(kind){
 return ({leave:'Congé',red:'Repos',orange:'Repos',unavailable:'Indisponible',empty:'Sans horaire',unknown:'Non renseigné'})[kind]||'';
}
function statusKind(kind){return kind==='red'||kind==='orange'?'rest':kind;}
function shiftLabel(color){return color==='g'?'Matin':color==='b'?'Après-midi':'Créneau';}
function colorShifts(shifts,compact=false){
 return shifts.map(s=>'<span class="n2pm-shift" data-color="'+s.color+'">'+
  '<strong>'+minute(s.start)+' – '+minute(s.end)+'</strong>'+
  (compact?'':'<small>'+safe(shiftLabel(s.color))+' · '+duration((s.end-s.start)/60)+'</small>')+
 '</span>').join('');
}
function strip(dates,selected,today){
 return '<div class="n2pm-days" role="group" aria-label="Choisir une journée">'+dates.map((date,i)=>
   '<button type="button" class="n2pm-day'+(date===selected?' selected':'')+(date===today?' today':'')+'" data-mobile-planning-day="'+date+'" aria-pressed="'+(date===selected)+'"'+(date===today?' aria-current="date"':'')+' aria-label="'+safe(SHORT[i]+' '+dateLabel(date))+'">'+
   '<span>'+SHORT[i]+'</span><strong>'+Number(date.slice(-2))+'</strong></button>').join('')+'</div>';
}
function periodLabel(week,day,dayMode){
 const label=(value,options)=>new Date(value+'T12:00:00Z').toLocaleDateString('fr-FR',{...options,timeZone:'UTC'});
 const full={day:'numeric',month:'short',year:'numeric'};
 if(dayMode)return label(day,{weekday:'short',...full});
 const end=dateAt(week,6);
 const startOptions=week.slice(0,7)===end.slice(0,7)?{day:'numeric'}:
  week.slice(0,4)===end.slice(0,4)?{day:'numeric',month:'short'}:full;
 return label(week,startOptions).replace(/ /g,' ')+' – '+label(end,full).replace(/ /g,' ');
}
function toolbar(weekStart,view,allowYear=false,meta={}){
 const online=meta.isOnline!==false;
 const disabled=meta.loading||!online?' disabled':'';
 const dayMode=view==='day';
 const selected=meta.selected||weekStart;
 const back=disabled||(meta.minDate&&dateAt(dayMode?selected:weekStart,dayMode?-1:-7)<meta.minDate?' disabled':'');
 const title=safe(periodLabel(weekStart,selected,dayMode));
 const tabs=[['week','Semaine'],['day','Jour']];
 if(allowYear)tabs.push(['year','Année']);
 const modes=tabs.map(([key,label])=>'<button type="button" data-action="'+key+'-view" aria-pressed="'+(view===key)+'">'+label+'</button>').join('');
 const arrow=(action,label,path,blocked)=>'<button type="button" data-action="'+action+'" aria-label="'+label+'"'+blocked+'><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg></button>';
 return '<div class="b3-tools">'+
  '<div class="b3-modes" role="group" aria-label="Mode du planning">'+modes+
  (meta.calendarEnabled?'<button type="button" class="n2pm-calendar-add" data-action="calendar-subscribe" aria-label="Abonner Calendrier à NETHOR" title="Ajouter NETHOR au calendrier"><svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/><path d="M12 13v6M9 16h6"/></svg></button>':'')+
  '</div><div class="n2pm-pager b3-period">'+
  arrow('prev',dayMode?'Jour précédent':'Semaine précédente','M15 5l-7 7 7 7',back)+
  arrow('next',dayMode?'Jour suivant':'Semaine suivante','M9 5l7 7-7 7',disabled)+
  '<label class="b3-date"><span aria-live="polite">'+title+'</span>'+
  '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6l5 5 5-5"/></svg>'+
  '<input type="date" data-planning-jump aria-label="Choisir une date" value="'+safe(selected)+'" min="'+safe(meta.minDate)+'" max="9999-12-31"'+disabled+'></label>'+
  '<button type="button" class="b3-today" data-action="today"'+disabled+'>Aujourd’hui</button></div>'+
  ((!online||meta.updateReady)?'<div class="n2pm-context" role="status">'+
   (!online?'<span class="n2pm-network" data-online="false">Hors ligne</span>':'')+
   (meta.updateReady?'<button type="button" class="n2pm-update-btn" data-action="pwa-update">Mettre à jour NETHOR</button>':'')+
  '</div>':'')+'</div>';
}
function summary(cells){
 return '<div class="n2pm-summary">'+cells.map(c=>'<div><span>'+safe(c[0])+'</span><strong>'+safe(c[1])+'</strong></div>').join('')+'</div>';
}
function pills(options,active,type){
 return '<div class="n2pm-filters" role="group" aria-label="Filtrer les collaborateurs">'+options.map(([key,label])=>
  '<button type="button" data-mobile-planning-filter="'+key+'" data-filter-mode="'+type+'" class="'+(key===active?'selected':'')+'" aria-pressed="'+(key===active)+'">'+safe(label)+'</button>').join('')+'</div>';
}
function profileButton(emp){
 return '<button type="button" class="n2pm-identity" data-mobile-profile="'+emp.index+'" aria-haspopup="dialog" aria-label="Voir les horaires de '+safe(emp.name)+'">'+person(emp)+'<span aria-hidden="true" class="n2pm-chevron">›</span></button>';
}

export function openMobileProfile(trigger,{model,profiles,currentProfile,weekStart,selectedDay}){
 const area=trigger.closest('.n2pm');
 if(!area||area.querySelector('dialog[open]'))return;
 const data=planningMobileData(model,profiles,currentProfile,weekStart);
 const emp=data.employees.find(e=>e.index===Number(trigger.dataset.mobileProfile));
 if(!emp)return;
 const dialog=document.createElement('dialog');
 dialog.className='n2pm-sheet';
 dialog.setAttribute('aria-labelledby','n2pm-sheet-name');
 const rows=emp.days.map((d,i)=>
   '<li'+(d.date===selectedDay?' class="chosen"':'')+'>'+
    '<time datetime="'+d.date+'">'+SHORT[i]+' <b>'+d.date.slice(-2)+'</b></time>'+
    '<div>'+(d.shifts.length?colorShifts(d.shifts,true):'<span class="off" data-kind="'+statusKind(d.kind)+'">'+statusLabel(d.kind)+'</span>')+'</div>'+
    '<strong>'+(d.shifts.length?duration(d.total):'')+'</strong></li>'
 ).join('');
 dialog.innerHTML='<div class="n2pm-sheet-panel">'+
  '<div class="n2pm-sheet-head"><div id="n2pm-sheet-name" class="n2pm-identity">'+person(emp)+'</div>'+
  '<button type="button" autofocus aria-label="Fermer la fiche"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l10 10M5 15L15 5"/></svg></button></div>'+
  '<div class="n2pm-sheet-period"><span>'+periodLabel(weekStart,selectedDay,false)+'</span><strong aria-label="Total prévu '+duration(emp.total)+'">'+duration(emp.total)+'</strong></div>'+
  '<ol>'+rows+'</ol></div>';
 dialog.querySelector('button').onclick=()=>dialog.close();
 dialog.onclick=event=>{if(event.target===dialog)dialog.close();};
 dialog.onclose=()=>{dialog.remove();if(trigger.isConnected)trigger.focus({preventScroll:true});};
 area.append(dialog);
 dialog.showModal();
}

function weekCard(emp,chosen){
 const exceeds=emp.contract!==null&&emp.contract>0&&emp.total>emp.contract+.01;
 let header='<header class="n2pm-week-person">'+profileButton(emp)+
  '<div class="n2pm-total"><strong>'+duration(emp.total)+'</strong>'+
  (emp.contract!==null&&emp.contract>0?'<small>/ '+duration(emp.contract)+'</small>':'')+
  (exceeds?'<b>Écart contrat</b>':'')+'</div></header>';
 const slots=emp.days.map((d,i)=>{
  const flag=d.kind==='work'?(d.shifts[0]?.color||'g'):d.kind;
  return '<button type="button" class="n2pm-slot'+(d.date===chosen?' selected':'')+'" data-color="'+flag+'" data-mobile-planning-open="'+d.date+'" aria-label="'+safe(SHORT[i]+' '+dateLabel(d.date)+': '+(d.shifts.length?d.shifts.map(s=>minute(s.start)+'-'+minute(s.end)).join(', '):statusLabel(d.kind)))+'">'+
  (d.shifts.length?d.shifts.map(s=>'<span class="n2pm-mini-shift" data-color="'+s.color+'"><small>'+safe(shiftLabel(s.color))+'</small><strong>'+minute(s.start)+'</strong><strong>'+minute(s.end)+'</strong></span>').join(''):
   '<span class="n2pm-slot-off">'+safe(statusLabel(d.kind))+'</span>')+'</button>';
 }).join('');
 return '<article class="n2pm-week-card'+(emp.isMe?' is-me':'')+'">'+header+'<div class="n2pm-slots">'+slots+'</div></article>';
}
function weekView(data,selected,today){
 // Vue semaine épurée : garder les jours, les cartes de l'équipe et la légende.
 // Pas de compteurs ni de filtres sur mobile/PWA.
 const legend='<div class="n2pm-legend"><span><i class="g"></i>Matin</span><span><i class="b"></i>Après-midi</span><span><i class="y"></i>Congé</span><span><i class="r"></i>Repos</span><span><i class="w"></i>Indisponibilité</span></div>';
 return '<div class="n2pm-week-list">'+
  (data.employees.length?data.employees.map(e=>weekCard(e,selected)).join(''):'<p class="n2pm-empty">Aucun collaborateur planifié.</p>')+
  '</div>'+legend;
}
function effectiveState(row,selected,today,clock){
 if(row.kind!=='work')return {key:statusKind(row.kind),label:statusLabel(row.kind)};
 if(selected!==today)return {key:'planned',label:'Planifié'};
 if(row.shifts.some(s=>s.start<=clock&&clock<s.end))return {key:'ongoing',label:'Créneau prévu en cours'};
 if(row.shifts.some(s=>s.start>clock))return {key:'upcoming',label:'À venir'};
 return {key:'finished',label:'Terminé'};
}
function badge(state){
 return '<span class="n2pm-badge" data-state="'+safe(state.key)+'">'+safe(state.label)+'</span>';
}
// Intersections strictes, réunies même si la couleur ou l’alias change.
export function sharedRanges(mine,other){
 const pieces=[];
 for(const a of mine)for(const b of other){
   const start=Math.max(a.start,b.start),end=Math.min(a.end,b.end);
   if(start<end)pieces.push({start,end});
 }
 const merged=[];
 for(const part of pieces.sort((a,b)=>a.start-b.start)){
   const last=merged.at(-1);
   if(last&&part.start<=last.end)last.end=Math.max(last.end,part.end);
   else merged.push(part);
 }
 return merged;
}
function dayPerson(emp,row,state,personal,common=[]){
 return '<article class="n2pm-day-card'+(personal?' is-me':'')+'">'+
  '<header class="n2pm-day-person">'+profileButton(emp)+badge(state)+'</header>'+
  (row.shifts.length?'<div class="n2pm-shift-list">'+colorShifts(row.shifts)+'</div>':
   '<div class="n2pm-day-off" data-state="'+safe(row.kind)+'">'+safe(statusLabel(row.kind))+'</div>')+
  (common.length?'<div class="n2pm-common">En commun · '+common.map(r=>minute(r.start)+'–'+minute(r.end)).join(' · ')+'</div>':'')+
  '</article>';
}
function dayView(data,selected,today,clock,filter,awayExpanded){
 const idx=Math.max(0,data.dates.indexOf(selected)),rows=data.employees.map(emp=>({emp,row:emp.days[idx]}));
 const working=rows.filter(x=>x.row.kind==='work');
 const mine=rows.filter(x=>x.emp.isMe);
 const team=working.filter(x=>!x.emp.isMe);
 const away=rows.filter(x=>x.row.kind!=='work'&&!x.emp.isMe);
 const isToday=selected===today;
 const stateOf=x=>effectiveState(x.row,selected,today,clock);
 const ongoing=working.filter(x=>stateOf(x).key==='ongoing').length;
 const counts=summary([['Planifiés',working.length],[isToday?'En cours':'Créneaux',isToday?ongoing:working.reduce((n,x)=>n+x.row.shifts.length,0)],['Congés',rows.filter(x=>x.row.kind==='leave').length]]);
 const options=isToday?[['all','Tous'],['ongoing','En cours'],['upcoming','À venir'],['finished','Terminés']]:[['all','Tous'],['morning','Matin'],['afternoon','Après-midi']];
 const personal=mine.flatMap(x=>x.row.shifts);
 if(personal.length){
   for(const x of team)x.common=sharedRanges(personal,x.row.shifts);
   options.splice(1,0,['shared','Avec moi ('+team.filter(x=>x.common.length).length+')']);
 }
 // Un filtre valide pour aujourd’hui peut ne plus exister sur un autre jour.
 if(!options.some(([key])=>key===filter))filter='all';
 const visible=team.filter(x=>filter==='all'||(filter==='shared'&&x.common?.length)||['ongoing','upcoming','finished'].includes(filter)&&stateOf(x).key===filter||
  filter==='morning'&&x.row.shifts.some(s=>s.start<720)||
  filter==='afternoon'&&x.row.shifts.some(s=>s.end>720));
 const rank={ongoing:0,upcoming:1,planned:1,finished:2};
 visible.sort((a,b)=>(rank[stateOf(a).key]??3)-(rank[stateOf(b).key]??3)||
  (a.row.shifts[0]?.start??0)-(b.row.shifts[0]?.start??0)||a.emp.name.localeCompare(b.emp.name,'fr'));
 let out=counts;
 if(mine.length)out+='<div class="n2pm-section-title">Mon planning</div>'+mine.map(x=>dayPerson(x.emp,x.row,stateOf(x),true)).join('');
 else out+='<div class="n2pm-empty n2pm-unlinked">Aucun collaborateur n’est associé à ton compte sur ce planning.</div>';
 out+='<div class="n2pm-section-title"><span>Équipe du jour</span><small>'+team.length+' planifiés</small></div>'+
  pills(options,filter,'day')+'<div class="n2pm-day-list">'+
  (visible.length?visible.map(x=>dayPerson(x.emp,x.row,stateOf(x),false,filter==='shared'?x.common:[])).join(''):'<p class="n2pm-empty">Aucun créneau pour ce filtre.</p>')+'</div>';
 out+='<details class="n2pm-away"'+(awayExpanded?' open':'')+'><summary data-mobile-planning-away><span>Repos, congés et sans horaire</span><small>'+away.length+' personne'+(away.length>1?'s':'')+'</small><b>⌄</b></summary>'+
  '<div class="n2pm-away-list">'+(away.length?away.map(x=>'<div class="n2pm-away-person">'+profileButton(x.emp)+'<span data-state="'+safe(x.row.kind)+'">'+safe(statusLabel(x.row.kind))+'</span></div>').join(''):'<p>Aucun collaborateur dans cette catégorie.</p>')+'</div></details>';
 if(isToday)out+='<p class="n2pm-footnote">Les statuts reflètent les horaires prévus, pas une présence confirmée.</p>';
 return out;
}
export function renderMobilePlanning({weekStart,selectedDay,view,model,profiles,currentProfile,minDate='',filter='all',awayExpanded=false,allowYear=false,calendarSubscriptionEnabled=false,loading=false,error='',updatedAt=0,isOnline=true,updateReady=false,now=new Date()}){
 const result=planningMobileData(model,profiles,currentProfile,weekStart);
 const selected=result.dates.includes(selectedDay)?selectedDay:result.dates[0];
 const canSubscribeCalendar=Boolean(calendarSubscriptionEnabled);
 const clock=parisClock(now);
 let content='';
 if(loading&&!model)content='<div class="n2pm-empty n2pm-loading" role="status"><strong>Chargement du planning…</strong><p>Vérification de la dernière version publiée.</p></div>';
 else if(!result.available)content='<div class="n2pm-empty"><strong>Aucun planning publié pour cette semaine.</strong><p>Choisis une autre semaine avec les flèches.</p></div>';
 else if(view==='day')content=dayView(result,selected,clock.key,clock.minute,filter,awayExpanded);
 else content=weekView(result,selected,clock.key);
 const offline=isOnline?'':'<div class="n2pm-offline" role="status"><strong>Mode hors ligne</strong><span>Seules les données déjà chargées dans cette session peuvent rester visibles. Elles peuvent ne plus être à jour.</span></div>';
 const syncing=loading&&model?'<div class="n2pm-syncing" role="status">Actualisation de la dernière version…</div>':'';
 const history='<button type="button" class="n2pm-history-link" data-action="personal-history-toggle"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></svg><span><strong>Historique personnel</strong><small>Retrouver les anciennes versions de mon planning</small></span><b aria-hidden="true">›</b></button>';
 return '<section class="n2pm" aria-label="Planning mobile de l’équipe">'+
  '<div class="n2pm-navigation b3">'+toolbar(weekStart,view,allowYear,{minDate,isOnline,updateReady,loading,calendarEnabled:canSubscribeCalendar,selected})+
  (result.available?strip(result.dates,selected,clock.key):'')+'</div>'+
  offline+syncing+
  (error?'<p class="n2pm-error" role="alert">'+safe(error)+'</p>':'')+
  content+history+'</section>';
}
