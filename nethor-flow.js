/* NETHOR FLOW: progressive enhancement, no changes to navigation/data logic. */
(()=>{
'use strict';
const mobile=()=>window.matchMedia('(max-width:760px)').matches;
const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const order=['home','planning','anomalies','team','import','history','settings'];
let previous='',direction=1,lastScreen=null,lastNav=null,screenObserver=null,navObserver=null;
function active(nav){return nav?.querySelector('button.active[data-page]');}
function indicator(){
 const nav=document.querySelector('.live-navigator');
 if(!nav||!mobile())return;
 const btn=active(nav);if(!btn)return;
 const nr=nav.getBoundingClientRect(),br=btn.getBoundingClientRect();
 nav.style.setProperty('--flow-left',Math.round(br.left-nr.left)+'px');
 nav.style.setProperty('--flow-width',Math.round(br.width)+'px');
}

// Personal seven-day preview. Use only the rows rendered for this account.
const originals=new WeakMap();
function enhanceHome(screen){
 const hero=screen.querySelector('.n2h-today');
 if(!hero||hero.querySelector('.flow-dates'))return;
 const rows=[...screen.querySelectorAll('.n2h-days button[data-home-planning-date]')];
 const open=hero.querySelector('.n2h-today-open');
 if(!open||!rows.length)return;
 originals.set(hero,hero.cloneNode(true));
 const greeting=screen.querySelector('.n2h-greeting');
 const profile=document.createElement('button');
 profile.type='button';
 profile.className='flow-profile';
 profile.dataset.page='settings';
 profile.setAttribute('aria-label','Mon profil et mes paramètres');
 profile.innerHTML='<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a6 6 0 016-6h4a6 6 0 016 6v2" stroke-linecap="round"/></svg>';
 greeting?.firstElementChild?.after(profile);
 const dates=document.createElement('div');
 dates.className='flow-dates';
 dates.setAttribute('role','group');
 dates.setAttribute('aria-label','Consulter mes horaires sur sept jours');
 const label=hero.querySelector('.n2h-today-top span');
 const tag=hero.querySelector('.n2h-today-tag');
 const value=hero.querySelector('.n2h-today-hours');
 const detail=hero.querySelector('.n2h-today-bottom span');
 const original=[value.textContent,detail.textContent,open.dataset.homePlanningDate];
 value.setAttribute('aria-live','polite');
 function select(index){
   const row=rows[index],date=row.dataset.homePlanningDate;
   const today=date===original[2];
   const duration=row.querySelector('.n2h-day-hours').textContent;
   label.textContent=today?'Aujourd’hui':new Date(date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});
   tag.textContent=today?'Mes horaires':'Dans '+index+(index===1?' jour':' jours');
   value.textContent=today?original[0]:row.querySelector('.n2h-day-value').textContent;
   detail.textContent=today?original[1]:duration?duration+' prévues':'';
   const clock=hero.querySelector('.n2h-clock');
   if(clock)clock.hidden=!today;
   open.dataset.homePlanningDate=date;
   hero.setAttribute('aria-label','Mes horaires · '+label.textContent);
   Array.from(dates.children).forEach((el,i)=>el.setAttribute('aria-pressed',String(i===index)));
 }
 rows.forEach((row,i)=>{
   const date=new Date(row.dataset.homePlanningDate+'T12:00:00');
   const btn=document.createElement('button');
   btn.type='button';
   btn.setAttribute('aria-label',date.toLocaleDateString('fr-FR',{dateStyle:'full'})+', '+row.querySelector('.n2h-day-value').textContent);
   const number=document.createElement('b');
   number.textContent=date.getDate();
   btn.append(date.toLocaleDateString('fr-FR',{weekday:'short'}).slice(0,3),number);
   btn.addEventListener('click',()=>select(i));
   dates.append(btn);
 });
 hero.append(dates);
 hero.classList.toggle('flow-loading',original[0]==='Chargement…');
 select(0);
}
let gesture=null;
document.addEventListener('touchstart',e=>{
 gesture=null;
 if(!mobile()||e.touches.length!==1||!e.target.closest('.n2pm')||e.target.closest('input,textarea,select,dialog,[role="dialog"]'))return;
 const {clientX:x,clientY:y}=e.touches[0];
 if(x<28||x>innerWidth-28)return;
 for(let el=e.target;el&&el.id!=='screen';el=el.parentElement){
   if(el.scrollWidth>el.clientWidth+3&&/auto|scroll/.test(getComputedStyle(el).overflowX))return;
 }
 gesture={x,y,start:e.timeStamp,area:e.target.closest('.n2pm')};
},{passive:true});
document.addEventListener('touchcancel',()=>{gesture=null},{passive:true});
document.addEventListener('touchend',e=>{
 const g=gesture;gesture=null;
 if(!g||!mobile()||!g.area.isConnected||e.touches.length||e.timeStamp-g.start>700)return;
 const t=e.changedTouches[0],dx=t.clientX-g.x,dy=t.clientY-g.y;
 if(Math.abs(dx)<65||Math.abs(dx)<Math.abs(dy)*2.5)return;
 g.area.querySelector('.n2pm-pager [data-action="'+(dx<0?'next':'prev')+'"]:not(:disabled)')?.click();
},{passive:true});
document.addEventListener('click',e=>{
 if(mobile()&&e.isTrusted&&!reduced()&&navigator.vibrate&&e.target.closest('.flow-dates button,.n2pm-day,.n2pm-segmented button,.n2h-day'))navigator.vibrate(8);
},true);

function onScreen(){
 const screen=document.querySelector('#screen'),nav=document.querySelector('.live-navigator');
 if(!screen||!nav)return;
 if(!mobile()){
   const hero=screen.querySelector('.n2h-today');
   if(hero&&originals.has(hero)){
     hero.replaceWith(originals.get(hero));
     screen.querySelector('.flow-profile')?.remove();
   }
   return;
 }
 enhanceHome(screen);
 screen.querySelector('.n2pm-navigation')?.classList.toggle('pm-small',screen.scrollTop>72);
 const page=active(nav)?.dataset.page;
 if(!page)return;
 if(page!==previous){
   const old=previous;
   previous=page;
   if(old){
     direction=(order.indexOf(page)>=order.indexOf(old))?1:-1;
     if(!reduced()){
       screen.classList.remove('flow-enter-forward','flow-enter-backward');
       void screen.offsetWidth;
       screen.classList.add(direction>0?'flow-enter-forward':'flow-enter-backward');
     }
     const btn=active(nav);
     btn?.classList.remove('flow-pop');
     if(btn&&!reduced()){void btn.offsetWidth;btn.classList.add('flow-pop');}
     screen.scrollTop=0;
   }
 }
 indicator();
}
document.addEventListener('click',e=>{
 if(!mobile())return;
 const target=e.target.closest('[data-page]');if(!target)return;
 const screen=document.querySelector('#screen'),nav=document.querySelector('.live-navigator');
 const next=target.dataset.page,old=active(nav)?.dataset.page;
 if(nav?.contains(target)&&next!==old&&navigator.vibrate&&!reduced())navigator.vibrate(8);
},true);
function attach(){
 const screen=document.querySelector('#screen'),nav=document.querySelector('.live-navigator');
 if(screen!==lastScreen){screenObserver?.disconnect();lastScreen=screen;if(screen){screenObserver=new MutationObserver(onScreen);screenObserver.observe(screen,{childList:true});}}
 if(nav!==lastNav){navObserver?.disconnect();lastNav=nav;if(nav){navObserver=new MutationObserver(()=>requestAnimationFrame(onScreen));navObserver.observe(nav,{subtree:true,attributes:true,attributeFilter:['class','aria-current']});}}
 onScreen();
}
const root=document.getElementById('app');
if(root)new MutationObserver(()=>{if(document.querySelector('#screen')!==lastScreen||document.querySelector('.live-navigator')!==lastNav)attach();}).observe(root,{childList:true,subtree:true});
window.addEventListener('resize',()=>requestAnimationFrame(onScreen),{passive:true});
document.addEventListener('animationend',e=>{if(e.target.id==='screen')e.target.classList.remove('flow-enter-forward','flow-enter-backward');if(e.target.classList?.contains('flow-pop'))e.target.classList.remove('flow-pop');});
attach();
})();
// Planning mobile : conserver les dates et les actions pendant le défilement.
(()=>{
 const selector='.n2pm-navigation';
 function compact(screen){
  const nav=screen.querySelector(selector);
  if(!nav)return;
  if(screen.scrollTop>72)nav.classList.add('pm-small');
  if(screen.scrollTop<12)nav.classList.remove('pm-small');
 }
 document.addEventListener('scroll',e=>{
  if(e.target.id==='screen')compact(e.target);
 },{capture:true,passive:true});
 function dismiss(except,restore=false){
  document.querySelectorAll(selector+' details[open]').forEach(menu=>{
   if(menu===except)return;
   menu.open=false;
   if(restore)menu.querySelector('summary').focus();
  });
 }
 document.addEventListener('click',e=>dismiss(e.target.closest('.pm-bar summary')?.parentElement),true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape')dismiss(null,true);});
 document.addEventListener('focusin',e=>dismiss(e.target.closest('.pm-bar details')));
})();
