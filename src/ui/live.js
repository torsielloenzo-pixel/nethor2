import {createPromoLibrary} from './promo-library.js';
import {periodBounds,personalRows} from '../domain/my-space.js';
import {renderMySpace} from './my-space.js';
import {planningForDisplay,hiddenPlanningName} from '../domain/planning-visibility.js';
import {SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY} from '../config/public.js';
import {loadAuthorizedSession} from '../auth/session-gate.js';
import {signOutNethorSession} from '../auth/logout-policy.js';
import {canViewTeam,canNavigate} from './team-access.js';
import {resolveLoginEmail} from '../auth/login-identifier.js';
import {validateRecoveryEmail,validateNewPassword,RESET_REQUEST_MESSAGE} from '../auth/account-security.js';
import {readPreferences,savePreference} from './user-preferences.js';
import {renderSettingsPage} from './settings-security.js';
import {renderOverviewDashboard,renderCollaboratorSheet,buildDashboardPeople} from './overview-dashboard.js';
import {renderAccountAdmin} from './account-admin.js';
import {renderNethorPromo} from './nethor-promo.js';
import {shouldOfferRecoveryPrompt,renderRecoveryPrompt} from './recovery-prompt.js';
import {installMobileZoomLock} from './mobile-zoom.js';
import {getPlanningWeek,getImportHistory,publishPlanningWeek,verifyPublishedWeek,getPublishedWeeksForYear,saveAdminPlanningWeek,setAdminPlanningWeekLock,MIN_PLANNING_DATE,MIN_PLANNING_YEAR} from '../data/planning-repository.js';
import {analyzeEmployeeDay,compareContractHours} from '../domain/planning-core.js';
import {normalizeName} from '../domain/employee-linker.js';
import {dateInParis,moveDate,mondayFor,personalOverview,plannedActivity} from '../domain/personal-overview.js';
import {renderMobilePlanning,openMobileProfile} from './planning-mobile.js?v=20261220-1';
import {readCalendarSubscription} from '../data/calendar-subscription.js';
import {renderPlanningYear} from './planning-year.js';
import {renderDesktopPlanningDay,renderDesktopPlanningLegend} from './planning-desktop-colors.js';
import {renderDesktopPlanningAgenda} from './planning-desktop-agenda.js';
import {applyPlanningDayEdit,clonePlanningModel,renderPlanningEditorDialog} from './planning-desktop-editor.js';
import {readSyncStatus,readSyncHistory,readSyncFileChanges,readSyncAutoPublications,readSyncDiagnostics,readSyncHistoricalSummary} from '../data/nethor-sync-control.js';
import {importSyncHealth,renderImportSyncGuide,confirmImportManually} from './nethor-sync-import-guide.js';
import {mergeImportHistory,renderHistoryBrowser} from './import-history.js';
import {readMobileSyncSummary} from '../data/mobile-sync-summary.js';
import {getPlanningNotificationAccess,listPlanningChangeNotifications,markPlanningChangeNotificationRead,markAllPlanningChangeNotificationsRead,deletePlanningChangeNotification,deleteReadPlanningChangeNotifications} from '../data/planning-notifications.js';
import {listPersonalPlanningHistory} from '../data/personal-planning-history.js';
import {renderPersonalPlanningHistory} from './personal-planning-history.js';
import {renderMobileSyncSummary} from './mobile-sync-summary.js?v=20261109-1';
import {createSyncController} from './nethor-sync-ui.js';
import {isSyncOverviewRole,renderSyncOverviewCard,NETHOR_SYNC_INSTALLER_URL} from './nethor-sync-overview.js';
import {isStaffDesktopLayout,usesCompactLayout} from './layout-role.js';
import {readPlanningFile} from '../import/excel-structure.js';

const ROOT=document.getElementById('app');
installMobileZoomLock();
let pendingInstall=null;
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();pendingInstall=event;});
window.addEventListener('appinstalled',()=>{pendingInstall=null;ROOT.querySelector('#pwaHomeCard')?.remove();});
function mobileInstallInstructions(){
  if(window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true)return 'NETHOR est déjà ouvert en mode application.';
  if(/iPhone|iPad|iPod/i.test(navigator.userAgent))return 'Sur iPhone : ouvre https://nethor.fr/ dans Safari, touche Partager, puis « Sur l’écran d’accueil » et « Ajouter ».';
  if(/Android/i.test(navigator.userAgent))return 'Sur Android : dans Chrome, ouvre ⋮ puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».';
  return 'Sur nethor.fr, dans Chrome ou Edge, utilise le menu « Installer l’application » si cette option est disponible.';
}
async function installPwa(){
  const note=ROOT.querySelector('#installInstructions');
  if(location.origin!=='https://nethor.fr'){
    if(note){note.hidden=false;note.textContent='Pour installer la seule application NETHOR, ouvre d’abord https://nethor.fr/ puis utilise ce bouton depuis l’accueil.';}
    return;
  }
  if(window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true){
    if(note){note.hidden=false;note.textContent='NETHOR est déjà installé sur cet appareil.';}
    return;
  }
  if(pendingInstall){
    const install=pendingInstall;pendingInstall=null;
    try{await install.prompt();await install.userChoice;}catch(err){console.warn('Installation PWA indisponible',err);}
  }else{
    if(note){note.hidden=false;note.textContent=mobileInstallInstructions();}
    else window.alert(mobileInstallInstructions());
  }
}
function closeMobileMenu(){
  const wasOpen=ROOT.classList.contains('menu-open');
  ROOT.querySelector('#sidebar')?.classList.remove('open');
  if(wasOpen){
    ROOT.querySelectorAll('.live-workspace,.live-navigator').forEach(el=>el.inert=false);
    ROOT.querySelector('#mobileMenu')?.focus({preventScroll:true});
  }
  ROOT.classList.remove('menu-open');
  ROOT.querySelector('#mobileMenu')?.setAttribute('aria-expanded','false');
}

const DAYS=['Lun.','Mar.','Mer.','Jeu.','Ven.','Sam.','Dim.'];
const TITLES={home:'Vue d’ensemble',planning:'Planning',space:'Mon espace',anomalies:'Anomalies',import:'Importer',team:'Équipe',history:'Historique',promo:'Promotions',settings:'Paramètres'};
const MOBILE_PAGE_TITLES={home:'Accueil',planning:'Planning',space:'Mon espace',promo:'Promotions',anomalies:'NethorSync',import:'Importer',team:'Équipe',history:'Historique',settings:'Paramètres'};

// Pictogrammes SVG communs : desktop, mobile et PWA.
const NAV_ICON_PATHS=Object.freeze({space:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',"sync":"<path d=\"M3 12a9 9 0 0 1 15.4-6.3L21 8m0-5v5h-5\"/><path d=\"M21 12A9 9 0 0 1 5.6 18.3L3 16m0 5v-5h5\"/>","home":"<path d=\"m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z\"/><path d=\"M9 21v-8h6v8\"/>","planning":"<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M16 3v4M8 3v4M3 10h18\"/><path d=\"m9 16 2 2 4-4\"/>","anomalies":"<path d=\"M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z\"/><path d=\"M12 9v4M12 17h.01\"/>","import":"<path d=\"M12 16V3m-5 5 5-5 5 5\"/><path d=\"M20 16v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3\"/>","team":"<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/><path d=\"M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75\"/>","promo":"<path d=\"M3 3h7l11 11-7 7L3 10V3Z\"/><circle cx=\"7.5\" cy=\"7.5\" r=\"1\"/>","history":"<path d=\"M3 12a9 9 0 1 0 3-6.71L3 8\"/><path d=\"M3 3v5h5M12 7v5l4 2\"/>","settings":"<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2M12 20v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42\"/>","logout":"<path d=\"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4\"/><path d=\"M16 17l5-5-5-5M21 12H9\"/>"});
function navIcon(name){
  const paths=NAV_ICON_PATHS[name];
  if(!paths)return "";
  return '<span class="nav-icon-wrap" aria-hidden="true"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false">'+paths+'</svg></span>';
}
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const padded=value=>String(value).padStart(2,'0');
const parseDate=value=>new Date(value+'T12:00:00');
const iso=date=>[date.getFullYear(),padded(date.getMonth()+1),padded(date.getDate())].join('-');
const plusDays=(day,n)=>{const d=parseDate(day);d.setDate(d.getDate()+n);return iso(d);};
const mondayOf=day=>{const d=parseDate(day);d.setDate(d.getDate()-((d.getDay()+6)%7));return iso(d);};
const datesFor=week=>Array.from({length:7},(_,i)=>plusDays(week,i));
const shortDate=day=>parseDate(day).toLocaleDateString('fr-FR',{day:'numeric',month:'short'});
const longDate=day=>parseDate(day).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});
const hhmm=n=>padded(Math.floor(n/60))+':'+padded(Math.round(n%60));
const hours=n=>Number.isFinite(n)?Number(n.toFixed(2)).toLocaleString('fr-FR')+' h':'—';
const button=(text,action,primary=false)=>'<button type="button" class="btn '+(primary?'primary':'')+'" data-action="'+escapeHtml(action)+'">'+escapeHtml(text)+'</button>';
const person=name=>{const initials=String(name||'?').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase();return '<span class="person"><span class="person-bubble">'+escapeHtml(initials)+'</span>'+escapeHtml(name)+'</span>';};
const listRole=role=>({'admin':'Administrateur','role_point-de-vente':'Point de vente','responsable':'Responsable','employe':'Employé'})[role]||role;
const APP_VERSION='2026.12.22-espace';
const state={week:mondayOf(iso(new Date())),day:iso(new Date()),page:'home',view:'week',access:'none',user:null,profile:null,profiles:[],weekData:null,planningLoadedAt:0,networkOnline:navigator.onLine,pwaUpdateReady:false,loading:false,busy:false,importFile:null,importModel:null,importAnalysis:null,importExisting:null,importError:'',history:[],notice:'',error:'',search:'',lastCheck:0,nethorSync:{loaded:false,loading:false,status:null,error:''},importSync:{loaded:false,loading:false,status:null,error:'',checkedAt:0},mobileSync:{loaded:false,loading:false,planning:null,planningError:false,sync:null,syncError:false,checkedAt:0},accountSecurity:{loaded:false,loading:false,configured:false,busy:false,error:false,message:'',kind:'',lastRequestAt:0},settingsPanel:'home',settingsFeedback:'',planningPreference:'week',mobilePlanning:{dayFilter:'all',awayExpanded:false,year:Number(dateInParis().slice(0,4)),annual:{year:null,weeks:[],loading:false,loaded:false,error:''}},personal:{weeks:[],absences:[],loadedAt:0,today:'',loading:false,weeksError:false,leaveError:false},planningNotifications:{accessChecked:false,enabled:false,loaded:false,loading:false,open:false,items:[],error:'',checkedAt:0},personalHistory:{open:false,loaded:false,loading:false,items:[],error:'',checkedAt:0},calendarSubscription:{checked:false,enabled:false,loading:false,webcalUrl:'',httpsUrl:'',calendarName:'',error:''}};
let client;
let syncController=null;
const accountAdmin={users:[],loading:false,error:'',notice:'',selected:'',planningName:'',mode:'list',query:''};
let syncChartPeriod=7;
let promoLibrary=null;
const promoCatalogState={loaded:false,loading:false,data:null,error:''};
let dashboardOpen=null;
let dashboardShowAll=false;
let dashboardPersonDetail=null;
let dashboardPersonRequest=0;
let planningEditor={editing:false,week:null,draft:null,active:null,dirty:false,busy:false,message:'',messageKind:'info'};
function dashboardIssuesFor(issues,person){
 if(!person)return [];
 const names=new Set(person.people.map(p=>normalizeName(p.name)));
 return (issues||[]).filter(issue=>names.has(normalizeName(issue.name)));
}
async function loadDashboardPersonWeek(week){
 if(!dashboardOpen||dashboardOpen.type!=='person'||!staffPlanningRole())return;
 const request=++dashboardPersonRequest;
 dashboardOpen.week=week;
 if(week===state.week){dashboardPersonDetail=null;render();return;}
 dashboardPersonDetail={week,loading:true,published:false,people:[],issues:[]};
 render();
 try{
  const record=await getPlanningWeek(client,week);
  if(request!==dashboardPersonRequest||dashboardOpen?.type!=='person'||dashboardOpen.week!==week)return;
  const metrics=analyze(visibleModel(record?.model));
  const people=buildDashboardPeople(metrics.people);
  const original=buildDashboardPeople(analyze(visibleModel()).people)[Number(dashboardOpen.index)];
  const matched=people.find(person=>person.id===original?.id)||
   people.find(person=>person.people.some(p=>original?.people.some(other=>normalizeName(other.name)===normalizeName(p.name))));
  dashboardPersonDetail={week,loading:false,published:!!record,people,issues:dashboardIssuesFor(metrics.issues,matched),
   sourceFile:record?.sourceFile||'',revision:record?.revision||null,error:''};
 }catch(error){
  if(request!==dashboardPersonRequest||dashboardOpen?.type!=='person'||dashboardOpen.week!==week)return;
  dashboardPersonDetail={week,loading:false,published:false,people:[],issues:[],
   error:'Lecture du planning impossible : '+String(error?.message||error)};
 }finally{
  if(request===dashboardPersonRequest&&dashboardOpen?.type==='person'&&dashboardOpen.week===week)render();
 }
}
const staffDetail={name:null,month:null,weeks:[],loading:false,error:'',request:0,showMonth:false};
const staffPlanningRole=()=>!smallScreen()&&['admin','role_point-de-vente','responsable','employe'].includes(state.profile?.role);

const historyBrowser={query:'',source:'all',year:'all',sort:'newest',openMonths:[],expandedAll:false};
let booted=false;
let swRegistration=null;
let swReloading=false;
let weekLoadBusy=false;
let weekRequestId=0;
let personalRequestId=0;
let annualRequestId=0;
let collaboratorsRequestId=0;
const collaboratorHistory={loaded:false,loading:false,items:[],error:'',open:false};
let desktopAgendaQuery='';
let recoveryPrompt={step:'closed',dismissed:false,saving:false,error:'',mailStatus:''};
// Préférence de planning locale, cloisonnée par compte et par navigateur.
function applyPreferences(values){
 state.preferences=values;
 ROOT.classList.toggle('reduce-motion',values.motion==='reduce');
}
const planningPreferenceKey=id=>'nethor2-planning-start-v1:'+id;
function readPlanningPreference(id){
 try{
  const value=localStorage.getItem(planningPreferenceKey(id));
  return ['day','week','year'].includes(value)?value:'week';
 }catch(_){return 'week';}
}
function savePlanningPreference(id,value){
 try{localStorage.setItem(planningPreferenceKey(id),value);return true;}
 catch(_){return false;}
}
// Mémorise uniquement la semaine consultée, jamais les données RH du planning.
const planningWeekKey=id=>'nethor2-planning-week-v1:'+id;
function readPlanningWeek(id){
 try{
  const value=localStorage.getItem(planningWeekKey(id))||'';
  return /^\d{4}-\d{2}-\d{2}$/.test(value)&&value>=MIN_PLANNING_DATE&&mondayOf(value)===value?value:null;
 }catch(_){return null;}
}
function savePlanningWeek(id,value){
 try{if(id&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&value>=MIN_PLANNING_DATE)localStorage.setItem(planningWeekKey(id),value);}catch(_){/* préférence non critique */}
}
const isInstalledPwa=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const settingsDate=value=>{
 const date=new Date(value||'');
 return Number.isFinite(date.getTime())?date.toLocaleString('fr-FR',{dateStyle:'medium',timeStyle:'short'}):'Non disponible';
};
const settingsDiagnostics=()=>{
 const lines=[
  'NETHOR 2 — informations de diagnostic',
  'Version interface : '+APP_VERSION,
  'Mode : '+(isInstalledPwa()?'PWA':'Navigateur'),
  'Format : '+(smallScreen()?'Mobile':'Ordinateur'),
  'Réseau (navigateur) : '+(navigator.onLine?'En ligne':'Hors ligne'),
  'Service Worker : '+(navigator.serviceWorker?.controller?'Actif':'Inactif'),
  'Mise à jour PWA : '+(state.pwaUpdateReady?'Disponible':'À jour'),
  'Dernier planning chargé : '+settingsDate(state.planningLoadedAt),
  'Dernière vérification d’accès : '+settingsDate(state.lastCheck)
 ];
 return lines.join('\n');
};
const recoveryDismissKey=userId=>'nethor-recovery-later:'+userId;
function recoveryDismissed(userId){
 try{return sessionStorage.getItem(recoveryDismissKey(userId))==='1';}catch{return false;}
}
function clearRecoveryDismissed(userId){
 try{sessionStorage.removeItem(recoveryDismissKey(userId));}catch(_){/* stockage optionnel */}
}

// Accueil personnel compact conservé pour Responsable et Employé.
// Sur Desktop/PWA Desktop, leur page Planning réutilise l'agenda de l'équipe.
const smallScreen=()=>window.matchMedia('(max-width:760px)').matches;
const isMobileHome=()=>usesCompactLayout(state.profile?.role,smallScreen());
const isStaffDesktop=()=>isStaffDesktopLayout(state.profile?.role,smallScreen());

function showMessage(text,kind='error'){
  const block=ROOT.querySelector('#authMessage');
  if(block){block.textContent=text;block.dataset.kind=kind;block.hidden=false;}
}
let releaseLoginViewport;
function bindLoginViewport(page){
  const viewport=window.visualViewport;
  if(!viewport)return;
  // Sur iOS, le clavier peut décaler la zone visible sans redimensionner la page.
  let frame=0;
  function fit(){
    frame=0;
    if(!page.isConnected||viewport.scale!==1)return;
    page.style.setProperty('--visible-height',Math.floor(viewport.height)+'px');
    page.style.setProperty('--visible-top',Math.max(0,viewport.offsetTop)+'px');
  }
  function queueFit(){if(!frame)frame=requestAnimationFrame(fit);}
  fit();
  viewport.addEventListener('resize',queueFit);
  viewport.addEventListener('scroll',queueFit);
  window.addEventListener('pageshow',queueFit);
  releaseLoginViewport=()=>{
    cancelAnimationFrame(frame);
    viewport.removeEventListener('resize',queueFit);
    viewport.removeEventListener('scroll',queueFit);
    window.removeEventListener('pageshow',queueFit);
    releaseLoginViewport=null;
  };
}
function renderLogin(message=''){
  releaseLoginViewport?.();
  // La fenêtre est montée dans body : elle doit être retirée à toute déconnexion,
  // perte de session ou retour sur l'écran de connexion.
  document.getElementById('firstLoginRecoveryPrompt')?.remove();
  recoveryPrompt.step='closed';
  ROOT.classList.remove('menu-open','staff-desktop-layout','personal-home-active','mobile-planning-active','mobile-sync-active','mobile-content-scroll');
  document.title='NETHOR · Connexion';
  const icon=paths=>`<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const person=icon('<circle cx="12" cy="8" r="4"/><path d="M4.5 21v-1a7.5 6 0 0 1 15 0v1"/>');
  const lock=icon('<rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v2"/>');
  const eye=icon('<path d="M2 12Q12 -4 22 12Q12 28 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="access-slash" d="M3 3l18 18"/>');
  const arrow=icon('<path d="M4 12h16m-7 -7 7 7 -7 7"/>');
  ROOT.innerHTML=`<div class="access-page"><div class="access-panel">
   <div class="access-art"><div class="access-tiles" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="access-brand"><img class="nethor-login-logo" src="./assets/icon.svg" width="50" height="50" alt=""><div>NETHOR<small>Netto Le Thor</small></div></div></div>
   <div class="access-content"><form id="loginForm" autocomplete="on">
    <h1>Connexion</h1>
    <p class="access-intro">Connecte-toi à ton espace NETHOR.</p>
    <label for="loginEmail">Identifiant ou e-mail</label>
    <div class="access-field">${person}<input type="text" name="username" id="loginEmail" required autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="254" enterkeyhint="next" placeholder="Ton identifiant ou ton e-mail"></div>
    <div class="access-password">
     <label for="loginPassword">Mot de passe</label>
     <div class="access-field">${lock}<input type="password" name="password" id="loginPassword" required autocomplete="current-password" enterkeyhint="go" placeholder="Ton mot de passe">
      <button type="button" class="access-eye" aria-controls="loginPassword" aria-label="Afficher le mot de passe">${eye}</button>
     </div>
     <small id="accessCaps" hidden>Verr. Maj. activé</small>
     <button type="button" class="access-link" data-action="forgot-password">Mot de passe oublié ?</button>
    </div>
    <div id="authMessage" role="alert" ${message?'':'hidden'}>${escapeHtml(message)}</div>
    <button type="submit" id="loginSubmit"><span>Se connecter</span>${arrow}</button>
    <button type="button" class="access-link access-back" hidden>Retour à la connexion</button>
   </form></div>
  </div></div>`;
  bindLoginViewport(ROOT.querySelector('.access-page'));
  const form=ROOT.querySelector('#loginForm'),password=form.querySelector('#loginPassword');
  if(!client){
    form.querySelectorAll('input,label,.access-field,.access-password').forEach(el=>{el.hidden=true;el.disabled=true;});
    form.querySelector('.access-intro').hidden=true;
    form.querySelector('#loginSubmit span').textContent='Réessayer';
    return;
  }
  const eyeButton=form.querySelector('.access-eye'),caps=form.querySelector('#accessCaps');
  function reveal(visible){
    password.type=visible?'text':'password';
    eyeButton.classList.toggle('revealed',visible);
    eyeButton.setAttribute('aria-label',(visible?'Masquer':'Afficher')+' le mot de passe');
  }
  form.addEventListener('pointerdown',event=>{
    if(event.target.closest('button')&&form.contains(document.activeElement)&&document.activeElement.matches('input'))event.preventDefault();
  });
  eyeButton.onclick=()=>reveal(password.type==='password');
  password.onkeyup=password.onkeydown=e=>{caps.hidden=!e.getModifierState?.('CapsLock');};
  password.onblur=()=>{caps.hidden=true;};
  form.oninput=()=>{form.querySelector('#authMessage').hidden=true;};
  function switchMode(recovery){
    if(form.getAttribute('aria-busy')==='true')return;
    reveal(false);
    password.value='';
    password.disabled=recovery;
    form.querySelector('.access-password').hidden=recovery;
    form.querySelector('.access-back').hidden=!recovery;
    form.querySelector('#authMessage').hidden=true;
    form.querySelector('h1').textContent=recovery?'Mot de passe oublié ?':'Connexion';
    form.querySelector('.access-intro').textContent=recovery?'Saisis ton identifiant ou ton e-mail pour recevoir un lien sur ton adresse de récupération.':'Connecte-toi à ton espace NETHOR.';
    form.querySelector('#loginSubmit span').textContent=recovery?'Envoyer le lien':'Se connecter';
    const id=form.querySelector('#loginEmail');
    id.enterKeyHint=recovery?'send':'next';
    (recovery||!id.value?id:password).focus();
  }
  form.querySelector('[data-action="forgot-password"]').onclick=()=>switchMode(true);
  form.querySelector('.access-back').onclick=()=>switchMode(false);
}
function fillDrawerAccount(drawer){
    const account=drawer.querySelector('.drawer-account');
    const name=String(state.profile.display_name||'').trim();
    account.querySelector('strong').textContent=name||'Mon compte';
    account.querySelector('small').textContent=listRole(state.profile.role);
    account.querySelector('.drawer-initials').textContent=name.split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]).join('').toUpperCase()||'N';
}
function renderShell(){
  releaseLoginViewport?.();
  ROOT.classList.toggle('staff-desktop-layout',isStaffDesktop());
  ROOT.innerHTML='<div class="app"><button id="sidebarBackdrop" type="button" class="mobile-drawer-backdrop" aria-label="Fermer le menu"></button><aside class="sidebar live-sidebar" id="sidebar"><div class="brand"><img class="nethor-sidebar-logo" src="./assets/icon.svg" width="43" height="43" alt=""><span class="nethor-sidebar-labels"><span class="nethor-sidebar-desktop"><strong>NETHOR</strong><small>Planning</small></span><span class="nethor-sidebar-mobile"><strong>NETHOR</strong><small>Netto Le Thor</small></span></span><button type="button" class="drawer-close" aria-label="Fermer la navigation"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><p class="nav-caption">VOTRE ESPACE</p><nav aria-label="Navigation">'+Object.entries(TITLES).filter(([key])=>canNavigate(key,state.profile,true)||(key==='promo'&&state.profile?.role==='admin')).map(([key,name])=>'<button type="button" class="nav-item" data-page="'+key+'" data-nav="'+key+'"'+(canNavigate(key,state.profile,smallScreen())?'':' hidden style="display:none"')+'>'+navIcon(smallScreen()&&key==='anomalies'?'sync':key)+(smallScreen()&&key==='anomalies'?'NethorSync':name)+'</button>').join('')+'</nav><div class="side-bottom"><div class="drawer-account"><span class="drawer-initials" aria-hidden="true"></span><div><strong></strong><small></small></div></div><div class="side-info"><span class="status-dot"></span> Connecté à NETHOR<small>Accès contrôlé par Supabase</small></div><button type="button" class="nav-item drawer-signout" data-action="logout">'+navIcon('logout')+'Déconnexion</button></div></aside><div class="workspace live-workspace"><header class="topbar"><div class="top-left"><button type="button" class="desktop-rail-toggle" aria-label="Masquer le menu latéral" aria-expanded="true" aria-controls="sidebar" title="Masquer le menu latéral"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/></svg></button><button type="button" class="mobile-brand" id="mobileMenu" aria-label="Ouvrir la navigation" aria-controls="sidebar" aria-expanded="false"><svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M3 12h13M3 18h18"/></svg></button><img class="nethor-header-logo" src="./assets/icon.svg" width="32" height="32" alt=""><div class="nethor-header-titles"><div class="nethor-desktop-titles"><span class="breadcrumb"><strong class="nethor-desktop-name">NETHOR</strong><span class="sep">/</span><span id="breadPage">Accueil</span></span></div><div class="nethor-mobile-titles"><strong>NETHOR</strong><span id="mobileCurrentPage">Accueil</span></div></div></div><button type="button" class="n2notif-button" id="planningNotificationButton" data-action="notifications-toggle" aria-label="Notifications de planning" aria-expanded="false" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg><span class="n2notif-badge" id="planningNotificationBadge" hidden></span></button><div class="top-actions"><span class="live-tag" id="connectionStatus" data-online="true">● EN LIGNE</span><span class="live-account" id="liveName"></span><button type="button" class="logout-btn" data-action="logout">Déconnexion</button></div></header><section class="n2notif-panel" id="planningNotificationPanel" hidden aria-label="Notifications de planning"></section><section class="n2ph-panel" id="personalPlanningHistoryPanel" hidden aria-label="Historique personnel du planning"></section><main id="screen" tabindex="-1" aria-live="polite"></main><footer class="live-bottom"><span>NETHOR 2 · Application officielle</span><span>Comptes et planning reliés à Supabase</span></footer></div></div><nav class="live-navigator '+(canViewTeam(state.profile)?'nav-count-5':'nav-count-4')+'" aria-label="Navigation rapide"><button type="button" data-page="home">'+navIcon('home')+'<span class="nav-label">Accueil</span></button><button type="button" data-page="planning">'+navIcon('planning')+'<span class="nav-label">Planning</span></button><button type="button" data-page="space">'+navIcon('space')+'<span class="nav-label">Mon espace</span></button>'+(canViewTeam(state.profile)?'<button type="button" data-page="team">'+navIcon('team')+'<span class="nav-label">Équipe</span></button>':'')+'<button type="button" data-page="promo">'+navIcon('promo')+'<span class="nav-label">Promotions</span></button></nav>';
  fillDrawerAccount(ROOT.querySelector('#sidebar'));
  const toggle=ROOT.querySelector('.desktop-rail-toggle');
  toggle.addEventListener('click',()=>{
    if(smallScreen())return;
    const collapsed=toggle.closest('.app').classList.toggle('rail-hidden');
    toggle.setAttribute('aria-expanded',String(!collapsed));
    toggle.title=collapsed?'Afficher le menu latéral':'Masquer le menu latéral';
    toggle.setAttribute('aria-label',toggle.title);
  });
  ROOT.querySelector('#liveName').textContent=state.profile.display_name||listRole(state.profile.role);
  ROOT.querySelectorAll('[data-nav="import"],[data-nav="history"]').forEach(el=>{
    if(el.dataset.nav==='import'&&state.access!=='manage')el.hidden=true;
    if(el.dataset.nav==='history'&&state.profile.role!=='admin')el.hidden=true;
  });
}
async function checkSession(){
  const gate=await loadAuthorizedSession(client);
  if(gate.status!=='authorized')return null;
  const {data,error}=await client.rpc('nethor2_my_planning_permission');
  if(error)throw Error('Impossible de vérifier les droits Planning : '+error.message);
  const access=String(data||'none');
  if(!['view','operate','manage'].includes(access))return null;
  return {gate,access};
}
async function signOut(){
  promoLibrary?.dispose();promoLibrary=null;
  mySpace=newSpace();
  closeFirstLoginRecovery();
  personalRequestId++;
  annualRequestId++;
  if(state.user?.id)clearRecoveryDismissed(state.user.id);
  recoveryPrompt={step:'closed',dismissed:false,saving:false,error:'',mailStatus:''};
  state.nethorSync={loaded:false,loading:false,status:null,error:''};
  state.importSync={loaded:false,loading:false,status:null,error:'',checkedAt:0};
  state.mobileSync={loaded:false,loading:false,planning:null,planningError:false,sync:null,syncError:false,checkedAt:0};
  state.accountSecurity={loaded:false,loading:false,configured:false,busy:false,error:false,message:'',kind:'',lastRequestAt:0};
  state.settingsPanel='home';state.settingsFeedback='';state.planningPreference='week';applyPreferences(readPreferences(null));
  state.planningLoadedAt=0;state.pwaUpdateReady=false;state.networkOnline=navigator.onLine;
  state.personal={weeks:[],absences:[],loadedAt:0,today:'',loading:false,weeksError:false,leaveError:false};
  state.planningNotifications={accessChecked:false,enabled:false,loaded:false,loading:false,open:false,items:[],error:'',checkedAt:0};
  state.personalHistory={open:false,loaded:false,loading:false,items:[],error:'',checkedAt:0};
  state.calendarSubscription={checked:false,enabled:false,loading:false,webcalUrl:'',httpsUrl:'',calendarName:'',error:''};
  try{await signOutNethorSession(client,state.user?.id);}catch(err){console.warn('Déconnexion',err);}
  syncController?.dispose();
  syncController=null;
  state.user=null;state.profile=null;state.weekData=null;state.profiles=[];state.importFile=null;state.importModel=null;state.importAnalysis=null;
  renderLogin();
}
async function startAuthorized(access){
  mySpace=newSpace();
  annualRequestId++;
  state.mobilePlanning.year=Number(dateInParis().slice(0,4));
  state.mobilePlanning.annual={year:null,weeks:[],loading:false,loaded:false,error:''};
  state.user=access.gate.user;
  state.profile=access.gate.profile;
  promoLibrary?.dispose();promoLibrary=createPromoLibrary(client,state.profile.role==='admin',state.user.id);
  state.settingsPanel='home';state.settingsFeedback='';
  state.networkOnline=navigator.onLine;
  state.planningPreference=readPlanningPreference(state.user.id);
  applyPreferences(readPreferences(state.user.id));
  state.page=state.preferences.start;
  state.view=state.planningPreference==='year'&&!annualAllowed()?'week':state.planningPreference;
  state.day=dateInParis();state.week=mondayOf(state.day);
  if(smallScreen()&&state.preferences.resume==='last'){
    const rememberedWeek=readPlanningWeek(state.user.id);
    if(rememberedWeek){state.week=rememberedWeek;state.day=datesFor(rememberedWeek).includes(dateInParis())?dateInParis():rememberedWeek;}
  }
  state.mobilePlanning.year=Number(state.day.slice(0,4));
  recoveryPrompt={step:'closed',dismissed:recoveryDismissed(state.user.id),saving:false,error:'',mailStatus:''};
  state.nethorSync={loaded:false,loading:false,status:null,error:''};
  state.importSync={loaded:false,loading:false,status:null,error:'',checkedAt:0};
  state.mobileSync={loaded:false,loading:false,planning:null,planningError:false,sync:null,syncError:false,checkedAt:0};
  state.accountSecurity={loaded:false,loading:false,configured:false,busy:false,error:false,message:'',kind:'',lastRequestAt:0};
  state.calendarSubscription={checked:false,enabled:false,loading:false,webcalUrl:'',httpsUrl:'',calendarName:'',error:''};
  state.access=access.access;
  state.lastCheck=Date.now();
  renderShell();
  syncController=createSyncController(client,ROOT,state.profile);
  syncController?.mount();
  await loadProfiles();
  await loadCalendarSubscriptionAccess();
  await loadPlanningNotifications(true);
  if(isMobileHome())void loadPersonalHome();
  await loadWeek();
  // Vérifier une fois la page mobile complètement montée : aucun écran de chargement
  // ni rendu du planning ne doit masquer la fenêtre de récupération.
  if(shouldCheckRecoveryOnLogin())void maybeOfferRecoveryAfterLogin();
  if(state.page==='planning'&&state.view==='year'&&annualAllowed())void loadAnnualWeeks(true);
  if(state.page==='home'&&isSyncOverviewRole(state.profile?.role,!smallScreen()))void loadNethorSyncStatus();
}
async function loadProfiles(){
  const {data,error}=await client.from('profiles').select('id,display_name,planning_name,planning_aliases,contract_hours,account_enabled,role').order('display_name',{ascending:true});
  if(error){state.profiles=[];console.warn('Liste des profils restreinte par les autorisations.');return;}
  state.profiles=Array.isArray(data)?data:[];
  const own=state.profiles.find(profile=>profile.id===state.user?.id);
  if(own)state.profile={...state.profile,planning_name:own.planning_name,planning_aliases:own.planning_aliases,contract_hours:own.contract_hours};
}
async function loadCalendarSubscriptionAccess(force=false){
  if(!state.user||state.calendarSubscription.loading)return;
  if(!force&&state.calendarSubscription.checked)return;
  const userId=state.user.id;
  state.calendarSubscription={...state.calendarSubscription,loading:true,error:''};
  try{
    const result=await readCalendarSubscription(client);
    if(state.user?.id!==userId)return;
    state.calendarSubscription={
      checked:true,loading:false,enabled:result.enabled===true,
      webcalUrl:result.webcalUrl||'',httpsUrl:result.httpsUrl||'',
      calendarName:result.calendarName||'',error:''
    };
  }catch(err){
    if(state.user?.id!==userId)return;
    state.calendarSubscription={checked:true,enabled:false,loading:false,webcalUrl:'',httpsUrl:'',calendarName:'',error:String(err?.message||err||'')};
  }finally{
    if(state.user?.id===userId&&state.page==='planning'&&isMobileHome())render();
  }
}
function planningNotificationDate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value||'')))return '';
  return parseDate(value).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});
}
function planningNotificationCreatedAt(value){
  const date=new Date(value||'');
  if(!Number.isFinite(date.getTime()))return '';
  return date.toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
}
function planningShiftMinutes(label){
  const text=String(label||'').trim();
  if(!text||/^repos$/i.test(text))return 0;
  const ranges=[...text.matchAll(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/g)];
  if(!ranges.length)return null;
  return ranges.reduce((sum,match)=>{
    const start=Number(match[1])*60+Number(match[2]);
    let end=Number(match[3])*60+Number(match[4]);
    if(end<start)end+=1440;
    return sum+(end-start);
  },0);
}
function planningDeltaText(minutes){
  if(!Number.isFinite(minutes))return '';
  if(minutes===0)return 'Durée de travail inchangée';
  const sign=minutes>0?'+':'−';
  const absolute=Math.abs(minutes);
  const h=Math.floor(absolute/60),m=absolute%60;
  const duration=h&&m?h+' h '+String(m).padStart(2,'0'):h?h+' h':m+' minutes';
  return sign+duration+' de travail prévue'+(absolute>60?'s':'');
}
function planningNotificationChange(item){
  const raw=String(item?.message||'').trim();
  const match=raw.match(/^\d{2}\/\d{2}\/\d{4}\s*·\s*(.+?)\s*→\s*(.+)$/);
  if(!match)return null;
  const oldShift=match[1].trim(),newShift=match[2].trim();
  const oldMinutes=planningShiftMinutes(oldShift),newMinutes=planningShiftMinutes(newShift);
  const delta=Number.isFinite(oldMinutes)&&Number.isFinite(newMinutes)?newMinutes-oldMinutes:null;
  return {oldShift,newShift,delta};
}
function planningNotificationMarkup(){
  const n=state.planningNotifications;
  const unread=n.items.filter(item=>!item.read_at).length;
  const items=state.preferences.alerts==='unread'?n.items.filter(item=>!item.read_at):n.items;
  const read=items.length-unread;
  const body=n.loading&&!n.loaded
    ?'<div class="n2notif-empty">Chargement…</div>'
    :n.error
      ?'<div class="n2notif-empty">'+escapeHtml(n.error)+'</div>'
      :items.length
        ?'<div class="n2notif-list">'+items.map(item=>{
          const day=planningNotificationDate(item.planning_date);
          const created=planningNotificationCreatedAt(item.created_at);
          const change=planningNotificationChange(item);
          const title=item.kind==='planning_shift_change'?'Planning modifié':(item.title||'Notification');
          const base=' data-planning-notification-id="'+Number(item.id)+'" data-notification-week="'+escapeHtml(item.week_start||'')+'" data-notification-date="'+escapeHtml(item.planning_date||'')+'"';
          const remove=item.read_at?'<button type="button" class="n2notif-delete" data-action="notification-delete" data-notification-delete-id="'+Number(item.id)+'" aria-label="Supprimer cette notification lue" title="Supprimer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg></button>':'';
          let card;
          if(change){
            const delta=planningDeltaText(change.delta);
            card='<button type="button" class="n2notif-item n2notif-change-card'+(item.read_at?'':' is-unread')+'"'+base+'><span class="n2notif-card-top"><strong>'+escapeHtml(title)+'</strong>'+(!item.read_at?'<span class="n2notif-new">Nouvelle</span>':'')+'</span><span class="n2notif-explain">Ton horaire du '+escapeHtml(day)+' a été modifié.</span><span class="n2notif-shift-grid"><span class="n2notif-shift-box"><small>ANCIEN HORAIRE</small><b>'+escapeHtml(change.oldShift)+'</b></span><span class="n2notif-shift-box"><small>NOUVEL HORAIRE</small><b>'+escapeHtml(change.newShift)+'</b></span></span>'+(delta?'<span class="n2notif-delta"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'+escapeHtml(delta)+'</span>':'')+'<span class="n2notif-meta">'+escapeHtml(created)+'<span aria-hidden="true">›</span></span></button>';
          }else{
            card='<button type="button" class="n2notif-item n2notif-generic'+(item.read_at?'':' is-unread')+'"'+base+'><span class="n2notif-dot" aria-hidden="true"></span><span class="n2notif-copy"><strong>'+escapeHtml(title)+'</strong><span class="n2notif-day">'+escapeHtml(day)+'</span><span class="n2notif-message">'+escapeHtml(item.message||'')+'</span><small>'+escapeHtml(created)+'</small></span><span class="n2notif-arrow" aria-hidden="true">›</span></button>';
          }
          return '<div class="n2notif-item-row'+(item.read_at?' has-delete':'')+'">'+card+remove+'</div>';
        }).join('')+'</div>'
        :n.items.length?'<div class="n2notif-empty">Tout est lu. Modifie le filtre dans Paramètres → Notifications pour revoir les alertes lues.</div>'
        :'<div class="n2notif-empty"><strong>Aucun changement d’horaire</strong><span>Les prochaines modifications qui te concernent apparaîtront ici.</span></div>';
  return '<button type="button" class="n2notif-scrim" data-action="notifications-close" aria-label="Fermer les notifications"></button><div class="n2notif-card"><div class="n2notif-head"><div><span>MON PLANNING</span><h2>Mes notifications</h2></div><div class="n2notif-head-actions">'+(unread?'<span class="n2notif-count">'+unread+' nouvelle'+(unread>1?'s':'')+'</span><button type="button" data-action="notifications-read-all">Tout lire</button>':'')+(read?'<button type="button" data-action="notifications-delete-read">Effacer les lues</button>':'')+'<button type="button" class="n2notif-close" data-action="notifications-close" aria-label="Fermer">×</button></div></div>'+body+'</div>';
}
function paintPlanningNotifications(){
  const button=ROOT.querySelector('#planningNotificationButton');
  const badge=ROOT.querySelector('#planningNotificationBadge');
  const panel=ROOT.querySelector('#planningNotificationPanel');
  if(!button||!badge||!panel)return;
  const n=state.planningNotifications;
  const visible=Boolean(n.enabled===true&&state.user);
  button.hidden=!visible;
  const unread=n.items.filter(item=>!item.read_at).length;
  badge.hidden=!visible||unread===0||state.preferences?.badge==='hide';
  badge.textContent=unread>99?'99+':String(unread);
  button.setAttribute('aria-expanded',String(visible&&n.open));
  panel.hidden=!(visible&&n.open);
  if(visible&&n.open)panel.innerHTML=planningNotificationMarkup();
  else panel.innerHTML='';
}
function paintPersonalPlanningHistory(){
  const panel=ROOT.querySelector('#personalPlanningHistoryPanel');
  if(!panel)return;
  const h=state.personalHistory;
  panel.hidden=!(h.open&&state.user);
  if(panel.hidden){panel.innerHTML='';return;}
  panel.innerHTML=renderPersonalPlanningHistory(h);
}
function newSpace(){
 const today=dateInParis();
 return {today,month:today.slice(0,7),annual:false,rows:new Map(),loading:true,error:false,request:0,checked:0};
}
let mySpace=newSpace();
async function loadSpace(){
 const view=mySpace,user=state.user?.id,request=++view.request;
 const today=dateInParis();
 if(view.today!==today&&view.month===view.today.slice(0,7))view.month=today.slice(0,7);
 view.today=today;
 view.error=false;view.loading=true;
 render();
 const {start,end}=periodBounds(view.month,view.annual);
 const [first,second]=[[mondayFor(start),mondayFor(end)],[mondayFor(today),mondayFor(moveDate(today,84))]]
  .sort((a,b)=>a[0].localeCompare(b[0]));
 // Ne pas télécharger les semaines entre deux périodes éloignées.
 const ranges=first[1]<second[0]?[first,second]:[[first[0],first[1]>second[1]?first[1]:second[1]]];
 try{
  const results=await Promise.all(ranges.map(([from,to])=>client.from('planning_weeks')
   .select('week_start,data').gte('week_start',from<MIN_PLANNING_DATE?MIN_PLANNING_DATE:from)
   .lte('week_start',to).order('week_start',{ascending:true}).limit(70)));
  if(view!==mySpace||user!==state.user?.id||request!==view.request)return;
  if(results.some(r=>r.error||!Array.isArray(r.data)))throw Error('Planning indisponible');
  view.rows=personalRows(results.flatMap(r=>r.data),state.profile);
 }catch{
  if(view!==mySpace||request!==view.request)return;
  view.error=true;
 }finally{
  if(view===mySpace&&request===view.request&&state.user?.id===user){
   view.checked=Date.now();view.loading=false;
   if(state.page==='space')render();
  }
 }
}
function changeSpacePeriod(action){
 const view=mySpace;
 if(action===(view.annual?'year':'month'))return;
 if(action==='now')view.month=dateInParis().slice(0,7);
 if(action==='year'||action==='month'){
  view.annual=action==='year';
  if(!view.annual&&!view.error&&!view.loading&&Date.now()-view.checked<120000){render();return;}
 }
 if(action==='prev'||action==='next'){
  const d=new Date(view.month+'-01T12:00Z');
  d.setUTCMonth(d.getUTCMonth()+(action==='next'?1:-1)*(view.annual?12:1));
  if(d.getUTCFullYear()<MIN_PLANNING_YEAR||d.getUTCFullYear()>9998)return;
  view.month=d.toISOString().slice(0,7);
 }
 void loadSpace();
}
async function loadPersonalPlanningHistory(force=false){
  if(!state.user||state.personalHistory.loading)return;
  const h=state.personalHistory;
  if(!force&&h.loaded&&Date.now()-h.checkedAt<120000){paintPersonalPlanningHistory();return;}
  h.loading=true;h.error='';paintPersonalPlanningHistory();
  try{
    h.items=await listPersonalPlanningHistory(client,{limit:240});
    h.loaded=true;h.error='';
  }catch(err){
    h.error='Impossible de charger ton historique personnel pour le moment.';
    console.warn('Historique personnel',String(err?.message||err));
  }finally{
    h.loading=false;h.checkedAt=Date.now();paintPersonalPlanningHistory();
  }
}
async function loadPlanningNotifications(forceAccess=false){
  if(!state.user||state.planningNotifications.loading)return;
  const n=state.planningNotifications;
  n.loading=true;
  try{
    if(forceAccess||!n.accessChecked){
      n.enabled=await getPlanningNotificationAccess(client);
      n.accessChecked=true;
      if(!n.enabled){n.items=[];n.loaded=true;n.open=false;n.error='';return;}
    }
    if(!n.enabled)return;
    n.items=await listPlanningChangeNotifications(client,{limit:40});
    n.loaded=true;n.error='';
  }catch(err){
    n.error='Notifications temporairement indisponibles.';
    console.warn('Notifications planning',String(err?.message||err));
    if(!n.accessChecked){n.enabled=false;n.open=false;}
  }finally{
    n.loading=false;n.checkedAt=Date.now();paintPlanningNotifications();
    if(n===state.planningNotifications&&state.page==='settings'&&state.settingsPanel==='notifications')render();
  }
}
async function markAllPlanningNotificationsRead(){
  if(!state.planningNotifications.enabled)return;
  try{
    await markAllPlanningChangeNotificationsRead(client);
    const now=new Date().toISOString();
    state.planningNotifications.items=state.planningNotifications.items.map(item=>item.read_at?item:{...item,read_at:now});
  }catch(err){state.planningNotifications.error='Lecture impossible. Rouvre les notifications pour réessayer.';}
  paintPlanningNotifications();
}
async function removePlanningNotification(button){
  const id=Number(button.dataset.notificationDeleteId);
  if(!Number.isSafeInteger(id)||id<=0)return;
  const item=state.planningNotifications.items.find(row=>Number(row.id)===id);
  if(!item?.read_at)return;
  button.disabled=true;
  try{
    await deletePlanningChangeNotification(client,id);
    state.planningNotifications.items=state.planningNotifications.items.filter(row=>Number(row.id)!==id);
    state.planningNotifications.error='';
  }catch(err){
    state.planningNotifications.error='Suppression temporairement indisponible.';
    console.warn('Suppression notification',String(err?.message||err));
  }
  paintPlanningNotifications();
}
async function removeReadPlanningNotifications(){
  if(!state.planningNotifications.enabled)return;
  const read=state.planningNotifications.items.filter(item=>item.read_at);
  if(!read.length)return;
  try{
    await deleteReadPlanningChangeNotifications(client);
    state.planningNotifications.items=state.planningNotifications.items.filter(item=>!item.read_at);
    state.planningNotifications.error='';
  }catch(err){
    state.planningNotifications.error='Suppression temporairement indisponible.';
    console.warn('Suppression notifications lues',String(err?.message||err));
  }
  paintPlanningNotifications();
}
async function openPlanningNotification(button){
  if(planningEditor.editing){window.alert('Enregistre ou annule les modifications avant d’ouvrir cette journée.');return;}
  if(weekLoadBusy)return;
  const session=state.planningNotifications;
  const id=Number(button.dataset.planningNotificationId);
  const week=String(button.dataset.notificationWeek||'');
  const day=String(button.dataset.notificationDate||'');
  if(Number.isFinite(id)){
    try{
      await markPlanningChangeNotificationRead(client,id);
      if(session!==state.planningNotifications)return;
      const item=session.items.find(row=>Number(row.id)===id);
      if(item&&!item.read_at)item.read_at=new Date().toISOString();
    }catch(err){console.warn('Lecture notification',String(err?.message||err));}
  }
  if(session!==state.planningNotifications)return;
  state.planningNotifications.open=false;
  paintPlanningNotifications();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(week))return;
  state.page='planning';
  state.week=week;
  state.day=/^\d{4}-\d{2}-\d{2}$/.test(day)?day:week;
  state.view='day';
  state.mobilePlanning.dayFilter='all';
  closeMobileMenu();
  await loadWeek();
  const scroller=ROOT.querySelector('#screen');if(scroller)scroller.scrollTop=0;
}
function visibleModel(source=state.weekData?.model){
  return planningForDisplay(source,state.profiles);
}
function analyze(model){
  if(!model||!Array.isArray(model.employees)||!model.days)return {people:[],issues:[],coverage:[]};
  const dates=datesFor(model.weekStart),people=[],issues=[];
  const slots=Number(model.slotCount)||58;
  const minutes=Number(model.slotMinutes)||15;
  const start=Number(model.startTime??6)*60;
  for(let i=0;i<model.employees.length;i++){
    const employee=model.employees[i];
    const profile=state.profiles.find(p=>[p.planning_name,p.display_name,...(p.planning_aliases||[])].some(n=>normalizeName(n)===normalizeName(employee.name)));
    const days=dates.map(date=>{
      const cells=model.days[date]?.cells?.[i];
      if(!Array.isArray(cells)||cells.length!==slots)return {date,hours:0,ranges:[],issues:[{code:'INVALID_ROW',severity:'error'}]};
      try{
        return {date,cells,...analyzeEmployeeDay({employeeId:profile?.id||null,cells,startMinutes:start,minutesPerSlot:minutes})};
      }catch{return {date,hours:0,ranges:[],issues:[{code:'INVALID_ROW',severity:'error'}]};}
    });
    const total=Number(days.reduce((sum,d)=>sum+d.hours,0).toFixed(2));
    const fromExcel=Number(employee.excelContractHours);
    const fromProfile=Number(profile?.contract_hours);
    const contract=Number.isFinite(fromExcel)&&employee.excelContractHours!=null?fromExcel:profile?.contract_hours!=null&&Number.isFinite(fromProfile)?fromProfile:null;
    const difference=contract===null?null:compareContractHours(total,contract);
    for(const d of days)for(const issue of d.issues)issues.push({...issue,name:employee.name,date:d.date});
    if(difference!==null&&difference!==0)issues.push({code:'CONTRACT_DIFFERENCE',name:employee.name,difference,contract,total,severity:'info'});
    people.push({name:employee.name,profile,total,contract,difference,days});
  }
  const coverage=dates.map((date,di)=>{
    const cells=model.days[date]?.cells||[];
    const working=Array.from({length:slots},(_,s)=>cells.reduce((sum,row)=>sum+(row?.[s]==='g'||row?.[s]==='b'?1:0),0));
    const present=people.filter(p=>p.days[di].hours>0).length;
    const active=working.filter(n=>n>0);
    if(active.length && active.filter(n=>n===1).length>=4){
      issues.push({code:'LOW_COVERAGE',name:'Magasin',date,minutes:active.filter(n=>n===1).length*minutes,severity:'info'});
    }
    return {date,present,max:Math.max(0,...working),min:active.length?Math.min(...active):0};
  });
  return {people,issues,coverage};
}
async function jumpMobilePlanning(day){
  if(weekLoadBusy||!smallScreen()||state.page!=='planning'||!['week','day'].includes(state.view))return;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<MIN_PLANNING_DATE||iso(parseDate(day))!==day)return;
  const week=mondayOf(day);
  if(week<MIN_PLANNING_DATE)return;
  if(week!==state.week)state.weekData=null;
  state.week=week;
  state.day=day;
  state.mobilePlanning.dayFilter='all';
  state.mobilePlanning.awayExpanded=false;
  if(state.weekData)render();
  else await loadWeek();
}
async function loadWeek(){
  if(weekLoadBusy)return;
  const requestedWeek=state.week;
  const request=++weekRequestId;
  const previous=state.weekData;
  weekLoadBusy=true;
  state.loading=true;state.error='';render();
  try{
    const result=await getPlanningWeek(client,requestedWeek);
    if(request!==weekRequestId||state.week!==requestedWeek)return;
    state.weekData=result;
    state.planningLoadedAt=Date.now();
    if(smallScreen()&&state.user?.id)savePlanningWeek(state.user.id,requestedWeek);
  }catch(err){
    if(request!==weekRequestId)return;
    const sameWeek=previous?.model?.weekStart===requestedWeek;
    state.weekData=sameWeek?previous:null;
    state.error='Lecture du planning impossible : '+String(err.message||err)+(navigator.onLine?'':' · Appareil hors ligne.');
  }
  finally{
    if(request===weekRequestId){weekLoadBusy=false;state.loading=false;render();}
  }
}
function renderPageHeader(category,title,description,actions=''){
  return '<div class="page-header"><div><p class="eyebrow">'+escapeHtml(category)+'</p><h1>'+escapeHtml(title)+'</h1><p>'+escapeHtml(description)+'</p></div>'+(actions?'<div class="actions">'+actions+'</div>':'')+'</div>';
}
function shift(ranges){
  if(!ranges?.length)return '<div class="off">Repos</div>';
  return '<div class="shift">'+ranges.map(r=>hhmm(r.startMinutes)+'–'+hhmm(r.endMinutes)).join('<i>puis</i>')+'</div>';
}
const adminPlanningDesktop=()=>!smallScreen()&&state.page==='planning'&&state.profile?.role==='admin';
const planningEditorDesktopAllowed=()=>!smallScreen()&&state.page==='planning'&&['admin','role_point-de-vente'].includes(state.profile?.role);
function clearPlanningEditor(message='',messageKind='info'){
  planningEditor={editing:false,week:null,draft:null,active:null,dirty:false,busy:false,message,messageKind};
}
function startPlanningEditor(){
  if(!planningEditorDesktopAllowed()||!state.weekData?.model||state.weekData.locked||planningEditor.busy)return;
  planningEditor={editing:true,week:state.week,draft:clonePlanningModel(state.weekData.model),active:null,dirty:false,busy:false,message:'Clique sur une journée pour modifier ses horaires.',messageKind:'info'};
  state.view='week';
  render();
}
function cancelPlanningEditor(){
  if(!planningEditor.editing)return;
  clearPlanningEditor('Modifications annulées.','info');
  render();
}
async function savePlanningEditor(lockAfter=false){
  if(!planningEditorDesktopAllowed()||!planningEditor.editing||!planningEditor.draft||planningEditor.busy)return;
  planningEditor.busy=true;planningEditor.message='Enregistrement du planning…';planningEditor.messageKind='info';render();
  try{
    const gate=await checkSession();
    const editorRole=gate?.gate?.profile?.role;
    if(!gate||!['admin','role_point-de-vente'].includes(editorRole))throw Error('Droits d’édition du planning requis.');
    if(lockAfter&&editorRole!=='admin')throw Error('Seul l’administrateur peut verrouiller une semaine.');
    if(state.week!==planningEditor.week)throw Error('La semaine affichée a changé. Modifications non publiées.');
    const outcome=await saveAdminPlanningWeek(client,{
      weekStart:state.week,expectedRevision:state.weekData?.revision,model:planningEditor.draft,lockAfter
    });
    if(outcome.status==='conflict')throw Error('Le planning a changé depuis le début de l’édition. Recharge la semaine avant de recommencer.');
    if(outcome.status==='locked')throw Error('Cette semaine a été verrouillée entre-temps.');
    if(outcome.status==='forbidden')throw Error('Les droits d’édition du planning ne sont plus actifs.');
    if(outcome.status==='invalid')throw Error('Le brouillon ne respecte pas la structure du planning.');
    if(outcome.status==='not_found')throw Error('Cette semaine n’existe plus dans le planning publié.');
    const message=lockAfter?'Planning enregistré et semaine verrouillée.':'Planning enregistré.';
    clearPlanningEditor(message,'success');
    await loadWeek();
    planningEditor.message=message;planningEditor.messageKind='success';render();
  }catch(error){
    planningEditor.busy=false;planningEditor.message=String(error?.message||error);planningEditor.messageKind='error';render();
  }
}
async function changePlanningWeekLock(locked){
  if(!adminPlanningDesktop()||!state.weekData?.revision||planningEditor.busy)return;
  planningEditor.busy=true;planningEditor.message=locked?'Verrouillage de la semaine…':'Déverrouillage de la semaine…';planningEditor.messageKind='info';render();
  try{
    const gate=await checkSession();
    if(!gate||gate.gate.profile?.role!=='admin')throw Error('Droits administrateur requis.');
    const outcome=await setAdminPlanningWeekLock(client,{weekStart:state.week,expectedRevision:state.weekData.revision,locked});
    if(outcome.status==='conflict')throw Error('Le planning a changé. Actualise la semaine avant de réessayer.');
    if(outcome.status==='forbidden')throw Error('Les droits administrateur ne sont plus actifs.');
    if(outcome.status==='not_found')throw Error('Cette semaine n’existe plus.');
    const message=locked?'Semaine verrouillée : NethorSync ne peut plus la remplacer.':'Semaine déverrouillée : NethorSync peut de nouveau la mettre à jour.';
    clearPlanningEditor(message,'success');
    await loadWeek();
    planningEditor.message=message;planningEditor.messageKind='success';render();
  }catch(error){
    planningEditor.busy=false;planningEditor.message=String(error?.message||error);planningEditor.messageKind='error';render();
  }
}
async function loadCollaboratorHistory(){
 if(!adminPlanningDesktop()||collaboratorHistory.loading||collaboratorHistory.loaded)return;
 const request=++collaboratorsRequestId;
 collaboratorHistory.loading=true;collaboratorHistory.error='';render();
 try{
  const first=new Map();
  for(let from=0;from<100000;from+=500){
   const {data,error}=await client.from('planning_weeks').select('week_start,data').gte('week_start',MIN_PLANNING_DATE).order('week_start',{ascending:true}).range(from,from+499);
   if(error)throw error;
   if(request!==collaboratorsRequestId)return;
   for(const row of data||[]){
    for(const employee of row.data?.employees||[]){
     const name=String(employee?.name||'').trim();const key=normalizeName(name);
     if(!key||hiddenPlanningName(name))continue;
     if(!first.has(key))first.set(key,{name,date:row.week_start});
    }
   }
   if(!data||data.length<500)break;
   if(from>=99500)throw Error('Historique trop volumineux pour être affiché intégralement.');
  }
  collaboratorHistory.items=[...first.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name,'fr'));
  collaboratorHistory.loaded=true;
 }catch(_){collaboratorHistory.error='Lecture de l’historique indisponible. Réessayer ultérieurement.';}
 finally{if(request===collaboratorsRequestId){collaboratorHistory.loading=false;render();}}
}
function summary(metrics){
  const planned=metrics.people.filter(p=>p.total>0).length;
  const total=metrics.people.reduce((sum,p)=>sum+p.total,0);
  const third=adminPlanningDesktop()?'<article class="live-stat n2collab-stat"><button type="button" class="n2collab-trigger" data-action="collaborators-toggle" aria-expanded="'+collaboratorHistory.open+'"><label>Collaborateurs</label><strong>'+(collaboratorHistory.loaded?collaboratorHistory.items.length:'—')+'</strong><small>Historique des plannings · Ouvrir ↗</small></button></article>':'<article class="live-stat"><label>Points à vérifier</label><strong>'+metrics.issues.length+'</strong><small>Contrôles automatiques</small></article>';
  return '<section class="live-summary"><article class="live-stat"><label>Collaborateurs planifiés</label><strong>'+planned+'</strong><small>Sur la semaine</small></article><article class="live-stat"><label>Heures planifiées</label><strong>'+hours(total)+'</strong><small>Total calculé</small></article>'+third+'</section>';
}
const desktopAnnualAllowed=()=>!smallScreen()&&['admin','role_point-de-vente','responsable','employe'].includes(state.profile?.role);
const annualAllowed=()=>smallScreen()||desktopAnnualAllowed();
function weekNav(){
  return '<div class="live-week-wrapper"><div class="live-paging"><button class="icon-btn" data-action="prev" aria-label="Semaine précédente">‹</button><strong>'+shortDate(state.week)+' – '+shortDate(plusDays(state.week,6))+'</strong><button class="icon-btn" data-action="next" aria-label="Semaine suivante">›</button></div><div class="segmented"><button data-action="week-view" class="'+(state.view==='week'?'selected':'')+'">Semaine</button><button data-action="day-view" class="'+(state.view==='day'?'selected':'')+'">Jour</button>'+(desktopAnnualAllowed()?'<button data-action="year-view">Année</button>':'')+'</div></div>';
}
function accountLinkControl(name){
 const accounts=state.profiles.filter(a=>a.account_enabled===true&&!hiddenPlanningName(a.planning_name||a.display_name));
 const opts='<option value="">Sélectionner un compte</option>'+accounts.map(a=>'<option value="'+escapeHtml(a.id)+'">'+escapeHtml(a.display_name||'Utilisateur')+'</option>').join('');
 return '<details class="n2-link-menu"><summary aria-label="Associer un compte à '+escapeHtml(name)+'" title="Associer un compte">'+'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="8" r="3.5"/><path d="M3 20v-2a7 7 0 0 1 12-4.9M19 14v7m-3.5-3.5h7"/></svg>'+'</summary><div class="n2-link-panel"><strong>Associer un compte</strong><p>'+escapeHtml(name)+'</p><label>Compte existant<select data-link-select="'+escapeHtml(name)+'" aria-label="Compte à associer à '+escapeHtml(name)+'">'+opts+'</select></label><button type="button" class="btn primary" data-link-save="'+escapeHtml(name)+'">Lier ce compte</button><button type="button" class="btn n2-link-create" data-account-create-for="'+escapeHtml(name)+'">Créer un compte</button></div></details>';
}
function personWithAccountLink(p){
 const identity=person(p.name);
 if(smallScreen()||state.profile?.role!=='admin'||p.profile)return identity;
 return '<span class="n2-person-account">'+identity+accountLinkControl(p.name)+'</span>';
}
async function loadStaffMonth(){
 const month=staffDetail.month,name=staffDetail.name,request=++staffDetail.request;
 if(!month||!name)return;
 staffDetail.loading=true;staffDetail.error='';staffDetail.weeks=[];render();
 const start=month+'-01',last=new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),0).getDate();
 const lastDay=month+'-'+String(last).padStart(2,'0');
 const firstMonday=mondayOf(start),lastMonday=mondayOf(lastDay);
 const weeks=[];for(let d=firstMonday;d<=lastMonday;d=plusDays(d,7))weeks.push(d);
 try{
  const records=await Promise.all(weeks.map(async w=>({week:w,data:await getPlanningWeek(client,w)})));
  if(request!==staffDetail.request)return;
  staffDetail.weeks=records;
 }catch(error){if(request!==staffDetail.request)return;staffDetail.error='Lecture du mois impossible : '+String(error.message||error);}
 finally{if(request===staffDetail.request){staffDetail.loading=false;render();}}
}
function renderStaffDetail(metrics){
 if(!staffDetail.name||!staffDetail.showMonth||!staffPlanningRole())return '';
 const name=staffDetail.name,person=metrics.people.find(p=>p.name===name);
 const profileId=person?.profile?.id;
 const allNames=new Set([normalizeName(name),...(person?.profile?[person.profile.planning_name,person.profile.display_name,...(person.profile.planning_aliases||[])].filter(Boolean).map(normalizeName):[])]);
 const entries=staffDetail.weeks.flatMap(record=>{
  if(!record.data?.model)return [];
  return analyze(visibleModel(record.data.model)).people.filter(p=>profileId?(p.profile?.id===profileId||allNames.has(normalizeName(p.name))):allNames.has(normalizeName(p.name))).flatMap(p=>p.days);
 });
 const dataByDate=new Map();
 for(const day of entries){const old=dataByDate.get(day.date);if(!old||(!old.ranges?.length&&day.ranges?.length))dataByDate.set(day.date,day);}
 const yyyy=Number(staffDetail.month.slice(0,4)),mm=Number(staffDetail.month.slice(5,7));
 const count=new Date(yyyy,mm,0).getDate(),lead=(new Date(yyyy,mm-1,1).getDay()+6)%7;
 const cells=Array.from({length:lead},()=>'<div class="n2staff-cal-empty"></div>');
 let minutes=0,worked=0;
 for(let day=1;day<=count;day++){
  const date=staffDetail.month+'-'+String(day).padStart(2,'0'),entry=dataByDate.get(date);
  const ranges=entry?.ranges||[];
  const duration=ranges.reduce((sum,r)=>sum+(r.endMinutes-r.startMinutes),0);
  if(duration>0){minutes+=duration;worked++;}
  const leave=entry?.cells?.includes('y'),kind=leave?'leave':ranges.length?(ranges[0].startMinutes<720?'morning':'afternoon'):'rest';
  const label=ranges.map(r=>hhmm(r.startMinutes)+'–'+hhmm(r.endMinutes)).join(' · ')||(entry?(leave?'Congés':'Repos'):'Non publié');
  cells.push('<div class="n2staff-cal-day" data-kind="'+(entry?kind:'missing')+'"><strong>'+day+'</strong><span>'+escapeHtml(label)+'</span></div>');
 }

 const monthLabel=new Date(yyyy,mm-1,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
 const monthly='<div class="n2staff-month-nav"><button data-action="staff-prev" aria-label="Mois précédent">‹</button><strong>'+escapeHtml(monthLabel)+'</strong><button data-action="staff-next" aria-label="Mois suivant">›</button></div>'+(staffDetail.loading?'<p>Chargement des semaines publiées…</p>':staffDetail.error?'<p role="alert">'+escapeHtml(staffDetail.error)+'</p>':'<div class="n2staff-stats"><span>'+worked+' jours travaillés</span><span>'+(minutes/60).toLocaleString('fr-FR',{maximumFractionDigits:2})+' h sur les journées disponibles</span></div><div class="n2staff-calendar">'+['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].map(d=>'<div class="n2staff-cal-head">'+d+'</div>').join('')+cells.join('')+'</div><p class="n2staff-note">Non publié : aucun planning disponible pour cette date.</p>');
 return '<div class="n2dash-overlay" data-staff-backdrop><section class="n2dash-modal n2staff-modal n2dash-person-modal" role="dialog" aria-modal="true" aria-label="Planning de '+escapeHtml(name)+'"><header class="n2dash-modal-head"><div class="n2dash-person-heading"><span class="n2dash-avatar">'+escapeHtml(name.charAt(0))+'</span><span><h2>'+escapeHtml(name)+'</h2><small>Planning individuel</small></span></div><button type="button" class="n2dash-close" data-action="staff-close" aria-label="Fermer">×</button></header><div class="n2dash-modal-body">'+monthly+'</div></section></div>';
}
function planningCard(metrics){
  let content='';
  const dates=datesFor(state.week);
  // La palette est réservée à la consultation sur la page Planning Desktop/PWA.
  // Vue neutre identique dans Vue d’ensemble et Planning, sans palette Excel.
  const desktopColors=false;
  const first=Number(state.weekData?.model?.startTime??6)*60;
  const step=Number(state.weekData?.model?.slotMinutes)||15;
  const planningDay=day=>desktopColors?renderDesktopPlanningDay(day.cells,first,step):shift(day.ranges);
  if(!state.weekData)content='<div class="live-empty"><strong>Aucun planning publié pour cette semaine</strong>Utilise les flèches pour choisir une semaine existante.</div>';
  else if(state.view==='week'){
    content='<div class="desktop-planning-table table-scroll"><table class="table"><thead><tr><th>Collaborateur</th>'+dates.map((d,i)=>'<th>'+DAYS[i]+'<br>'+shortDate(d)+'</th>').join('')+'<th>Total</th></tr></thead><tbody>'+metrics.people.map(p=>'<tr class="n2staff-row" data-staff-person="'+escapeHtml(p.name)+'"><td>'+personWithAccountLink(p)+'</td>'+p.days.map(day=>'<td>'+planningDay(day)+'</td>').join('')+'<td class="live-hours">'+hours(p.total)+'</td></tr>').join('')+'</tbody></table></div>'+
    '<div class="mobile-week-list">'+(metrics.people.length?metrics.people.map(p=>'<article class="mobile-week-person"><header><div>'+personWithAccountLink(p)+'<small>'+p.days.filter(d=>d.hours>0).length+' jour(s) planifié(s)</small></div><span class="mobile-hours">'+hours(p.total)+'</span></header><div class="mobile-week-days">'+p.days.map((d,i)=>'<button type="button" class="mobile-week-day" data-day="'+dates[i]+'"><span class="mobile-week-date"><b>'+DAYS[i]+'</b><small>'+shortDate(d.date)+'</small></span><span class="mobile-week-shift">'+shift(d.ranges)+'</span><span class="mobile-week-duration">'+(d.hours?hours(d.hours):'')+'</span></button>').join('')+'</div></article>').join(''):'<div class="live-empty">Aucun collaborateur planifié.</div>')+'</div>';
  }else{
    if(!dates.includes(state.day))state.day=state.week;
    const di=dates.indexOf(state.day);
    content='<div class="live-day-nav">'+dates.map((d,i)=>'<button data-day="'+d+'" class="'+(d===state.day?'active':'')+'">'+DAYS[i]+'<br>'+shortDate(d)+'</button>').join('')+'</div><div class="live-day-grid">'+metrics.people.map(p=>'<div class="live-day-item n2staff-row" data-staff-person="'+escapeHtml(p.name)+'">'+personWithAccountLink(p)+planningDay(p.days[di])+(desktopColors&&!p.days[di].hours?'':'<div class="sub">'+hours(p.days[di].hours)+' travaillées</div>')+'</div>').join('')+'</div>';
  }
  return '<section class="card live-week-card'+(desktopColors?' n2-desktop-planning-palette':'')+'"><div class="card-head"><div><h2 class="card-title">Planning de l’équipe</h2><p class="sub">'+(state.weekData?escapeHtml(state.weekData.sourceFile||'Semaine publiée'):'Aucune version enregistrée')+'</p></div><button type="button" class="text-link" data-action="refresh">Actualiser ↻</button></div>'+weekNav()+(desktopColors&&state.weekData?renderDesktopPlanningLegend():'')+content+'</section>';
}
const issueLabels={SHORT_SHIFT:['Créneau très court','Plage de travail de 30 minutes ou moins'],LONG_BREAK:['Longue coupure','Interruption d’au moins 2 heures'],LONG_DAY:['Journée longue','Plus de 10 heures planifiées sur une journée'],CONTRACT_DIFFERENCE:['Différence heures contrat','Écart informatif entre heures planifiées et volume contractuel'],LOW_COVERAGE:['Couverture limitée','Une seule personne planifiée pendant une période prolongée'],INVALID_ROW:['Données incohérentes','Le tableau ne correspond pas à la structure attendue']};
function issueRows(issues,limit=Infinity){
  const selected=issues.slice(0,limit);
  if(!selected.length)return '<div class="live-empty"><strong>Aucune anomalie relevée</strong>Les contrôles automatiques ne signalent rien pour cette semaine.</div>';
  return selected.map(item=>{
    const info=issueLabels[item.code]||['Point à vérifier','Contrôle manuel nécessaire'];
    return '<div class="live-alert"><span class="alert-icon '+(item.severity==='error'?'error':'')+'">◇</span><div><strong>'+escapeHtml(item.name)+' · '+info[0]+'</strong><p>'+info[1]+(item.date?' · '+shortDate(item.date):'')+(item.difference!=null?' · '+hours(item.difference):'')+'</p></div></div>';
  }).join('');
}
function alertsCard(metrics,limited){
  return '<section class="card"><div class="card-head"><div><h2 class="card-title">Détection d’anomalies</h2><p class="sub">'+metrics.issues.length+' point(s) à vérifier</p></div>'+(limited?'<button class="text-link" data-page="anomalies">Tout voir →</button>':'')+'</div>'+issueRows(metrics.issues,limited?5:Infinity)+'</section>';
}
function coverageCard(metrics){
  const max=Math.max(1,...metrics.coverage.map(d=>d.present));
  return '<section class="card"><div class="card-head"><div><h2 class="card-title">Couverture du magasin</h2><p class="sub">Effectifs planifiés par journée</p></div></div><div class="card-body">'+metrics.coverage.map((r,i)=>'<div class="live-coverage-row"><span><b>'+DAYS[i]+' '+shortDate(r.date)+'</b>'+r.present+' personne(s)</span><div class="live-progress"><div style="width:'+(r.present/max*100)+'%"></div></div></div>').join('')+'</div></section>';
}
function homePwaInstall(){
  if(window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true)return '';
  return '<section class="pwa-home-install" id="pwaHomeCard" aria-label="Installer NETHOR sur le téléphone">'+
    '<img class="pwa-home-logo" src="./assets/nethor-logo-192-v8.png" alt="" width="60" height="60">'+
    '<div class="pwa-home-copy"><strong>NETHOR</strong><span>Ajoute le planning à ton écran d’accueil.</span><small>nethor.fr · Une seule application</small></div>'+
    '<button type="button" class="btn primary pwa-home-action" data-action="install-pwa">Installer</button>'+
    '<p class="pwa-home-help" id="installInstructions" hidden aria-live="polite"></p>'+
  '</section>';
}

/* Accueil compact personnel (mobile et PWA) : aucune donnée RH dans le cache PWA. */
async function loadPersonalHome(){
  if(!state.user||!isMobileHome()||state.personal.loading)return;
  const requestId=++personalRequestId, userId=state.user.id, today=dateInParis();
  state.personal.loading=true;
  if(state.page==='home')render();
  // Même période de recherche (12 semaines) que l'ancien accueil mobile.
  const monday=mondayFor(today), until=moveDate(monday,77);
  const [weeksRes,leaveRes]=await Promise.allSettled([
    client.from('planning_weeks').select('week_start,data').gte('week_start',monday).lte('week_start',until).order('week_start',{ascending:true}).limit(12),
    client.from('planning_absences').select('type,start_date,end_date,status')
      .eq('user_id',userId).eq('type','leave').in('status',['pending','approved'])
      .gte('end_date',today).order('start_date',{ascending:true}).limit(30)
  ]);
  if(requestId!==personalRequestId||state.user?.id!==userId)return;
  const w=weeksRes.status==='fulfilled'?weeksRes.value:null;
  const l=leaveRes.status==='fulfilled'?leaveRes.value:null;
  state.personal={
    weeks:!w?.error&&Array.isArray(w?.data)?w.data.map(row=>({...row,data:planningForDisplay(row.data)})):[],
    absences:!l?.error&&Array.isArray(l?.data)?l.data:[],
    loadedAt:Date.now(),
    today,
    loading:false,
    weeksError:!!w?.error||!w,
    leaveError:!!l?.error||!l
  };
  if(state.page==='home')render();
}
function mobileOverviewDate(date,weekday=true){
  const day=new Date(date+'T12:00:00Z');
  return day.toLocaleDateString('fr-FR',{timeZone:'UTC',...(weekday?{weekday:'short'}:{}),day:'2-digit',month:'2-digit'}).replaceAll('.','');
}
function mobileOverviewHours(ranges){
  return ranges.map(r=>hhmm(r.start)+'–'+hhmm(r.end)).join(' · ');
}
function activityMarkup(row){
  const progress=plannedActivity(row);
  if(!progress)return '';
  const {phase,minutes,elapsed,total}=progress;
  const h=Math.floor(minutes/60),m=minutes%60;
  const wait=[h?h+' h':'',m?m+' min':''].filter(Boolean).join(' ');
  const message={before:'Début prévu dans '+wait,break:'Reprise prévue dans '+wait,
    during:(row.ranges.length>1?'Fin du créneau prévue dans ':'Fin prévue dans ')+wait,
    done:'Horaires prévus terminés'}[phase];
  return '<span>'+escapeHtml(message)+'</span>'+
    (elapsed&&elapsed<total?'<progress aria-label="Temps planifié écoulé, hors coupures" max="'+total+'" value="'+elapsed+'"></progress>':'');
}
function refreshHomeClock(){
  if(!state.user||!isMobileHome()||state.page!=='home'||document.hidden||state.personal.loading)return;
  const el=ROOT.querySelector('.n2h-clock');
  if(!el)return;
  const today=dateInParis();
  if(state.personal.today!==today){void loadPersonalHome();return;}
  const row=personalOverview(state.personal.weeks,state.profile,[],today,{calendarDays:1,lookaheadDays:0}).days[0];
  const html=activityMarkup(row);
  if(el.innerHTML!==html)el.innerHTML=html;
}
setInterval(refreshHomeClock,15000);
document.addEventListener('visibilitychange',refreshHomeClock);
function mobileOverviewPage(){
  const today=dateInParis(), name=String(state.profile?.display_name||'').split(' ')[0];
  const snapshot=state.personal, ready=!!snapshot.loadedAt&&!snapshot.loading;
  const data=ready?personalOverview(snapshot.weeks,state.profile,snapshot.absences,today):null;
  const linked=data?.linked!==false;
  const loadedPlanning=ready&&!snapshot.weeksError;
  const schedule=(data?.days||Array.from({length:7},(_,i)=>({date:moveDate(today,i),kind:'unknown'})))
    .map(row=>{
      const weekday=mobileOverviewDate(row.date);
      const now=row.date===today;
      const kind=ready?row.kind:'unknown';
      const description=kind==='work'?mobileOverviewHours(row.ranges):
        kind==='leave'?'Congé planifié':kind==='rest'?'Repos':
        kind==='unlinked'?'Compte non associé':ready?(snapshot.weeksError?'Planning indisponible':'Non publié'):'Chargement…';
      const duration=kind==='work'?hours(row.hours):'';
      return '<button type="button" class="n2h-day n2h-day-'+escapeHtml(kind)+(now?' today':'')+'" data-home-planning-date="'+escapeHtml(row.date)+'" aria-label="'+escapeHtml(weekday+' : '+description+' — ouvrir le planning')+'">'+
        '<span class="n2h-day-date">'+escapeHtml(weekday)+'</span>'+
        '<strong class="n2h-day-value">'+escapeHtml(description)+'</strong>'+
        '<span class="n2h-day-hours">'+escapeHtml(duration)+'</span></button>';
    }).join('');
  const leave=data?.nextLeave||null;
  const leaveLabel=!loadedPlanning&&snapshot.weeksError&&snapshot.leaveError?'Données indisponibles':
    !ready?'Chargement…':leave?(leave.start<=today&&leave.end>=today?'En cours':mobileOverviewDate(leave.start,false)):'Aucun congé renseigné';
  const leaveRange=leave?(leave.start===leave.end?'Le '+mobileOverviewDate(leave.start,false):
    'Du '+mobileOverviewDate(leave.start,false)+' au '+mobileOverviewDate(leave.end,false)):'Aucune date connue';
  const leaveStatus=leave?.status==='approved'?'Validé':leave?.status==='pending'?'En attente':
    leave?.status==='planned'?'Inscrit au planning':snapshot.leaveError?'Statut indisponible':'Non renseigné';
  const leaveTone=leave?.status==='approved'?'approved':leave?.status==='pending'?'pending':
    leave?.status==='planned'?'planned':'unknown';
  const rest=data?.nextRest||null;
  const restLabel=!ready?'Chargement…':snapshot.weeksError?'Planning indisponible':
    rest?(rest===moveDate(today,1)?'Demain':mobileOverviewDate(rest)):'Non déterminé';
  const restDetail=rest?'Prochain jour sans horaire de travail':
    'Selon les plannings publiés';
  const dayWord=new Date(today+'T12:00:00Z').toLocaleDateString('fr-FR',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long'});
  const days=data?.days||[];
  const todayRow=days.find(row=>row.date===today);
  const todayWork=ready&&todayRow?.kind==='work';
  const todayHours=todayWork?mobileOverviewHours(todayRow.ranges):
    !ready?'Chargement…':todayRow?.kind==='unlinked'?'Compte non associé':todayRow?.kind==='leave'?'En congé':todayRow?.kind==='rest'?'Repos':
    snapshot.weeksError?'Planning indisponible':'Aucun horaire publié';
  const todayDuration=todayWork?hours(todayRow.hours):'';
  const nextWork=data?.nextWork;
  const nextWorkDate=nextWork?mobileOverviewDate(nextWork.date,false):'Non déterminé';
  const nextWorkHours=nextWork?mobileOverviewHours(nextWork.ranges):'Selon les plannings publiés';
  const knownDays=days.filter(row=>row.kind==='work');
  const totalHours=knownDays.reduce((sum,row)=>sum+(Number(row.hours)||0),0);
  const covered=days.filter(row=>['work','rest','leave'].includes(row.kind)).length;
  const summaryHours=!ready?'…':snapshot.weeksError||!covered?'—':hours(totalHours);
  const summaryCaption=ready&&covered<7?(covered?'Total partiel · '+covered+'/7 jours':'Horaires indisponibles'):'Heures planifiées';
  const dataCaption=linked?'Selon les plannings accessibles':'Compte non associé au planning';
  const homeFreshAt=Math.max(Number(state.planningLoadedAt)||0,Number(state.personal.loadedAt)||0);
  const homeFreshness=homeFreshAt?'Vérifié à '+new Date(homeFreshAt).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}):'Planning non vérifié';
  const homeNetwork=state.networkOnline?'En ligne':'Hors ligne · données déjà chargées seulement';
  return '<div class="n2h-home n2h-dashboard" aria-label="Mon accueil personnel">'+
    '<header class="n2h-greeting"><div><span class="n2h-overline">MON ESPACE · NETTO LE THOR</span><h1>Bonjour'+(name?' '+escapeHtml(name):'')+'</h1><p>'+escapeHtml(dayWord)+'</p></div>'+homePwaInstall()+'</header>'+
    '<section class="n2h-today" aria-label="Mes horaires aujourd’hui">'+
      '<div class="n2h-today-top"><span>MES HORAIRES AUJOURD’HUI</span><span class="n2h-today-tag">'+(todayWork?'AU PLANNING':ready?'INFORMATION':'CHARGEMENT')+'</span></div>'+
      '<strong class="n2h-today-hours">'+escapeHtml(todayHours)+'</strong>'+
      '<div class="n2h-clock">'+activityMarkup(todayRow)+'</div>'+
      '<div class="n2h-today-bottom"><span>'+escapeHtml(todayDuration?todayDuration+' prévues':dataCaption)+'</span><button type="button" class="n2h-today-open" data-home-planning-date="'+escapeHtml(today)+'">Voir la journée <span aria-hidden="true">›</span></button></div>'+
    '</section>'+
    '<div class="n2h-kpis">'+
      '<section class="n2h-kpi"><span class="n2h-kpi-label">7 PROCHAINS JOURS</span><strong>'+escapeHtml(summaryHours)+'</strong><small>'+escapeHtml(summaryCaption)+'</small></section>'+
      '<section class="n2h-kpi"><span class="n2h-kpi-label">PROCHAIN JOUR PLANIFIÉ</span><strong>'+escapeHtml(ready?nextWorkDate:'…')+'</strong><small>'+escapeHtml(ready?nextWorkHours:'Chargement…')+'</small></section>'+
    '</div>'+
    '<section class="n2h-card n2h-schedule" aria-label="Mes horaires">'+
      '<div class="n2h-heading"><div>'+navIcon('planning')+'<h2>Mes 7 prochains jours</h2></div><button type="button" class="n2h-week-link" data-home-planning-week>Planning ›</button></div>'+
      '<div class="n2h-days">'+schedule+'</div>'+
    '</section>'+
    '<div class="n2h-bottom-grid">'+
      '<section class="n2h-card n2h-leave" aria-label="Prochains congés">'+
        '<div class="n2h-meta"><div class="n2h-meta-label">'+navIcon('planning')+'<h2>Prochains congés</h2></div></div>'+
        '<strong class="n2h-meta-value">'+escapeHtml(leaveLabel)+'</strong><small>'+escapeHtml(leave?leaveRange:ready?'Selon les demandes accessibles':'Vérification en cours')+'</small>'+
        '<span class="n2h-leave-state '+leaveTone+'">'+escapeHtml(leaveStatus)+'</span>'+
      '</section>'+
      '<section class="n2h-card n2h-rest" aria-label="Prochain jour de repos">'+
        '<div class="n2h-meta"><div class="n2h-meta-label">'+navIcon('history')+'<h2>Prochain repos</h2></div></div>'+
        '<strong class="n2h-meta-value">'+escapeHtml(restLabel)+'</strong><small>'+escapeHtml(restDetail)+'</small>'+
      '</section>'+
    '</div>'+
    '<section class="n2h-activity" aria-label="Informations de planning"><div class="n2h-activity-head">'+navIcon('history')+'<h2>Informations de planning</h2></div><p>'+escapeHtml(!ready?'Chargement des informations…':snapshot.weeksError?'Certaines données de planning sont temporairement indisponibles.':dataCaption+'. Consulte le planning pour les détails et les mises à jour.')+'</p><div class="n2h-app-state"><span data-online="'+state.networkOnline+'">'+escapeHtml(homeNetwork)+'</span><span>'+escapeHtml(homeFreshness)+'</span></div>'+(state.pwaUpdateReady?'<button type="button" class="n2h-update" data-action="pwa-update">Mettre à jour NETHOR</button>':'')+'</section>'+
    '</div>';
}


/* Etat du poste NethorSync: serveur seul, aucun secret de poste dans le navigateur. */
async function loadNethorSyncStatus(){
 if(!state.user||!isSyncOverviewRole(state.profile?.role,!smallScreen())||state.nethorSync.loading)return;
 const userId=state.user.id;
 state.nethorSync.loading=true;
 if(state.page==='home')render();
 const [current,history,auto,diags,historical]=await Promise.allSettled([readSyncStatus(client),readSyncHistory(client),readSyncAutoPublications(client,{limit:20}),readSyncDiagnostics(client,{limit:8}),readSyncHistoricalSummary(client)]);
 if(state.user?.id!==userId)return;
 state.nethorSync={
  loaded:current.status==='fulfilled',loading:false,
  status:current.status==='fulfilled'?current.value:null,
  error:current.status==='fulfilled'?'':'État temporairement indisponible',
  checkedAt:Date.now(),
  historyLoaded:history.status==='fulfilled',
  history:history.status==='fulfilled'?history.value:[],
  historyError:history.status==='fulfilled'?'':'Historique temporairement indisponible',
  autoLoaded:auto.status==='fulfilled',
  autoPublications:auto.status==='fulfilled'?auto.value:[],
  autoError:auto.status==='fulfilled'?'':'Suivi temporairement indisponible',
  historicalImport:historical.status==='fulfilled'?historical.value:null,
  diagnostics:diags.status==='fulfilled'?diags.value:[]
 };
 if(state.page==='home')render();
}

async function loadImportSyncStatus(force=false){
  if(!state.user||state.page!=='import'||smallScreen()||state.importSync.loading)return;
  if(!force&&state.importSync.checkedAt&&Date.now()-state.importSync.checkedAt<60000)return;
  const userId=state.user.id;
  state.importSync={...state.importSync,loading:true,error:''};
  render();
  let status=null,error='';
  try{status=await readSyncStatus(client);}
  catch(_){error='État NethorSync non vérifiable';}
  if(state.user?.id!==userId)return;
  state.importSync={loaded:!error,loading:false,status,error,checkedAt:Date.now()};
  if(state.page==='import'&&!smallScreen())render();
}

function pageHome(metrics){
  if(isMobileHome())return mobileOverviewPage();
  const names=[state.profile.planning_name,state.profile.display_name,...(state.profile.planning_aliases||[])].map(normalizeName);
  const mine=metrics.people.find(p=>names.includes(normalizeName(p.name)));
  let personal='';
  if(mine)personal='<div class="live-message ok">Mon planning cette semaine : <strong>'+hours(mine.total)+'</strong> · '+escapeHtml(mine.name)+'</div>';
  if(isSyncOverviewRole(state.profile?.role,!smallScreen())){
    // Vue d'ensemble de gestion : mêmes blocs pour Admin et Point de vente sur Desktop/PWA Desktop.
    // L'import reste accessible depuis son onglet aux seuls rôles autorisés.
    return renderPageHeader('NETTO LE THOR','Vue d’ensemble',
      'Équipe, couverture horaire et points à surveiller.',
      button('Ouvrir le planning','go-planning',true))+
      renderOverviewDashboard({people:metrics.people,week:state.week,today:dateInParis(),
        sync:state.nethorSync,open:dashboardOpen,syncPeriod:syncChartPeriod,hasPlanning:!!state.weekData,
        expanded:dashboardShowAll,issues:metrics.issues,
        personDetail:dashboardPersonDetail,personSource:state.weekData?.sourceFile||'',
        personRevision:state.weekData?.revision||null,
        personIssues:dashboardIssuesFor(metrics.issues,
          dashboardOpen?.type==='person'?buildDashboardPeople(metrics.people)[Number(dashboardOpen.index)]:null)});
  }
  return renderPageHeader('NETTO LE THOR','Bonjour '+(state.profile.display_name||'')+',','Retrouve les horaires de l’équipe et les contrôles de la semaine.',state.access==='manage'?button('Importer un planning','go-import',true):button('Voir le planning','go-planning',true))+personal+homePwaInstall()+summary(metrics)+'<div class="layout"><div class="stack">'+planningCard(metrics)+coverageCard(metrics)+'</div><div class="stack">'+alertsCard(metrics,true)+'</div></div>';
}
async function loadAnnualWeeks(force=false){
 if(!state.user||!annualAllowed()||state.page!=='planning'||state.view!=='year')return;
 const year=state.mobilePlanning.year;
 if(!force&&state.mobilePlanning.annual.loaded&&state.mobilePlanning.annual.year===year)return;
 if(!force&&state.mobilePlanning.annual.loading&&state.mobilePlanning.annual.year===year)return;
 const request=++annualRequestId,userId=state.user.id;
 state.mobilePlanning.annual={year,weeks:[],loading:true,loaded:false,error:''};
 render();
 try{
  const weeks=await getPublishedWeeksForYear(client,year);
  if(request!==annualRequestId||state.user?.id!==userId||state.mobilePlanning.year!==year)return;
  state.mobilePlanning.annual={year,weeks,loading:false,loaded:true,error:''};
 }catch(_){
  if(request!==annualRequestId||state.user?.id!==userId||state.mobilePlanning.year!==year)return;
  state.mobilePlanning.annual={year,weeks:[],loading:false,loaded:true,error:'Impossible de consulter les semaines publiées.'};
 }finally{
  if(request===annualRequestId&&state.user?.id===userId&&state.page==='planning'&&state.view==='year'&&annualAllowed())render();
 }
}
function collaboratorPanel(){
 if(!adminPlanningDesktop()||!collaboratorHistory.open)return '';
 const c=collaboratorHistory;
 const content=c.loading?'<p>Recherche des premières apparitions…</p>':c.error?'<p role="alert">'+escapeHtml(c.error)+'</p><button class="btn" data-action="collaborators-retry">Réessayer</button>':!c.items.length?'<p>Aucun collaborateur trouvé dans les plannings publiés.</p>':
 '<div class="n2collab-list">'+c.items.map(item=>'<div class="n2collab-row"><strong>'+escapeHtml(item.name)+'</strong><span>Première semaine publiée : '+escapeHtml(shortDate(item.date))+' '+escapeHtml(item.date.slice(0,4))+'</span></div>').join('')+'</div>';
 return '<section class="card n2collab-panel" aria-label="Historique des collaborateurs"><div class="card-head"><div><h2 class="card-title">Collaborateurs</h2><p class="sub">Première apparition dans les plannings publiés disponibles, pas nécessairement date d’embauche.</p></div><button type="button" class="btn" data-action="collaborators-toggle">Fermer ✕</button></div>'+content+'</section>';
}
function subscribePlanningCalendar(){
  if(!smallScreen()||state.page!=='planning'||!state.calendarSubscription.enabled)return;
  const appleTouch=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const target=appleTouch?state.calendarSubscription.webcalUrl:state.calendarSubscription.httpsUrl;
  if(!target){
    window.alert('Le lien Calendrier NETHOR est temporairement indisponible.');
    return;
  }
  try{window.location.assign(target);}
  catch(err){
    console.error('Ouverture calendrier impossible',err);
    window.alert('Impossible d’ouvrir Calendrier pour le moment.');
  }
}
function pagePlanning(metrics){
  const planningModel=planningEditor.editing?visibleModel(planningEditor.draft):visibleModel();
  if(annualAllowed()&&state.view==='year'){
    return renderPlanningYear({...state.mobilePlanning.annual,year:state.mobilePlanning.year,
      today:dateInParis(),selectedDay:state.day});
  }
  if(smallScreen())return renderMobilePlanning({
    minDate:mondayOf(MIN_PLANNING_DATE)===MIN_PLANNING_DATE?MIN_PLANNING_DATE:plusDays(mondayOf(MIN_PLANNING_DATE),7),
    weekStart:state.week,selectedDay:state.day,view:state.view,
    model:visibleModel(),profiles:state.profiles,
    currentProfile:state.profile,allowYear:annualAllowed(),filter:state.mobilePlanning.dayFilter,
    // Cohorte bêta gérée côté serveur : seul Enzo est actuellement activé.
    calendarSubscriptionEnabled:state.calendarSubscription.enabled,
    awayExpanded:state.mobilePlanning.awayExpanded,loading:state.loading,error:state.error,
    updatedAt:state.planningLoadedAt,isOnline:state.networkOnline,updateReady:state.pwaUpdateReady
  });
  const roster=staffPlanningRole()?buildDashboardPeople(metrics.people):[];
  const person=dashboardOpen?.type==='person'?roster[Number(dashboardOpen.index)]:null;
  const sheet=person?renderCollaboratorSheet({
    item:person,week:state.week,today:dateInParis(),open:dashboardOpen,
    hasPlanning:!!state.weekData,personDetail:dashboardPersonDetail,
    personSource:state.weekData?.sourceFile||'',personRevision:state.weekData?.revision||null,
    personIssues:dashboardIssuesFor(metrics.issues,person)
  }):'';
  return renderPageHeader('PLANNING','Planning du personnel','Horaires et planning de l’équipe.',button('Historique personnel','personal-history-toggle')+(staffPlanningRole()?'':state.access==='manage'?button('Importer Excel','go-import',true):''))+collaboratorPanel()+
    renderDesktopPlanningAgenda({model:planningModel,people:metrics.people,week:state.week,day:state.day,view:state.view,
      sourceFile:state.weekData?.sourceFile||'',renderPerson:personWithAccountLink,formatHours:hours,
      canYear:desktopAnnualAllowed(),loading:state.loading,query:desktopAgendaQuery,
      readOnly:['responsable','employe'].includes(state.profile?.role),
      editor:planningEditorDesktopAllowed()?{available:true,editing:planningEditor.editing,locked:state.weekData?.locked===true,
        canLock:state.profile?.role==='admin',dirty:planningEditor.dirty,busy:planningEditor.busy,
        message:planningEditor.message,messageKind:planningEditor.messageKind}:null})+
    (planningEditorDesktopAllowed()?renderPlanningEditorDialog({model:planningEditor.draft,active:planningEditor.active}):'')+
    (staffPlanningRole()?(staffDetail.showMonth?renderStaffDetail(metrics):sheet):'');
}

async function loadMobileSyncStatus(force=false){
 if(!state.user||!smallScreen()||state.page!=='anomalies'||state.mobileSync.loading)return;
 if(!force&&state.mobileSync.loaded&&Date.now()-state.mobileSync.checkedAt<120000)return;
 const userId=state.user.id;
 state.mobileSync.loading=true;
 render();
 try{
  const result=await readMobileSyncSummary(client);
  if(state.user?.id!==userId)return;
  state.mobileSync={...result,loading:false};
 }catch(_){
  if(state.user?.id!==userId)return;
  state.mobileSync={loaded:true,loading:false,planning:null,planningError:true,sync:null,syncError:true,checkedAt:Date.now()};
 }finally{
  if(state.user?.id===userId){state.mobileSync.loading=false;if(state.page==='anomalies'&&smallScreen())render();}
 }
}

function pageAnomalies(metrics){
  if(smallScreen())return renderMobileSyncSummary(state.mobileSync);
  return renderPageHeader('ANALYSE','Points à vérifier','Contrôles indicatifs : créneaux, pauses, journées longues et heures contractuelles.')+summary(metrics)+alertsCard(metrics,false)+'<p class="live-muted" style="margin-top:17px">Une anomalie de planning n’équivaut pas nécessairement à une infraction. Les règles métier doivent être vérifiées.</p>';
}
async function loadAdminAccounts(){
 if(state.profile?.role!=='admin'||accountAdmin.loading)return;
 accountAdmin.loading=true;accountAdmin.error='';
 if(state.page==='settings'&&state.settingsPanel==='accounts')render();
 try{
  const result=await invokeAccountFunction('admin-manage-user',{action:'list'});
  if(!Array.isArray(result.users))throw Error('Liste des comptes indisponible.');
  accountAdmin.users=result.users.map(user=>({...user,planning_aliases:state.profiles.find(p=>p.id===user.id)?.planning_aliases||[]}));
 }catch(e){accountAdmin.error=String(e.message||e);}
 finally{accountAdmin.loading=false;if(state.page==='settings'&&state.settingsPanel==='accounts')render();}
}
function openAccountsFor(planningName){
 if(state.profile?.role!=='admin')return;
 accountAdmin.planningName=planningName||'';
 accountAdmin.mode='create';accountAdmin.selected='';
 state.page='settings';state.settingsPanel='accounts';
 state.settingsFeedback='';render();
 void loadAdminAccounts();
}
async function saveAdminAliases(form){
 if(state.profile?.role!=='admin'||!accountAdmin.selected)return;
 const raw=String(new FormData(form).get('aliases')||'');
 const names=raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 accountAdmin.error='';accountAdmin.notice='';
 try{
  const {data,error}=await client.rpc('nethor2_admin_set_planning_aliases',{p_user_id:accountAdmin.selected,p_names:names});
  if(error||data?.success!==true)throw Error(error?.message||'Enregistrement des alias non confirmé.');
  await loadProfiles();
  accountAdmin.users=accountAdmin.users.map(u=>u.id===accountAdmin.selected?{...u,planning_aliases:data.planning_aliases}:u);
  accountAdmin.notice='Alias du planning enregistrés.';
 }catch(e){accountAdmin.error=String(e.message||e);}
 render();
}
async function submitAdminAccount(form){
 if(state.profile?.role!=='admin')return;
 const fields=new FormData(form);
 const mode=String(fields.get('mode')||'create');
 const selected=accountAdmin.selected;
 if(mode==='edit'&&!selected){accountAdmin.error='Sélectionne le compte à modifier.';render();return;}
 const username=String(fields.get('username')||'').trim().toLowerCase();
 const body={action:mode==='edit'?'update':'create',display_name:String(fields.get('display_name')||'').trim(),
  username,role:String(fields.get('role')||'employe'),planning_name:String(fields.get('planning_name')||'').trim(),
  password:String(fields.get('password')||'')};
 if(mode==='edit'){
  const current=accountAdmin.users.find(u=>u.id===selected);
  if(!current){accountAdmin.error='Compte sélectionné introuvable.';render();return;}
  Object.assign(body,{user_id:selected,status_text:current.status_text||'',profile_color:current.profile_color||'#ff5a2a',
   avatar_frame:current.avatar_frame||'',contract_hours:current.contract_hours??null});
 }
 accountAdmin.error='';accountAdmin.notice='';
 try{
  const result=await invokeAccountFunction('admin-manage-user',body);
  if(result.success!==true)throw Error('Enregistrement non confirmé.');
  accountAdmin.notice=mode==='edit'?'Compte modifié.':'Compte créé.';
  if(mode==='create'){accountAdmin.mode='list';accountAdmin.planningName='';}
  await Promise.all([loadProfiles(),loadAdminAccounts()]);
 }catch(e){accountAdmin.error=String(e.message||e);}
 render();
}
function pageTeam(metrics){
  if(!canViewTeam(state.profile))return '';
  const filter=normalizeName(state.search);
  const visible=metrics.people.filter(p=>normalizeName(p.name).includes(filter));
  const accounts=state.profiles.filter(p=>p.account_enabled===true);
  const rows=visible.map(p=>{
    const details='<div>'+person(p.name)+'<p class="live-small">'+hours(p.total)+' · '+(p.contract===null?'Contrat non renseigné':'Contrat : '+hours(p.contract))+'</p></div>';
    let right='<span class="chip '+(p.profile?'':'warn')+'">'+(p.profile?'Profil associé':'Association à contrôler')+'</span>';
    if(state.profile.role==='admin'){
      right=p.profile?'<span class="chip">Profil associé</span>':accountLinkControl(p.name);
    }
    return '<div class="live-person">'+details+right+'</div>';
  }).join('');
  return renderPageHeader('ÉQUIPE','Collaborateurs planifiés','Identités lues depuis le planning publié et associées aux profils autorisés.')+
    '<div class="filter-row"><input id="searchTeam" value="'+escapeHtml(state.search)+'" placeholder="Rechercher un collaborateur" aria-label="Rechercher"></div>'+
    '<section class="card"><div class="card-head"><div><h2 class="card-title">Personnes présentes dans la semaine</h2><p class="sub">'+metrics.people.length+' personne(s) dans le planning</p></div></div>'+
    '<div class="live-person-list">'+(rows||'<div class="live-empty">Aucun résultat.</div>')+'</div></section>'+
    '<p class="live-muted" style="margin-top:14px">Les profils désactivés visibles par l’administrateur sont masqués de cette interface. La création et la désactivation des comptes restent administrées par les outils existants.</p>';
}

async function invokeAccountFunction(name,body){
 const {data,error}=await client.functions.invoke(name,{body});
 if(error)throw Error('Service indisponible. Réessaie plus tard.');
 if(data?.error)throw Error(String(data.error).slice(0,210));
 return data||{};
}
function accountNotice(message,kind='info'){
 state.accountSecurity.message=message;
 state.accountSecurity.kind=kind;
 if(state.page==='settings')render();
}
async function loadAccountRecoveryStatus(){
 if(!state.user||state.accountSecurity.loading)return;
 const userId=state.user.id;
 state.accountSecurity.loading=true;
 state.accountSecurity.error=false;
 if(state.page==='settings')render();
 try{
  const response=await invokeAccountFunction('profile-email',{action:'status'});
  if(state.user?.id!==userId)return;
  if(response.success!==true||typeof response.configured!=='boolean')throw Error('Réponse de vérification invalide.');
  state.accountSecurity.configured=response.configured;
  state.accountSecurity.loaded=true;
 }catch(_){
  if(state.user?.id!==userId)return;
  state.accountSecurity.error=true;state.accountSecurity.loaded=false;
  state.accountSecurity.message='Vérification de l’adresse indisponible.';
  state.accountSecurity.kind='error';
 }finally{
  if(state.user?.id===userId){state.accountSecurity.loading=false;if(state.page==='settings')render();}
 }
}

function shouldCheckRecoveryOnLogin(){
 return smallScreen()&&(state.profile?.role==='employe'||state.profile?.role==='responsable')&&!recoveryPrompt.dismissed;
}
function closeFirstLoginRecovery(remember=false){
 document.getElementById('firstLoginRecoveryPrompt')?.remove();
 recoveryPrompt.step='closed';
 recoveryPrompt.error='';
 if(remember){
  recoveryPrompt.dismissed=true;
  if(state.user?.id)try{sessionStorage.setItem(recoveryDismissKey(state.user.id),'1');}catch(_){/* sessionStorage optionnel */}
 }
}
function presentFirstLoginRecovery(step='offer'){
 if(!smallScreen()||!state.user||!['employe','responsable'].includes(state.profile?.role))return;
 if(step==='offer'&&!shouldOfferRecoveryPrompt({
  role:state.profile?.role,mobile:smallScreen(),loaded:state.accountSecurity.loaded,
  configured:state.accountSecurity.configured,error:state.accountSecurity.error,dismissed:recoveryPrompt.dismissed
 }))return;
 recoveryPrompt.step=step;
 const current=document.getElementById('firstLoginRecoveryPrompt');
 if(current)current.remove();
 document.body.insertAdjacentHTML('beforeend',renderRecoveryPrompt({
  step,busy:recoveryPrompt.saving,error:recoveryPrompt.error,mailStatus:recoveryPrompt.mailStatus
 }));
 const dialog=document.getElementById('firstLoginRecoveryPrompt');
 (step='form'?dialog?.querySelector('#firstLoginRecoveryEmail'):dialog?.querySelector('button'))?.focus({preventScroll:true});
}
async function maybeOfferRecoveryAfterLogin(){
 if(!shouldCheckRecoveryOnLogin())return;
 const userId=state.user.id;
 if(!state.accountSecurity.loaded&&!state.accountSecurity.loading)await loadAccountRecoveryStatus();
 if(state.user?.id!==userId||!shouldCheckRecoveryOnLogin())return;
 presentFirstLoginRecovery('offer');
}
function setFirstLoginRecoveryError(message){
 const form=document.getElementById('firstLoginRecoveryForm');
 if(!form)return;
 let error=form.querySelector('.n2rp-error');
 if(!error){error=document.createElement('p');error.className='n2rp-error';error.setAttribute('role','alert');form.querySelector('#firstLoginRecoveryEmail')?.insertAdjacentElement('afterend',error);}
 error.textContent=message;
}
async function saveFirstLoginRecovery(form){
 if(recoveryPrompt.step!=='form'||recoveryPrompt.saving||!state.user)return;
 const field=form.querySelector('#firstLoginRecoveryEmail');
 let email;
 try{email=validateRecoveryEmail(field?.value);}
 catch(err){setFirstLoginRecoveryError(err.message);field?.focus();return;}
 const id=state.user.id;
 recoveryPrompt.saving=true;
 const submit=form.querySelector('[type="submit"]');
 if(submit){submit.disabled=true;submit.textContent='Enregistrement…';}
 if(field)field.disabled=true;
 try{
  const result=await invokeAccountFunction('profile-email',{action:'save',old_email:'',new_email:email});
  if(state.user?.id!==id||recoveryPrompt.step!=='form')return;
  if(result.configured!==true)throw Error("L’enregistrement de l’adresse n’a pas été confirmé.");
  state.accountSecurity.configured=true;
  state.accountSecurity.loaded=true;
  state.accountSecurity.error=false;
  recoveryPrompt.mailStatus=result.mail_status||'';
  recoveryPrompt.error='';
  recoveryPrompt.saving=false;
  presentFirstLoginRecovery('success');
 }catch(err){
  if(state.user?.id===id&&recoveryPrompt.step==='form')setFirstLoginRecoveryError(String(err.message||'Enregistrement indisponible. Réessaie plus tard.'));
 }finally{
  recoveryPrompt.saving=false;
  if(state.user?.id===id&&recoveryPrompt.step==='form'){
   if(submit){submit.disabled=false;submit.textContent='Associer cette adresse';}
   if(field)field.disabled=false;
  }
 }
}

async function saveRecoveryEmail(form){
 if(state.accountSecurity.busy||!state.user)return;
 let newEmail;
 try{newEmail=validateRecoveryEmail(form.querySelector('#newRecoveryEmail')?.value);}
 catch(err){accountNotice(err.message,'error');return;}
 const oldEmail=String(form.querySelector('#oldRecoveryEmail')?.value||'').trim().toLowerCase();
 const userId=state.user.id;
 state.accountSecurity.busy=true;
 const submit=form.querySelector('button[type="submit"]');
 if(submit){submit.disabled=true;submit.textContent='Enregistrement…';}
 try{
  const result=await invokeAccountFunction('profile-email',{action:'save',old_email:oldEmail,new_email:newEmail});
  if(state.user?.id!==userId)return;
  state.accountSecurity.configured=result.configured===true;
  state.accountSecurity.loaded=true;state.accountSecurity.error=false;
  accountNotice('Adresse de récupération enregistrée.'+
   (result.mail_status==='sent'?' Un message d’information a été envoyé.':' L’envoi du message d’information n’est pas confirmé.'),'success');
 }catch(err){if(state.user?.id===userId)accountNotice(err.message,'error');}
 finally{if(submit)submit.disabled=false;if(state.user?.id===userId){state.accountSecurity.busy=false;if(state.page==='settings')render();}}
}
async function changeMyPassword(form){
 if(state.accountSecurity.busy||!state.user)return;
 let changes;
 try{changes=validateNewPassword(form.querySelector('#oldPassword')?.value,form.querySelector('#newPassword')?.value,form.querySelector('#confirmPassword')?.value);}
 catch(err){accountNotice(err.message,'error');return;}
 const userId=state.user.id;
 const submit=form.querySelector('button[type="submit"]');
 state.accountSecurity.busy=true;
 if(submit){submit.disabled=true;submit.textContent='Modification…';}
 try{
  // Le SDK traduit currentPassword en current_password côté Supabase Auth.
  const {error}=await client.auth.updateUser(changes);
  if(error)throw error;
  if(state.user?.id===userId)accountNotice('Ton mot de passe a été modifié. Utilise-le à ta prochaine connexion.','success');
 }catch(error){
  if(state.user?.id===userId)accountNotice(error?.code==='reauthentication_needed'?
   'Supabase demande une vérification complémentaire. Utilise le lien de récupération par e-mail.':
   'Impossible de changer le mot de passe. Vérifie le mot de passe actuel et réessaie.','error');
 }finally{
  for(const name of ['oldPassword','newPassword','confirmPassword']){const input=form.querySelector('#'+name);if(input)input.value='';}
  if(submit)submit.disabled=false;
  if(state.user?.id===userId){state.accountSecurity.busy=false;if(state.page==='settings')render();}
 }
}
async function requestRecoveryEmail(identifier,fromLogin=false){
 const text=String(identifier||'').trim();
 if(!text){if(fromLogin)showMessage('Saisis ton identifiant avant de demander un lien.');return;}
 if(!fromLogin&&Date.now()-state.accountSecurity.lastRequestAt<120000){
  accountNotice('Une demande vient d’être faite. Vérifie d’abord tes e-mails.');return;
 }
 try{
  // Lien Auth généré côté serveur et envoyé par Resend, jamais par le navigateur.
  await invokeAccountFunction('password-recovery-email',{action:'request',identifier:text});
  if(fromLogin){ROOT.querySelector('#loginEmail')?.blur();showMessage(RESET_REQUEST_MESSAGE,'info');}
  else{state.accountSecurity.lastRequestAt=Date.now();accountNotice(RESET_REQUEST_MESSAGE,'success');}
 }catch(_){
  if(fromLogin)showMessage('Service momentanément indisponible. Réessaie plus tard.');
  else accountNotice('Impossible de transmettre la demande pour le moment.','error');
 }
}

function pageSettings(){
 const syncMarkup=syncController?.settingsMarkup()||'';
 const adminAccountsMarkup=state.profile?.role==='admin'?renderAccountAdmin(accountAdmin):'';
 return renderPageHeader('MON ESPACE','Paramètres','Informations personnelles, sécurité et préférences de ton compte.')+
  renderSettingsPage({
   view:state.settingsPanel,account:state.accountSecurity,
   displayName:state.profile?.display_name||'—',
   identifier:state.user?.email?.replace(/@stock-fl[.]local$/i,'')||'Non disponible',
   planningNames:[...new Set([state.profile.planning_name,...(state.profile.planning_aliases||[])].filter(Boolean))],
   preferences:state.preferences,mobile:smallScreen(),notifications:state.planningNotifications,
   role:listRole(state.profile?.role),access:({view:'Consultation',operate:'Opérations',manage:'Gestion'})[state.access],
   lastSignIn:settingsDate(state.user?.last_sign_in_at),
   preferredView:state.planningPreference,allowYear:annualAllowed(),
   isPwa:isInstalledPwa(),isOnline:state.networkOnline,
   workerActive:Boolean(navigator.serviceWorker?.controller),
   appVersion:APP_VERSION,lastPlanningCheck:settingsDate(state.planningLoadedAt),updateReady:state.pwaUpdateReady,
   lastCheck:settingsDate(state.lastCheck),
   syncMarkup,adminAccountsMarkup,feedback:state.settingsFeedback
  });
}
function pageImport(){
  if(state.access!=='manage')return '<div class="live-error">Tu n’as pas les droits de gérer le planning.</div>';
  let body='<section class="card"><div class="card-head"><div><h2 class="card-title">Fichier Excel</h2><p class="sub">Glisser-déposer ou sélection · .xls / .xlsx / .xlsm · maximum 10 Mo</p></div></div><label class="live-import-drop" id="importDrop"><strong>⇧ Importer un fichier planning</strong><span>Le fichier est analysé localement avant validation</span><input type="file" id="excelFile" accept=".xls,.xlsx,.xlsm"></label></section>';
  if(!smallScreen())body+=renderImportSyncGuide(state.importSync);
  if(state.busy)body+='<div class="live-message">Traitement en cours…</div>';
  if(state.importError)body+='<div class="live-error">'+escapeHtml(state.importError)+'</div>';
  if(state.importAnalysis){
    const a=state.importAnalysis;
    const old=state.importExisting?.model;
    const oldName=old?(old.sourceFile||'Version précédente'):'Aucune version publiée';
    body+='<section class="card"><div class="card-head"><div><h2 class="card-title">Aperçu avant publication</h2><p class="sub">Semaine du '+longDate(state.importModel.weekStart)+' · '+a.people.length+' collaborateurs</p></div></div><div class="live-file-meta"><strong>'+escapeHtml(state.importFile.name)+'</strong><span>Version actuelle : '+escapeHtml(oldName)+'</span><span>'+a.issues.length+' point(s) à vérifier avant validation</span></div><div class="table-scroll"><table class="live-import-table"><thead><tr><th>Collaborateur</th><th>Heures importées</th><th>Ancienne version</th></tr></thead><tbody>'+a.people.map(p=>{const oldEmployee=old?.employees?.find(e=>normalizeName(e.name)===normalizeName(p.name));let oldTotal='—';if(oldEmployee){const idx=old.employees.indexOf(oldEmployee);const min=Number(old.slotMinutes)||15;let n=0;for(const d of Object.values(old.days||{})){const row=d.cells?.[idx]||[];n+=row.filter(c=>c==='g'||c==='b').length*min/60;}oldTotal=hours(n);}return '<tr><td>'+escapeHtml(p.name)+'</td><td>'+hours(p.total)+'</td><td>'+oldTotal+'</td></tr>';}).join('')+'</tbody></table></div><div class="live-publish"><strong>Confirmation de publication</strong>La publication remplacera la semaine active après vérification de sa révision. Le fichier Excel d’origine sera archivé dans un espace privé.<label class="live-ack"><input id="publishAck" type="checkbox">Je confirme avoir vérifié les horaires, la période et les anomalies avant de publier.</label><div style="margin-top:14px">'+button('Publier ce planning','publish',true)+' '+button('Annuler','clear-import')+'</div></div></section>';
  }
  return renderPageHeader('IMPORT EXCEL','Importer un planning','Analyse, comparaison et validation avant publication en base.')+'<div class="live-banner">Seuls les comptes disposant du droit <strong>Gestion du planning</strong> peuvent publier. Les imports sont versionnés : un autre changement de semaine provoque un conflit plutôt qu’un écrasement silencieux.</div>'+body;
}
function pageHistory(){
  if(state.profile.role!=='admin')return '<div class="live-error">Historique réservé à l’administration.</div>';
  return renderPageHeader('TRAÇABILITÉ','Historique des imports','Imports manuels et transferts NethorSync · versions et remplacements.',button('Actualiser','history-refresh'))+
    '<section class="card n2hist-card"><div class="card-head"><div><h2 class="card-title">Historique des fichiers</h2>'+
    '<p class="sub">Les plannings récents remplacés peuvent être publiés automatiquement après une analyse complète. Une version refusée reste archivée sans modifier les horaires.</p></div></div>'+
    '<div class="n2hist-browser">'+renderHistoryBrowser(state.history,historyBrowser)+'</div></section>';
}
function pagePromo(){
  if(!canNavigate('promo',state.profile,smallScreen()))return '<div class="live-error">Accès réservé aux administrateurs sur ordinateur.</div>';
  return (smallScreen()?'':renderPageHeader('GESTION COMMERCIALE','Promotions','Les PDF importés sont automatiquement partagés avec les comptes NETHOR.'))+
   (promoLibrary?.html()||'')+(!smallScreen()&&state.profile.role==='admin'?'<details class="np-legacy"><summary>Suivi de la collecte sur Netto.fr</summary>'+renderNethorPromo(promoCatalogState)+'</details>':'');
}
async function loadPromoCatalogs(){
  if(smallScreen()||state.profile?.role!=='admin'||promoCatalogState.loading)return;
  promoCatalogState.loading=true;promoCatalogState.error='';
  if(state.page==='promo')render();
  try{
    const response=await fetch('./data/netto-catalogues.json?cb='+Date.now(),{cache:'no-store'});
    if(!response.ok)throw new Error('Résultats de collecte non disponibles (HTTP '+response.status+').');
    const data=await response.json();
    if(!data||!Array.isArray(data.catalogs)||!data.collected_at)throw new Error('Fichier de collecte invalide.');
    promoCatalogState.data=data;promoCatalogState.loaded=true;
  }catch(error){
    promoCatalogState.error=String(error?.message||error);
  }finally{
    promoCatalogState.loading=false;
    if(state.page==='promo'&&canNavigate('promo',state.profile,smallScreen()))render();
  }
}
function render(){
  const screen=ROOT.querySelector('#screen');
  if(!screen||!state.profile)return;
  if(state.page==='import'&&state.access!=='manage')state.page='planning';
  if(state.page==='history'&&state.profile.role!=='admin')state.page='planning';
  if(state.page==='space'&&!smallScreen())state.page='planning';
  if(!canNavigate(state.page,state.profile,smallScreen()))state.page='planning';
  ROOT.classList.toggle('staff-desktop-layout',isStaffDesktop());
  ROOT.classList.toggle('personal-home-active',state.page==='home'&&isMobileHome());
  ROOT.classList.toggle('mobile-planning-active',state.page==='planning'&&smallScreen());
  ROOT.classList.toggle('desktop-year-active',state.page==='planning'&&state.view==='year'&&desktopAnnualAllowed());
  ROOT.classList.toggle('mobile-sync-active',state.page==='anomalies'&&smallScreen());
  // Mobile / PWA : entête NETHOR hors défilement pour les autres écrans.
  // Accueil personnel, Planning personnel et NethorSync conservent leur structure dédiée.
  ROOT.classList.toggle('mobile-content-scroll',smallScreen()&&
    !(state.page==='home'&&isMobileHome())&&
    !(state.page==='planning'&&isMobileHome())&&state.page!=='anomalies');
  document.title='NETHOR · '+(smallScreen()?MOBILE_PAGE_TITLES[state.page]:TITLES[state.page]);
  ROOT.querySelector('#breadPage').textContent=TITLES[state.page];
  ROOT.querySelector('#mobileCurrentPage').textContent=MOBILE_PAGE_TITLES[state.page]||TITLES[state.page];
  const homeNav=ROOT.querySelector('#sidebar [data-nav="home"]');
  if(homeNav?.lastChild?.nodeType===3)homeNav.lastChild.textContent=smallScreen()?MOBILE_PAGE_TITLES.home:TITLES.home;
  const anomaliesNav=ROOT.querySelector('[data-nav="anomalies"]');
  if(anomaliesNav){
    const permitted=canNavigate('anomalies',state.profile,smallScreen());
    anomaliesNav.hidden=!permitted;
    anomaliesNav.style.display=permitted?'':'none';
    if(anomaliesNav.lastChild?.nodeType===3)anomaliesNav.lastChild.textContent=smallScreen()?'NethorSync':'Anomalies';
  }
  const promoNav=ROOT.querySelector('[data-nav="promo"]');
  if(promoNav){
    const permitted=canNavigate('promo',state.profile,smallScreen());
    promoNav.hidden=!permitted;
    promoNav.style.display=permitted?'':'none';
  }
  const spaceNav=ROOT.querySelector('[data-nav="space"]');
  if(spaceNav){spaceNav.hidden=!smallScreen();spaceNav.style.display=smallScreen()?'':'none';}
  const connectionStatus=ROOT.querySelector('#connectionStatus');
  if(connectionStatus){
    connectionStatus.dataset.online=String(state.networkOnline);
    connectionStatus.textContent=state.networkOnline?'● EN LIGNE':'● HORS LIGNE';
  }
  ROOT.querySelectorAll('[data-page]').forEach(el=>{
    el.classList.toggle('active',el.dataset.page===state.page);
    if(el.dataset.page===state.page)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');
  });
  const model=state.page==='planning'&&planningEditor.editing?visibleModel(planningEditor.draft):visibleModel(),metrics=analyze(model);
  const pages={space:()=>renderMySpace(mySpace,state.profile),home:()=>pageHome(metrics),planning:()=>pagePlanning(metrics),anomalies:()=>pageAnomalies(metrics),import:pageImport,team:()=>pageTeam(metrics),history:pageHistory,promo:pagePromo,settings:pageSettings};
  let top='';
  // Sur le planning desktop des gestionnaires, garder les menus immobiles pendant le changement de semaine.
  const loadingAtBottom=state.page==='planning'&&staffPlanningRole();
  const loadingMessage='<div class="live-message" role="status" aria-live="polite">Chargement du planning…</div>';
  if(state.loading&&!loadingAtBottom&&!((state.page==='home'||state.page==='planning')&&isMobileHome()))top+=loadingMessage;
  if(state.error&&!((state.page==='home'||state.page==='planning')&&isMobileHome()))top+='<div class="live-error">'+escapeHtml(state.error)+'</div>';
  if(state.notice&&!((state.page==='home'||state.page==='planning')&&isMobileHome()))top+='<div class="live-message ok">'+escapeHtml(state.notice)+'</div>';
  screen.innerHTML=top+pages[state.page]()+((loadingAtBottom&&state.loading)?loadingMessage:'');
  if(state.page==='promo')promoLibrary?.mount();
  syncController?.paint();
  paintPlanningNotifications();
  paintPersonalPlanningHistory();
}
function go(page,requestedView=null){
  if(!(page in TITLES)||!canNavigate(page,state.profile,smallScreen()))return;
  const previousPage=state.page;
  state.page=page;state.notice='';state.error='';
  if(page!==previousPage)dashboardShowAll=false;
  if(page!==previousPage||!['home','planning'].includes(page)){dashboardOpen=null;dashboardPersonDetail=null;dashboardPersonRequest++;}
  const dashboardToday=page==='home'&&isSyncOverviewRole(state.profile?.role,!smallScreen())?dateInParis():null;
  const dashboardWeekChanged=Boolean(dashboardToday)&&state.week!==mondayOf(dashboardToday);
  if(dashboardWeekChanged){
    state.week=mondayOf(dashboardToday);state.day=dashboardToday;state.weekData=null;
    dashboardOpen=null;dashboardPersonDetail=null;dashboardPersonRequest++;
  }
  if(page==='settings'&&previousPage!==page){state.settingsPanel='home';state.settingsFeedback='';}
  if(page==='planning'&&previousPage!==page){
   state.view=requestedView||(state.planningPreference==='year'&&!annualAllowed()?'week':state.planningPreference);
   if(state.view==='year'){
    state.mobilePlanning.year=Number((state.day||dateInParis()).slice(0,4));
    state.mobilePlanning.annual={year:null,weeks:[],loading:false,loaded:false,error:''};
   }
  }
  closeMobileMenu();
  if(page==='space'){
   if(!mySpace.error&&!mySpace.loading&&mySpace.today===dateInParis()&&Date.now()-mySpace.checked<60000)render();
   else void loadSpace();
  }
  else if(page==='history')void loadHistory();else render();
  if(page==='promo'){
   void promoLibrary?.load();
   if(!smallScreen()&&!promoCatalogState.loaded)void loadPromoCatalogs();
  }
  if(dashboardWeekChanged)void loadWeek();
  if(page==='anomalies'&&smallScreen())void loadMobileSyncStatus();
  if(page==='import'&&!smallScreen())void loadImportSyncStatus();
  if(page==='home'&&isSyncOverviewRole(state.profile?.role,!smallScreen())&&!state.nethorSync.loading)void loadNethorSyncStatus();
  if(page==='settings'&&!state.accountSecurity.loaded&&!state.accountSecurity.loading)void loadAccountRecoveryStatus();
  if(page==='planning'&&state.view==='year'&&annualAllowed())void loadAnnualWeeks(true);
  if(page==='home'&&isMobileHome()&&!state.personal.loading&&(!state.personal.loadedAt||Date.now()-state.personal.loadedAt>120000||state.personal.today!==dateInParis()))void loadPersonalHome();
  const mobileScroller=ROOT.querySelector('#screen');
  if(page!==previousPage){if(smallScreen()&&mobileScroller)mobileScroller.scrollTop=0;}
  if(!smallScreen()||page!==previousPage)window.scrollTo({top:0,behavior:'instant'});
}
async function loadHistory(){
  if(state.profile?.role!=='admin')return;
  state.loading=true;state.error='';render();
  try{
    const [manual,sync]=await Promise.allSettled([
      getImportHistory(client,{limit:500}),readSyncFileChanges(client,{limit:500})
    ]);
    if(manual.status==='rejected'&&sync.status==='rejected'){
      throw Error('Les deux historiques sont temporairement indisponibles.');
    }
    state.history=mergeImportHistory(
      manual.status==='fulfilled'?manual.value:[],
      sync.status==='fulfilled'?sync.value:[]
    );
    state.error=manual.status==='rejected'?'Imports manuels temporairement indisponibles.':
      sync.status==='rejected'?'Historique NethorSync temporairement indisponible.':'';
  }catch(err){state.error='Impossible de charger l’historique : '+String(err.message||err);}
  finally{state.loading=false;render();}
}
function resolveExcelColor({cell,workbook}){
  if(!cell)return null;
  const raw=String(cell.v??'').trim().toLowerCase();
  if(['g','b','r','y','o','w'].includes(raw))return raw;
  let fill=null;
  const s=cell.s;
  if(s&&typeof s==='object')fill=s.fill||s;
  else if(Number.isInteger(s)&&s>0){
    const style=workbook?.Styles?.CellXf?.[s];
    if(style)fill=workbook.Styles?.Fills?.[style.fillId];
    if(!fill)return undefined;
  }
  const rgb=String(fill?.fgColor?.rgb||fill?.bgColor?.rgb||fill?.fgColor?.value||'').replace(/^#|^FF(?=[0-9A-F]{6}$)/i,'').toUpperCase();
  if(rgb.length===6&&/^[A-F0-9]{6}$/.test(rgb)){
    const r=parseInt(rgb.slice(0,2),16),g=parseInt(rgb.slice(2,4),16),b=parseInt(rgb.slice(4,6),16);
    if(r>235&&g>235&&b>235)return 'w';
    if(g>r*1.17&&g>b*.9)return 'g';
    if(b>r*1.25&&b>g*1.12)return 'b';
    if(r>175&&g<125&&b<150)return 'r';
    if(r>205&&g>205&&b<160)return 'y';
    if(r>175&&g>130&&b<125)return 'o';
  }
  if(s!==undefined&&s!==null&&s!==0)return undefined;
  return cell.v==null||cell.v===''||cell.v===0?null:undefined;
}
let xlsxPromise;
async function getXlsx(){
  if(window.XLSX)return window.XLSX;
  if(xlsxPromise)return xlsxPromise;
  xlsxPromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
    script.onload=()=>window.XLSX?resolve(window.XLSX):reject(Error('Lecteur Excel indisponible.'));
    script.onerror=()=>reject(Error('Le module Excel ne peut pas être chargé.'));
    document.head.appendChild(script);
  });
  try{return await xlsxPromise;}catch(err){xlsxPromise=null;throw err;}
}
async function selectFile(file){
  if(!file)return;
  state.importFile=null;state.importModel=null;state.importExisting=null;state.importAnalysis=null;state.importError='';
  if(!/\.(xls|xlsx|xlsm)$/i.test(file.name)){state.importError='Extension non reconnue.';render();return;}
  if(file.size===0||file.size>10*1024*1024){state.importError='Le fichier doit contenir entre 1 octet et 10 Mo.';render();return;}
  state.busy=true;render();
  try{
    const XLSX=await getXlsx();
    const model=await readPlanningFile(file,XLSX,resolveExcelColor);
    if(model.employees.length>200)throw Error('Plus de 200 collaborateurs détectés.');
    const data=analyze(planningForDisplay(model));
    const existing=await getPlanningWeek(client,model.weekStart);
    state.importFile=file;state.importModel=model;state.importAnalysis=data;state.importExisting=existing;
  }catch(err){state.importError='Impossible de lire ce planning : '+String(err.message||err);}
  finally{state.busy=false;render();}
}
async function sha256File(file){
  if(!file||typeof file.arrayBuffer!=='function'||!crypto?.subtle)throw Error('Empreinte du fichier indisponible.');
  const bytes=await file.arrayBuffer();
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
function isStorageDuplicateError(error){
  const status=String(error?.statusCode??error?.status??'');
  const message=String(error?.message||'').toLowerCase();
  return status==='409'||message.includes('duplicate')||message.includes('already exists');
}
async function publish(){
  if(state.busy||state.access!=='manage'||!state.importModel||!state.importFile)return;
  const ack=ROOT.querySelector('#publishAck');
  if(!ack?.checked){state.importError='Veuillez confirmer la vérification du planning.';render();return;}
  const selectedFile=state.importFile,selectedModel=state.importModel;
  if(!smallScreen()){
    // Lire le poste au moment de publier, pas uniquement lors de l'ouverture de la page.
    let health='error';
    try{
      const status=await readSyncStatus(client);
      state.importSync={loaded:true,loading:false,status,error:'',checkedAt:Date.now()};
      health=importSyncHealth(state.importSync);
    }catch(_){
      state.importSync={loaded:false,loading:false,status:null,error:'État NethorSync non vérifiable',checkedAt:Date.now()};
    }
    if(!await confirmImportManually({health,weekLabel:longDate(selectedModel.weekStart),fileName:selectedFile.name}))return;
  }else if(!window.confirm('Publier le planning du '+longDate(selectedModel.weekStart)+' et remplacer sa version actuelle ?'))return;
  if(state.page!=='import'||state.busy||state.importFile!==selectedFile||state.importModel!==selectedModel)return;
  state.busy=true;state.importError='';render();
  let uploadedPath=null;
  let uploadedNew=false;
  let publicationAttempted=false;
  try{
    const gate=await checkSession();
    if(!gate||gate.access!=='manage')throw Error('Vos autorisations ont changé. Publication refusée.');
    const model=state.importModel;
    const latest=await getPlanningWeek(client,model.weekStart);
    if(latest?.locked)throw Error('Cette semaine est verrouillée par l’administrateur. Déverrouille-la dans Planning avant de l’importer.');
    if((latest?.revision||null)!==(state.importExisting?.revision||null))throw Error('Le planning a changé depuis la prévisualisation. Rechargez le fichier avant publication.');
    const safe=state.importFile.name.replace(/[^a-zA-Z0-9_.-]/g,'_').slice(0,96);
    const sourceSha256=await sha256File(state.importFile);
    const path='nethor2/'+model.weekStart+'/'+sourceSha256+'-'+safe;
    const mime=/\.xls$/i.test(state.importFile.name)?'application/vnd.ms-excel':/\.xlsm$/i.test(state.importFile.name)?'application/vnd.ms-excel.sheet.macroenabled.12':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const upload=await client.storage.from('planning-files').upload(path,state.importFile,{upsert:false,contentType:mime,cacheControl:'3600'});
    if(upload.error&&!isStorageDuplicateError(upload.error))throw Error('Archivage du fichier impossible : '+upload.error.message);
    uploadedNew=!upload.error;
    uploadedPath=path;
    const data={...model,sourceFile:state.importFile.name,sourcePath:path,sourceSha256,importedAt:new Date().toISOString()};
    publicationAttempted=true;
    const outcome=await publishPlanningWeek(client,{weekStart:model.weekStart,expectedRevision:latest?.revision||null,model:data});
    if(outcome.status==='conflict')throw Error('Une autre publication a eu lieu. Rien n’a été écrasé.');
    if(outcome.status==='locked')throw Error('Cette semaine est verrouillée par l’administrateur. Aucune importation n’a été appliquée.');
    if(outcome.status==='unchanged'){
      if(uploadedNew){
        try{await client.storage.from('planning-files').remove([path]);}catch(e){console.warn('Archive identique à nettoyer',e);}
      }
      uploadedPath=null;
      state.week=model.weekStart;state.day=model.weekStart;state.importFile=null;state.importModel=null;state.importAnalysis=null;state.importExisting=null;state.page='planning';
      state.notice='Planning déjà à jour : aucun remplacement ni nouvelle révision n’a été créé.';
      state.weekData=latest;
      return;
    }
    const verified=await verifyPublishedWeek(client,model.weekStart,outcome.revision,{attempts:4,delayMs:150});
    if(!verified)throw Error('La publication a été acceptée mais sa révision reste non confirmée. Vérifiez le planning avant toute nouvelle opération.');
    uploadedPath=null;
    state.week=model.weekStart;state.day=model.weekStart;state.importFile=null;state.importModel=null;state.importAnalysis=null;state.importExisting=null;state.page='planning';
    state.notice='Planning publié et vérifié. Le fichier original est archivé avec son empreinte SHA-256.';
    state.weekData=await getPlanningWeek(client,state.week);
  }catch(err){
    state.importError=String(err.message||err);
    if(uploadedNew&&uploadedPath&&!publicationAttempted){
      try{await client.storage.from('planning-files').remove([uploadedPath]);}catch(e){console.warn('Archive temporaire à vérifier',e);}
    }
    // Si une écriture a peut-être eu lieu, conserver l'original pour éviter une perte de traçabilité.
  }finally{state.busy=false;render();}
}
async function saveLink(name){
  if(state.profile.role!=='admin'||!state.user)throw Error('Accès administrateur obligatoire.');
  const select=[...ROOT.querySelectorAll('[data-link-select]')].find(el=>el.dataset.linkSelect===name);
  const id=select?.value;
  if(!id)throw Error('Sélectionne un compte.');
  const profile=state.profiles.find(p=>p.id===id&&p.account_enabled===true);
  if(!profile)throw Error('Compte désactivé ou introuvable.');
  const duplicate=state.profiles.some(p=>p.id!==id&&p.account_enabled===true&&[p.planning_name,...(p.planning_aliases||[])].some(v=>normalizeName(v)===normalizeName(name)));
  if(duplicate)throw Error('Ce nom est déjà associé à un autre compte actif.');
  if(!window.confirm('Associer '+name+' au compte '+(profile.display_name||'sélectionné')+' ?'))return;
  const gate=await checkSession();
  if(!gate||gate.gate.profile.role!=='admin')throw Error('Session administrateur non validée.');
  const aliases=[...(profile.planning_aliases||[]),name].filter((v,i,all)=>v&&all.findIndex(x=>normalizeName(x)===normalizeName(v))===i);
  const {data,error}=await client.rpc('nethor2_admin_set_planning_aliases',{p_user_id:id,p_names:aliases});
  if(error||data?.success!==true)throw Error(error?.message||'Association non confirmée.');
  await loadProfiles();
  state.notice='Association enregistrée pour '+name;state.error='';
  render();
}
async function downloadHistory(path){
  if(state.profile.role!=='admin')return;
  const record=state.history.find(x=>x.source==='manual'&&x.storage_path===path);
  if(!record)return;
  const {data,error}=await client.storage.from('planning-files').download(path);
  if(error){state.error='Téléchargement refusé : '+error.message;render();return;}
  const u=URL.createObjectURL(data);const a=document.createElement('a');a.href=u;a.download=record.file_name||'planning.xls';a.click();setTimeout(()=>URL.revokeObjectURL(u),1500);
}
// Lorsqu'une semaine est remplacée depuis le MSI, les écrans ouverts doivent
// recevoir la nouvelle révision sans rechargement manuel de l'application.
let weekRefreshBusy=false;
let lastWeekRefresh=0;
async function refreshPublishedWeekQuietly(){
 if(!state.user||weekRefreshBusy||state.loading||state.busy||document.visibilityState!=='visible')return;
 if(state.page!=='planning'&&state.page!=='home')return;
 if(Date.now()-lastWeekRefresh<45000)return;
 weekRefreshBusy=true;lastWeekRefresh=Date.now();
 const requestedWeek=state.week,requestedUser=state.user.id;
 try{
  const updated=await getPlanningWeek(client,requestedWeek);
  if(state.user?.id!==requestedUser||state.week!==requestedWeek)return;
  state.planningLoadedAt=Date.now();
  if((state.weekData?.revision||null)!==(updated?.revision||null)){
    state.weekData=updated;
    render();
    void loadPlanningNotifications();
    if(isMobileHome()&&!state.personal.loading)void loadPersonalHome();
  }
 }catch(err){console.warn('Actualisation silencieuse du planning indisponible',String(err?.message||err));}
 finally{weekRefreshBusy=false;}
}
setInterval(()=>{
 if(!state.user||document.visibilityState!=='visible')return;
 if(state.page==='promo')promoLibrary?.refreshDay();
 if(state.page==='space'&&mySpace.today!==dateInParis())refreshSpace();
 void refreshPublishedWeekQuietly();
 if(Date.now()-state.planningNotifications.checkedAt>45000)void loadPlanningNotifications();
 if(state.page==='home'&&isSyncOverviewRole(state.profile?.role,!smallScreen())&&
    !state.nethorSync.loading&&Date.now()-(state.nethorSync.checkedAt||0)>60000){
   void loadNethorSyncStatus();
 }
  if(state.page==='import'&&!smallScreen()&&!state.importSync.loading&&Date.now()-(state.importSync.checkedAt||0)>60000){
   void loadImportSyncStatus();
  }
},60000);

async function verifyResume(){
  if(state.page==='promo')promoLibrary?.refreshDay();
  if(!state.user||Date.now()-state.lastCheck<30000)return;
  state.lastCheck=Date.now();
  try{
    const gate=await checkSession();
    if(!gate){await signOut();return;}
    state.access=gate.access;
    const roleChanged=state.profile?.role!==gate.gate.profile?.role;
    state.profile={...state.profile,...gate.gate.profile};
    if(state.access!=='manage'&&state.page==='import')state.page='planning';
    if(!canNavigate(state.page,state.profile,smallScreen()))state.page='planning';
    if(roleChanged){
      promoLibrary?.dispose();promoLibrary=createPromoLibrary(client,state.profile.role==='admin',state.user.id);
      if(state.page==='promo')void promoLibrary.load();
      closeFirstLoginRecovery();
      renderShell();
    }
    render();
    void refreshPublishedWeekQuietly();
    if(state.page==='home'&&isMobileHome()&&!state.personal.loading&&(Date.now()-state.personal.loadedAt>120000||state.personal.today!==dateInParis()))void loadPersonalHome();
    if(state.page==='anomalies'&&smallScreen()&&(!state.mobileSync.loaded||Date.now()-state.mobileSync.checkedAt>120000))void loadMobileSyncStatus(true);
  }catch{await signOut();}
}
// Le dialogue est monté directement sur <body> : hors des conteneurs à overflow
// hidden de l'accueil mobile, et au-dessus du menu et du planning.
document.addEventListener('submit',async event=>{
  if(event.target.id==='firstLoginRecoveryForm'){
    event.preventDefault();
    await saveFirstLoginRecovery(event.target);
  }
});
document.addEventListener('click',event=>{
  const actionButton=event.target.closest('#firstLoginRecoveryPrompt [data-action^="recovery-"]');
  if(!actionButton)return;
  const action=actionButton.dataset.action;
  if(action==='recovery-add')presentFirstLoginRecovery('form');
  else if(action==='recovery-back')presentFirstLoginRecovery('offer');
  else if(action==='recovery-later')closeFirstLoginRecovery(true);
  else if(action==='recovery-done')closeFirstLoginRecovery();
});

ROOT.addEventListener('submit',async event=>{
  if(event.target.id==='planningEditorForm'){
    event.preventDefault();
    if(!planningEditorDesktopAllowed()||!planningEditor.editing||!planningEditor.draft)return;
    const values=Object.fromEntries(new FormData(event.target).entries());
    try{
      applyPlanningDayEdit(planningEditor.draft,{
        employeeIndex:Number(values.employeeIndex),date:values.date,status:values.status,
        firstStart:values.firstStart||'',firstEnd:values.firstEnd||'',
        secondStart:values.secondStart||'',secondEnd:values.secondEnd||''
      });
      planningEditor.active=null;planningEditor.dirty=true;
      planningEditor.message='Modification ajoutée au brouillon. Enregistre la semaine pour la publier.';
      planningEditor.messageKind='info';render();
    }catch(error){window.alert(String(error?.message||error));}
    return;
  }
  if(event.target.id==='adminAliasesForm'){event.preventDefault();await saveAdminAliases(event.target);return;}
  if(event.target.id==='adminAccountForm'){event.preventDefault();await submitAdminAccount(event.target);return;}
  if(event.target.id==='recoveryEmailForm'){
    event.preventDefault();await saveRecoveryEmail(event.target);return;
  }
  if(event.target.id==='changePasswordForm'){
    event.preventDefault();await changeMyPassword(event.target);return;
  }
  if(event.target.id!=='loginForm')return;
  event.preventDefault();
  const form=event.target;
  if(form.getAttribute('aria-busy')==='true')return;
  if(!client){location.reload();return;}
  const username=form.querySelector('#loginEmail'),secret=form.querySelector('#loginPassword');
  const recovery=secret.disabled;
  const submit=form.querySelector('#loginSubmit span'),buttonText=submit.textContent;
  const identifier=username.value.trim(),password=secret.value;
  form.querySelector('#authMessage').hidden=true;
  if(!identifier){showMessage('Saisis ton identifiant ou ton e-mail.');username.focus();return;}
  if(!navigator.onLine){showMessage('Tu es hors ligne. Vérifie ta connexion internet.');return;}
  form.setAttribute('aria-busy','true');
  form.querySelectorAll('button').forEach(button=>{button.disabled=true;});
  username.readOnly=secret.readOnly=true;
  submit.textContent=recovery?'Envoi…':'Connexion…';
  try{
    if(recovery){await requestRecoveryEmail(identifier,true);return;}
    let email;
    try{email=resolveLoginEmail(identifier);}catch(err){showMessage(err.message);username.focus();return;}
    const {data:authData,error}=await client.auth.signInWithPassword({email,password});
    if(error){
      if(error.status===429)showMessage('Trop de tentatives. Patiente avant de réessayer.');
      else if(error.status===0||error.status>=500)showMessage('Connexion au service impossible. Réessaie dans un instant.');
      else {showMessage('Vérifie ton identifiant et ton mot de passe.');secret.select();}
      return;
    }
    const gate=await checkSession();
    if(!gate){
      await signOutNethorSession(client,authData?.user?.id);
      showMessage('Ce compte ne dispose pas d’un accès actif au planning.');
      return;
    }
    clearRecoveryDismissed(gate.gate.user.id);
    await startAuthorized(gate);
  }catch{showMessage('Connexion indisponible. Vérifie ton réseau puis réessaie.');}
  finally{
    form.removeAttribute('aria-busy');
    form.querySelectorAll('button').forEach(button=>{button.disabled=false;});
    username.readOnly=secret.readOnly=false;
    submit.textContent=buttonText;
  }

});
ROOT.addEventListener('click',async event=>{
 const editCell=event.target.closest('[data-planning-edit-person][data-planning-edit-day]');
 if(editCell&&planningEditorDesktopAllowed()&&planningEditor.editing){
   const visible=visibleModel(planningEditor.draft);
   const shownIndex=Number(editCell.dataset.planningEditPerson);
   const name=visible?.employees?.[shownIndex]?.name;
   const employeeIndex=(planningEditor.draft?.employees||[]).findIndex(item=>item?.name===name);
   if(employeeIndex>=0){
     planningEditor.active={employeeIndex,date:editCell.dataset.planningEditDay};render();
   }
   return;
 }
 if(staffPlanningRole()&&state.page==='planning'){
  if(event.target.matches('[data-staff-backdrop]')){staffDetail.name=null;staffDetail.request++;render();return;}
  const act=event.target.closest('[data-action^="staff-"]');
  if(act){const action=act.dataset.action;if(action==='staff-month'){staffDetail.showMonth=true;await loadStaffMonth();return;}
   if(action==='staff-close'){staffDetail.name=null;staffDetail.request++;render();return;}
   if(action==='staff-prev'||action==='staff-next'){const [y,m]=staffDetail.month.split('-').map(Number);const d=new Date(y,m-1+(action==='staff-next'?1:-1),1);staffDetail.month=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');await loadStaffMonth();return;}}
  const row=event.target.closest('[data-staff-person]');
  if(row&&!event.target.closest('.n2-link-menu,button,select')){
     const roster=buildDashboardPeople(analyze(visibleModel()).people);
     const target=normalizeName(row.dataset.staffPerson);
     const index=roster.findIndex(item=>item.people.some(person=>normalizeName(person.name)===target));
     if(index>=0){
       dashboardPersonRequest++;dashboardPersonDetail=null;
       staffDetail.name=null;staffDetail.showMonth=false;staffDetail.request++;
       dashboardOpen={type:'person',index,week:state.week,tab:'planning'};
       render();
     }
     return;
   }
 }

  if(event.target.closest('[data-dashboard-backdrop]')===event.target){
    dashboardOpen=null;dashboardPersonDetail=null;dashboardPersonRequest++;render();return;
  }
  const dash=event.target.closest('[data-action^="dashboard-"]');
  if(dash&&['home','planning'].includes(state.page)&&staffPlanningRole()){
    const action=dash.dataset.action;
    if(action==='dashboard-person'){dashboardPersonRequest++;dashboardPersonDetail=null;dashboardOpen={type:'person',index:Number(dash.dataset.dashboardPerson),week:state.week,tab:'planning'};render();return;}
    if(action==='dashboard-toggle-roster'&&state.page==='home'){dashboardShowAll=!dashboardShowAll;render();return;}
    if(action==='dashboard-open-day'&&state.page==='home'){
      const date=dash.dataset.dashboardDate;
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||mondayOf(date)!==state.week)return;
      go('planning');state.day=date;state.view='day';render();return;
    }
    if(action==='dashboard-sync'&&state.page==='home'){dashboardOpen={type:'sync'};render();return;}
    if(action==='dashboard-close'){dashboardOpen=null;dashboardPersonDetail=null;dashboardPersonRequest++;render();return;}
    if(action==='dashboard-tab-planning'||action==='dashboard-tab-suivi'){
      if(dashboardOpen?.type==='person'){dashboardOpen.tab=action==='dashboard-tab-suivi'?'suivi':'planning';render();}return;
    }
    if(action==='dashboard-week-prev'||action==='dashboard-week-next'||action==='dashboard-week-today'){
      if(dashboardOpen?.type!=='person')return;
      const base=dashboardOpen.week||state.week;
      const next=action==='dashboard-week-today'?mondayOf(dateInParis()):plusDays(base,action==='dashboard-week-prev'?-7:7);
      if(next>=MIN_PLANNING_DATE)await loadDashboardPersonWeek(next);
      return;
    }
    if(action==='dashboard-open-planning'){
      const selected=dashboardOpen?.type==='person'?buildDashboardPeople(analyze(visibleModel()).people)[Number(dashboardOpen.index)]:null;
      const selectedWeek=dashboardOpen?.week||state.week;
      dashboardOpen=null;dashboardPersonDetail=null;dashboardPersonRequest++;
      if(!selected){render();return;}
      const staffName=selected.people[0]?.name||selected.name;
      staffDetail.name=staffName;
      staffDetail.month=selectedWeek.slice(0,7);
      staffDetail.showMonth=true;
      if(state.page!=='planning')go('planning');
      state.view='week';
      if(staffPlanningRole())await loadStaffMonth();
      return;
    }
    if(action==='dashboard-sync-settings'){
      dashboardOpen=null;go('settings');state.settingsPanel='sync';render();return;
    }
  }
  const planningNotification=event.target.closest('[data-planning-notification-id]');
  if(planningNotification){await openPlanningNotification(planningNotification);return;}
  const periodButton=event.target.closest('[data-space]');
  if(periodButton&&state.page==='space'){changeSpacePeriod(periodButton.dataset.space);return;}
  const homeDate=event.target.closest('[data-home-planning-date],[data-home-planning-week]');
  if(homeDate&&isMobileHome()&&['home','space'].includes(state.page)&&canNavigate('planning',state.profile,smallScreen())){
    if(weekLoadBusy)return;
    const day=homeDate.dataset.homePlanningDate||dateInParis();
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<MIN_PLANNING_DATE)return;
    const week=mondayOf(day);
    const changed=state.week!==week;
    if(changed)state.weekData=null;
    state.week=week;state.day=day;state.mobilePlanning.dayFilter='all';state.mobilePlanning.awayExpanded=false;
    go('planning',homeDate.hasAttribute('data-home-planning-week')?'week':'day');
    if(changed||!state.weekData)await loadWeek();
    return;
  }
  const nav=event.target.closest('[data-page]');
  if(nav){go(nav.dataset.page);return;}

  // Le calendrier annuel existant est partagé sur téléphone, PWA, Desktop et PWA Desktop selon le rôle.
  const yearDate=event.target.closest('[data-year-day]');
  if(yearDate&&state.page==='planning'&&state.view==='year'&&annualAllowed()){
    const day=yearDate.dataset.yearDay;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<MIN_PLANNING_DATE)return;
    const targetWeek=mondayFor(day);
    if(targetWeek<MIN_PLANNING_DATE)return;
    state.day=day;
    state.week=targetWeek;
    state.view='week';
    state.mobilePlanning.dayFilter='all';
    await loadWeek();
    const scroller=ROOT.querySelector('#screen');if(scroller)scroller.scrollTop=0;
    return;
  }
  const profileButton=event.target.closest('[data-mobile-profile]');
  if(profileButton&&smallScreen()&&state.page==='planning'){
    openMobileProfile(profileButton,{model:visibleModel(),profiles:state.profiles,currentProfile:state.profile,weekStart:state.week,selectedDay:state.day});
    return;
  }
  const mobileDay=event.target.closest('[data-mobile-planning-day]');
  if(mobileDay&&smallScreen()&&state.page==='planning'){
    state.day=mobileDay.dataset.mobilePlanningDay;state.mobilePlanning.dayFilter='all';state.mobilePlanning.awayExpanded=false;render();return;
  }
  const mobileOpen=event.target.closest('[data-mobile-planning-open]');
  if(mobileOpen&&smallScreen()&&state.page==='planning'){
    state.day=mobileOpen.dataset.mobilePlanningOpen;state.view='day';state.mobilePlanning.dayFilter='all';state.mobilePlanning.awayExpanded=false;render();
    const scroller=ROOT.querySelector('#screen');if(scroller)scroller.scrollTop=0;
    return;
  }
  const mobileFilter=event.target.closest('[data-mobile-planning-filter]');
  if(mobileFilter&&smallScreen()&&state.page==='planning'&&mobileFilter.dataset.filterMode==='day'){
    state.mobilePlanning.dayFilter=mobileFilter.dataset.mobilePlanningFilter;
    const y=ROOT.querySelector('#screen')?.scrollTop||0;
    render();
    const scroller=ROOT.querySelector('#screen');if(scroller)scroller.scrollTop=y;
    return;
  }
  const mobileAway=event.target.closest('[data-mobile-planning-away]');
  if(mobileAway&&smallScreen()&&state.page==='planning'){
    event.preventDefault();
    state.mobilePlanning.awayExpanded=!state.mobilePlanning.awayExpanded;
    const y=ROOT.querySelector('#screen')?.scrollTop||0;
    render();
    const scroller=ROOT.querySelector('#screen');if(scroller)scroller.scrollTop=y;
    return;
  }
  const day=event.target.closest('[data-day]');
  if(day){
    if(planningEditor.editing&&planningEditorDesktopAllowed()){window.alert('Enregistre ou annule les modifications avant de changer de vue.');return;}
    state.day=day.dataset.day;state.view='day';render();return;
  }
  const createFor=event.target.closest('[data-account-create-for]');
  if(createFor){openAccountsFor(createFor.dataset.accountCreateFor);return;}
  const link=event.target.closest('[data-link-save]');
  if(link){try{await saveLink(link.dataset.linkSave);}catch(err){state.error=String(err.message||err);render();}return;}
  const dl=event.target.closest('[data-download]');
  if(dl){await downloadHistory(dl.dataset.download);return;}
  const b=event.target.closest('[data-action]');
  if(!b)return;
  const action=b.dataset.action;
  if(action==='planning-edit-start'){startPlanningEditor();return;}
  if(action==='planning-edit-cancel'){cancelPlanningEditor();return;}
  if(action==='planning-edit-save'){await savePlanningEditor(false);return;}
  if(action==='planning-edit-save-lock'){await savePlanningEditor(true);return;}
  if(action==='planning-edit-lock'){await changePlanningWeekLock(true);return;}
  if(action==='planning-edit-unlock'){await changePlanningWeekLock(false);return;}
  if(action==='planning-editor-close'){planningEditor.active=null;render();return;}
  if(planningEditor.editing&&planningEditorDesktopAllowed()&&['prev','next','today','refresh','agenda-prev-day','agenda-next-day','day-view','year-view','go-import'].includes(action)){
    window.alert('Enregistre ou annule les modifications avant de quitter cette semaine.');return;
  }
  if(action==='promo-refresh'&&state.page==='promo'&&canNavigate('promo',state.profile,smallScreen())){
    await loadPromoCatalogs();return;
  }
  if(action==='notifications-toggle'){
    if(!state.planningNotifications.enabled)return;
    state.planningNotifications.open=!state.planningNotifications.open;
    paintPlanningNotifications();
    if(state.planningNotifications.open)await loadPlanningNotifications();
    return;
  }
  if(action==='notifications-close'){
    state.planningNotifications.open=false;paintPlanningNotifications();return;
  }
  if(action==='notifications-read-all'){
    await markAllPlanningNotificationsRead();return;
  }
  if(action==='notification-delete'){
    await removePlanningNotification(b);return;
  }
  if(action==='notifications-delete-read'){
    await removeReadPlanningNotifications();return;
  }
  if(action==='personal-history-toggle'){
    state.personalHistory.open=true;
    paintPersonalPlanningHistory();
    await loadPersonalPlanningHistory(state.page==='space');
    return;
  }
  if(action==='personal-history-close'){
    state.personalHistory.open=false;
    paintPersonalPlanningHistory();
    return;
  }
  if(action==='admin-accounts-refresh'&&state.profile?.role==='admin'){await loadAdminAccounts();return;}
  if(action==='admin-account-edit'&&state.profile?.role==='admin'){
    const id=b.dataset.accountId;
    if(!accountAdmin.users.some(u=>u.id===id))return;
    accountAdmin.mode='edit';accountAdmin.selected=id;accountAdmin.error='';accountAdmin.notice='';render();return;
  }
  if(action==='admin-account-mode'&&state.profile?.role==='admin'){
    const next=['list','create','edit'].includes(b.dataset.mode)?b.dataset.mode:'list';
    accountAdmin.mode=next;accountAdmin.error='';accountAdmin.notice='';
    if(next!=='edit')accountAdmin.selected='';
    render();return;
  }
  if(state.page==='settings'){
   if(action==='settings-open'){
    const allowed=['profile','permissions','password','email','sessions','display','planning','notifications','application','diagnostic','sync','accounts'];
    const view=b.dataset.settingsView;
    if(!allowed.includes(view)||(view==='sync'&&!syncController))return;
    if(view==='accounts'&&state.profile?.role!=='admin')return;
    state.settingsPanel=view;state.settingsFeedback='';render();
    if(view==='accounts')void loadAdminAccounts();
    ROOT.querySelector('#screen')?.scrollTo({top:0});return;
   }
   if(action==='settings-back'){
    state.settingsPanel='home';state.settingsFeedback='';render();
    ROOT.querySelector('#screen')?.scrollTo({top:0});return;
   }
   if(action==='settings-refresh-alerts'){
    state.settingsFeedback='';
    const loading=loadPlanningNotifications(true);
    render();await loading;return;
   }
   if(action==='settings-preference'){
    const {pref,value}=b.dataset;
    const updated=savePreference(state.user.id,pref,value);
    if(updated)applyPreferences(updated);
    state.settingsFeedback=updated?'Préférence enregistrée sur cet appareil.':'Enregistrement impossible dans ce navigateur.';
    render();
    ROOT.querySelector('[data-pref="'+pref+'"][data-value="'+value+'"]')?.focus({preventScroll:true});
    return;
   }
   if(action==='settings-planning-view'){
    const choice=b.dataset.settingsChoice;
    if(!['week','day','year'].includes(choice)||(choice==='year'&&!annualAllowed())||!state.user?.id)return;
    if(savePlanningPreference(state.user.id,choice)){
     state.planningPreference=choice;
     state.settingsFeedback='Vue enregistrée pour cet appareil.';
    }else state.settingsFeedback='Impossible d’enregistrer la préférence dans ce navigateur.';
    render();return;
   }
   if(action==='settings-copy-diagnostic'){
    try{
     if(!navigator.clipboard?.writeText)throw Error('Presse-papiers indisponible');
     await navigator.clipboard.writeText(settingsDiagnostics());
     state.settingsFeedback='Diagnostic copié, sans données de compte.';
    }catch(_){state.settingsFeedback='Copie impossible. Vérifie les autorisations du navigateur.';}
    render();return;
   }
  }
  if(state.page==='planning'&&annualAllowed()&&['year-view','year-prev','year-next','year-current','year-close'].includes(action)){
    if(action==='year-close'){state.view='week';annualRequestId++;render();return;}
    if(action==='year-view'){
      state.mobilePlanning.year=Number((state.day||dateInParis()).slice(0,4));
      state.view='year';
      render();
      const scroller=ROOT.querySelector('#screen');if(scroller)scroller.scrollTop=0;
      void loadAnnualWeeks(true);
      return;
    }
    const targetYear=action==='year-current'
      ?Number(dateInParis().slice(0,4))
      :state.mobilePlanning.year+(action==='year-prev'?-1:1);
    if(targetYear<MIN_PLANNING_YEAR||targetYear>9999)return;
    state.mobilePlanning.year=targetYear;
    state.mobilePlanning.annual={year:null,weeks:[],loading:false,loaded:false,error:''};
    render();
    const scroller=ROOT.querySelector('#screen');if(scroller)scroller.scrollTop=0;
    void loadAnnualWeeks();
    return;
  }
  if(action==='collaborators-toggle'&&adminPlanningDesktop()){
    collaboratorHistory.open=!collaboratorHistory.open;render();
    if(collaboratorHistory.open)void loadCollaboratorHistory();return;
  }
  if(action==='collaborators-retry'&&adminPlanningDesktop()){
    collaboratorHistory.loaded=false;void loadCollaboratorHistory();return;
  }
  if(action==='nethor-sync-mobile-refresh'){
    if(state.page==='anomalies'&&smallScreen())await loadMobileSyncStatus(true);
    return;
  }
  if(action==='nethor-sync-refresh'){await loadNethorSyncStatus();return;}
   if(action==='nethor-sync-chart-7'||action==='nethor-sync-chart-30'){
     if(!isSyncOverviewRole(state.profile?.role,!smallScreen())||state.page!=='home')return;
     syncChartPeriod=action==='nethor-sync-chart-30'?30:7;
     const scrollY=window.scrollY;render();window.scrollTo(0,scrollY);return;
   }
  if(action==='nethor-sync-install'){
    if(!isSyncOverviewRole(state.profile?.role,!smallScreen())||state.nethorSync.error||!state.nethorSync.loaded)return;
    const download=document.createElement('a');
    download.href=NETHOR_SYNC_INSTALLER_URL;
    download.rel='noopener noreferrer';
    document.body.appendChild(download);download.click();download.remove();
    const help=ROOT.querySelector('#n2sync-install-help');
    if(help){help.hidden=false;help.textContent='L’installateur NethorSync-Setup.exe (version corrigée 2.1.11) est téléchargé depuis GitHub Releases. Ouvre-le sur ce PC Windows puis sélectionne le dossier de tes plannings.';}
    return;
  }

  else if(action==='request-password-email'){
    if(!state.accountSecurity.configured){accountNotice('Associe d’abord une adresse e-mail de récupération.','error');return;}
    const {data,error}=await client.auth.getUser();
    if(error||!data?.user?.email){accountNotice('Impossible d’identifier ton compte.','error');return;}
    await requestRecoveryEmail(data.user.email);
  }
  else if(action==='logout')await signOut();
  else if(action==='pwa-update'){
    const waiting=swRegistration?.waiting;
    if(waiting)waiting.postMessage({type:'SKIP_WAITING'});
    else{state.pwaUpdateReady=false;render();}
  }
  else if(action==='install-pwa')await installPwa();
  else if(action==='calendar-subscribe')subscribePlanningCalendar();
  else if(action==='go-import')go('import');
  else if(action==='go-planning')go('planning');
  else if((action==='agenda-prev-day'||action==='agenda-next-day')&&state.page==='planning'&&!smallScreen()){
    if(weekLoadBusy)return;
    const target=plusDays(state.day,action==='agenda-prev-day'?-1:1);
    const nextWeek=mondayOf(target);
    if(nextWeek<MIN_PLANNING_DATE)return;
    state.day=target;
    if(nextWeek!==state.week){state.week=nextWeek;await loadWeek();}
    else render();
   }
  else if(smallScreen()&&state.page==='planning'&&['week','day'].includes(state.view)&&['today','prev','next'].includes(action)){
    const step=state.view==='day'?1:7;
    const base=datesFor(state.week).includes(state.day)?state.day:state.week;
    await jumpMobilePlanning(action==='today'?dateInParis():plusDays(base,action==='prev'?-step:step));
  }
   else if(action==='today'){
    if(weekLoadBusy)return;
    const today=dateInParis(),week=mondayOf(today),same=state.week===week;
    state.week=week;state.day=today;state.mobilePlanning.dayFilter='all';
    if(smallScreen()&&same&&state.weekData){render();return;}
    await loadWeek();
  }
  else if(action==='prev'||action==='next'){
    if(weekLoadBusy)return;
    const dayIndex=datesFor(state.week).indexOf(state.day);
    const targetWeek=plusDays(state.week,action==='prev'?-7:7);
    if(targetWeek<MIN_PLANNING_DATE)return;
    state.week=targetWeek;
    state.day=smallScreen()&&dayIndex>=0?plusDays(state.week,dayIndex):state.week;
    await loadWeek();
  }
  else if(action==='refresh'){if(!weekLoadBusy)await loadWeek();}
  else if(action==='week-view'||action==='day-view'){state.view=action==='week-view'?'week':'day';render();if(smallScreen()){const scroller=ROOT.querySelector('#screen');if(scroller)scroller.scrollTop=0;}}
  else if(action==='clear-import'){state.importFile=null;state.importModel=null;state.importAnalysis=null;state.importExisting=null;state.importError='';render();}
  else if(action==='publish')await publish();
  else if(action==='history-filter-reset'&&state.page==='history'){
    Object.assign(historyBrowser,{query:'',source:'all',year:'all',sort:'newest',openMonths:[],expandedAll:false});render();
  }
  else if(action==='history-refresh')await loadHistory();
  else if(action.startsWith('sync-')&&syncController)await syncController.action(action);
});
ROOT.addEventListener('toggle',event=>{
 const details=event.target;
 if(state.page!=='history'||!details.matches?.('[data-history-month]'))return;
 const key=details.dataset.historyMonth;
 historyBrowser.openMonths=details.open?[...new Set([...historyBrowser.openMonths,key])]:historyBrowser.openMonths.filter(x=>x!==key);
},true);
// Le menu d'association reste visible au-dessus du tableau défilant.
ROOT.addEventListener('toggle',event=>{
 const detail=event.target;
 if(!detail.matches?.('.n2-link-menu')||!detail.open)return;
 ROOT.querySelectorAll('.n2-link-menu[open]').forEach(other=>{if(other!==detail)other.open=false;});
 const panel=detail.querySelector('.n2-link-panel'),trigger=detail.querySelector('summary');
 if(!panel||!trigger)return;
 const rect=trigger.getBoundingClientRect();
 const width=panel.offsetWidth,height=panel.offsetHeight;
 const left=Math.max(8,Math.min(rect.left,window.innerWidth-width-12));
 const below=rect.bottom+7;
 const top=below+height>window.innerHeight-12&&rect.top>height+10?rect.top-height-7:Math.min(below,window.innerHeight-height-12);
 panel.style.left=left+'px';panel.style.top=Math.max(8,top)+'px';
},true);
ROOT.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&state.planningNotifications.open){
  state.planningNotifications.open=false;paintPlanningNotifications();
  ROOT.querySelector('#planningNotificationButton')?.focus();return;
 }
 if(event.key==='Escape'&&ROOT.classList.contains('menu-open')){closeMobileMenu();return;}
 if(event.key==='Escape'&&planningEditor.active){planningEditor.active=null;render();return;}
 if(event.key==='Escape'&&state.personalHistory.open){state.personalHistory.open=false;paintPersonalPlanningHistory();return;}
 if(event.key==='Escape'&&state.page==='planning'&&staffDetail.name){staffDetail.name=null;staffDetail.request++;render();return;}
 if(event.key==='Escape'&&['home','planning'].includes(state.page)&&dashboardOpen){
  dashboardOpen=null;dashboardPersonDetail=null;dashboardPersonRequest++;render();
 }
});
ROOT.addEventListener('change',event=>{
 if(event.target.matches('[data-planning-jump]')){
   if(!event.target.value||!event.target.validity.valid)event.target.value=state.day;
   else void jumpMobilePlanning(event.target.value);
   return;
 }
 if(event.target.id==='planningEditorStatus'&&planningEditor.active){
   const times=ROOT.querySelector('[data-editor-times]');
   if(times)times.hidden=event.target.value!=='work';
   return;
 }
 if(state.page==='history'&&state.profile?.role==='admin'&&['historySource','historyYear','historySort'].includes(event.target.id)){
  const field={historySource:'source',historyYear:'year',historySort:'sort'}[event.target.id];
  historyBrowser[field]=event.target.value;historyBrowser.openMonths=[];render();return;
 }
 if(event.target.id==='adminAccountTarget'&&state.profile?.role==='admin'){accountAdmin.selected=event.target.value;render();return;}
 if(event.target.id==='excelFile')void selectFile(event.target.files?.[0]);
});
ROOT.addEventListener('input',event=>{
  if(event.target.id==='n2AgendaSearch'&&state.page==='planning'&&!smallScreen()){
    desktopAgendaQuery=event.target.value;
    const caret=event.target.selectionStart;
    render();
    const input=ROOT.querySelector('#n2AgendaSearch');
    input?.focus();
    if(Number.isInteger(caret))input?.setSelectionRange(caret,caret);
    return;
  }
  if(event.target.id==='historySearch'&&state.page==='history'&&state.profile?.role==='admin'){
   historyBrowser.query=event.target.value;historyBrowser.openMonths=[];
   const caret=event.target.selectionStart;render();const input=ROOT.querySelector('#historySearch');input?.focus();
   if(Number.isInteger(caret))input?.setSelectionRange(caret,caret);return;
  }
  if(event.target.id==='adminAccountSearch'&&state.profile?.role==='admin'){
    accountAdmin.query=event.target.value;
    const pos=event.target.selectionStart;
    render();
    const input=ROOT.querySelector('#adminAccountSearch');
    input?.focus();if(Number.isInteger(pos))input?.setSelectionRange(pos,pos);
    return;
  }
  if(event.target.id!=='searchTeam')return;
  state.search=event.target.value;
  const position=event.target.selectionStart||0;
  render();
  const el=ROOT.querySelector('#searchTeam');el?.focus();el?.setSelectionRange(position,position);
});
ROOT.addEventListener('dragover',event=>{if(event.target.closest('#importDrop'))event.preventDefault();});
ROOT.addEventListener('drop',event=>{if(event.target.closest('#importDrop')){event.preventDefault();void selectFile(event.dataTransfer?.files?.[0]);}});
ROOT.addEventListener('click',event=>{
  const menuButton=event.target.closest('#mobileMenu');
  if(menuButton&&smallScreen()){
    if(ROOT.classList.contains('menu-open'))return closeMobileMenu();
    const drawer=ROOT.querySelector('#sidebar');
    if(!drawer||!state.profile)return;
    fillDrawerAccount(drawer);
    drawer.classList.add('open');
    ROOT.classList.add('menu-open');
    menuButton.setAttribute('aria-expanded','true');
    ROOT.querySelectorAll('.live-workspace,.live-navigator').forEach(el=>el.inert=true);
    drawer.scrollTop=0;
    drawer.querySelector('.drawer-close').focus({preventScroll:true});
  }else if(event.target.closest('#sidebarBackdrop,.drawer-close'))closeMobileMenu();
});
function refreshSpace(){
 if(state.user&&state.page==='space'&&!mySpace.loading&&(mySpace.today!==dateInParis()||Date.now()-mySpace.checked>120000))void loadSpace();
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshSpace();});
function handleNetworkChange(){
 state.networkOnline=navigator.onLine;
 if(!state.user)return;
 render();
 if(state.networkOnline){
  if(state.page==='space')void loadSpace();
  void refreshPublishedWeekQuietly();
  if(!state.calendarSubscription.enabled)void loadCalendarSubscriptionAccess(true);
  void loadPlanningNotifications();
  if(isMobileHome()&&!state.personal.loading)void loadPersonalHome();
 }
}
window.addEventListener('online',handleNetworkChange);
window.addEventListener('offline',handleNetworkChange);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){void swRegistration?.update();void verifyResume();void loadPlanningNotifications();}});
window.addEventListener('focus',()=>{void swRegistration?.update();void verifyResume();void loadPlanningNotifications();});
window.matchMedia('(max-width:760px)').addEventListener?.('change',()=>{
  if(!smallScreen()){
    closeMobileMenu();
    closeFirstLoginRecovery();
    if(state.view==='year'){annualRequestId++;state.view='week';}
  }
  if(!state.user)return;

  render();
  if(state.page==='anomalies'&&smallScreen())void loadMobileSyncStatus();
  if(isMobileHome()&&!state.personal.loading)void loadPersonalHome();
});
document.addEventListener('keydown',event=>{
 if(!document.getElementById('firstLoginRecoveryPrompt')){if(event.key==='Escape')closeMobileMenu();return;}
 if(event.key==='Escape'){event.preventDefault();closeFirstLoginRecovery(true);return;}
 if(event.key==='Tab'){
  const buttons=[...document.querySelectorAll('#firstLoginRecoveryPrompt button:not(:disabled),#firstLoginRecoveryPrompt input:not(:disabled)')];
  if(!buttons.length)return;
  const first=buttons[0],last=buttons[buttons.length-1];
  if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
  else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
 }
});
async function registerPwaWorker(){
 if(!('serviceWorker' in navigator)||location.protocol!=='https:')return;
 try{
  swRegistration=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
  void swRegistration.update();
  const markUpdate=()=>{
   if(!navigator.serviceWorker.controller||!swRegistration?.waiting)return;
   state.pwaUpdateReady=true;
   if(state.user)render();
  };
  markUpdate();
  swRegistration.addEventListener('updatefound',()=>{
   const worker=swRegistration?.installing;
   if(!worker)return;
   worker.addEventListener('statechange',()=>{
    if(worker.state==='installed'&&navigator.serviceWorker.controller)markUpdate();
   });
  });
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
   if(swReloading)return;
   swReloading=true;
   location.reload();
  });
 }catch(err){console.warn('Service Worker indisponible',err);}
}
async function boot(){
  if(booted)return;booted=true;
  void registerPwaWorker();
  try{
    if(!window.supabase?.createClient)throw Error('La bibliothèque de connexion est inaccessible. Vérifiez votre réseau.');
    client=window.supabase.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{storageKey:'nethor2-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    const access=await checkSession();
    if(access)await startAuthorized(access);else renderLogin();
  }catch(err){renderLogin('Service indisponible. Vérifie ta connexion puis réessaie.');}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>void boot(),{once:true});else void boot();
