import {normalizePromo,importPromoPdf} from '../import/promo-pdf.js';
import {dateInParis} from '../domain/personal-overview.js';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const short=d=>d.split('-').reverse().slice(0,2).join('/');
const range=(a,b)=>a&&b?short(a)+' – '+short(b)+' '+b.slice(0,4):'Dates à consulter dans le PDF';
export function catalogStatus(c,today=dateInParis()){
 if(!c.starts||!c.ends)return 'Dates non détectées';
 return c.ends<today?'Terminé':c.starts>today?'À venir':'En cours';
}
// Les dates de validité priment sur le numéro de semaine et la date d’import.
export function defaultCatalog(catalogs,today=dateInParis()){
 const weekly=c=>Number(/^(?:netto )?s ?\d{1,2}(?: s ?\d{1,2})*$/.test(normalizePromo(c.title)));
 return catalogs.filter(c=>catalogStatus(c,today)==='En cours')
  .sort((a,b)=>weekly(b)-weekly(a)||b.starts.localeCompare(a.starts)||
    (b.created_at||'').localeCompare(a.created_at||'')||a.id.localeCompare(b.id))[0];
}
export function searchCatalog(pages,q){
 const tokens=normalizePromo(q).split(' ').filter(Boolean);
 const matches=s=>tokens.every(t=>normalizePromo(s).includes(t));
 const offers=[],sheets=[];
 pages.forEach((p,i)=>{
  if(matches(p.text)||String(i+1)===q.trim())sheets.push({i});
  for(const item of p.offers)if(matches(item.name))offers.push({...item,i});
 });
 return {offers,sheets};
}
function preview(p,i,rect){
 const [x,y,w,h]=(rect||[0,0,p.width,p.height]).map(Number);
 return `<span class="np-frame" style="aspect-ratio:${w}/${h};--ratio:${w/h}"><img alt="" data-sheet="${i}" style="width:${100*p.width/w}%;left:${-100*x/w}%;top:${-100*y/h}%"></span>`;
}
const button=(action,label,extra='')=>`<button type="button" data-promo="${action}" ${extra}>${label}</button>`;
export function createPromoLibrary(client,isAdmin){
 let selectionDay='',catalogs=[],selected='',q='',mode='offers',loading=false,importing=false,message='',error='',observer,disposed=false,request=0;
 const cache=new Map();
 const current=()=>catalogs.find(c=>c.id===selected);
 function root(){return document.querySelector('#np-library');}
 function sheet(c,i){
  const key=c.id+':'+i;
  if(!cache.has(key)){
   const pending=client.from('n2_promo_images').select('image').eq('catalog_id',c.id).eq('page_no',i+1).single()
    .then(({data,error})=>{
     if(error||!/^data:image\/(webp|jpeg);base64,/.test(data?.image))throw Error('Image indisponible');
     return data.image;
    }).catch(err=>{cache.delete(key);throw err;});
   cache.set(key,pending);
   if(cache.size>38)cache.delete(cache.keys().next().value);
  }
  return cache.get(key);
 }
 function images(){
  observer?.disconnect();
  const c=current();
  if(!c||!root())return;
  observer=new IntersectionObserver((entries,active)=>{
   if(disposed||observer!==active)return;
   for(const e of entries){
    if(!e.isIntersecting)continue;
    const img=e.target.firstElementChild;active.unobserve(e.target);
    sheet(c,Number(img.dataset.sheet)).then(src=>{if(img.isConnected)img.src=src;})
     .catch(()=>{if(img.isConnected)img.alt='Image indisponible';});
   }
  },{rootMargin:'320px'});
  root().querySelectorAll('img[data-sheet]:not([src])').forEach(img=>observer.observe(img.parentElement));
 }
 function results(c){
  const {offers,sheets}=searchCatalog(c.pages,q);
  const pagesMode=mode==='pages'||!offers.length;
  const shown=pagesMode?sheets:offers;
  const cards=shown.map(({i,rect,name})=>{
   const p=c.pages[i];
   const special=p.dates&&p.dates[1]!==c.ends;
   const title=name?esc(name):'Page '+(i+1);
   return button('open',`<span class="np-photo">${preview(p,i,rect)}</span><strong>${title}</strong>
    <small>${name?'Page '+(i+1)+' · ':''}${special?'Voir dates spécifiques':'Voir la page'} ›</small>`,
    'class="np-card" data-num="'+i+'"');
  }).join('');
  return `<div class="np-tabs">${button('offers','Encarts · '+offers.length,'aria-pressed="'+!pagesMode+'" '+(!offers.length?'disabled':''))}${button('pages','Pages · '+sheets.length,'aria-pressed="'+pagesMode+'"')}</div>
  ${q&&!offers.length&&sheets.length?'<p>Correspondances dans le texte des pages.</p>':''}
  ${cards?'<div class="np-grid">'+cards+'</div>':'<p>Aucun résultat. Essaie un nom plus court ou un numéro de page.</p>'}`;
 }
 function markup(){
  const c=current();
  const picker=catalogs.length&&(!c||catalogs.length>1)?'<select aria-label="Choisir le catalogue" id="np-select">'+(c?'':'<option selected disabled value="">Choisir un catalogue</option>')+catalogs.map(a=>'<option value="'+esc(a.id)+'" '+(a.id===selected?'selected':'')+'>'+esc(a.title)+' · '+esc(range(a.starts,a.ends))+' · '+catalogStatus(a)+'</option>').join('')+'</select>':'';
  const controls=`<div class="np-tools"><strong>Catalogues</strong>${isAdmin?'<label class="np-upload">Importer un PDF<input type="file" id="np-file" accept=".pdf,application/pdf" '+(importing?'disabled':'')+'></label>':''}${button('reload','↻','aria-label="Actualiser les catalogues" '+(loading||importing?'disabled':''))}</div>`;
  return controls+`<div class="np-feedback" role="status">${esc(error||message||(loading?'Chargement…':''))}</div>`+
   (c?`<section class="np-cover">${button('open',preview(c.pages[0],0),'data-num="0" aria-label="Ouvrir la couverture"')}
   <div><small>${catalogStatus(c)}</small><h2>${esc(c.title)}</h2><b>${esc(range(c.starts,c.ends))}</b><span>${c.pages.length} pages · ${c.pages.reduce((n,p)=>n+p.offers.length,0)} encarts</span></div></section>
   ${picker}
   <input id="np-search" aria-label="Rechercher dans le catalogue" type="search" placeholder="Produit, marque ou page…" value="${esc(q)}">
   <p>Les conditions et dates propres à chaque offre figurent sur la page originale.</p>
   <div id="np-results">${results(c)}</div><dialog class="np-dialog"></dialog>`:
    loading||error?'':catalogs.length?'<p>Aucun catalogue en cours aujourd’hui.</p>'+picker:'<p>Aucun catalogue importé.</p>');
 }
 function paint(){
  if(!root()||disposed)return;
  root().innerHTML=markup();images();
 }
 function filter(){
  const el=root()?.querySelector('#np-results');
  if(el&&current()){el.innerHTML=results(current());images();}
 }
 function open(i,zoom=false){
  const c=current(),p=c?.pages[i],dialog=root()?.querySelector('dialog');
  if(!p||!dialog)return;
  dialog.innerHTML=`<div class="np-controls">${button('open','‹','aria-label="Page précédente" data-num="'+(i-1)+'" '+(!i?'disabled':''))}
   <strong>${i+1} / ${c.pages.length}</strong>${button('open','›','aria-label="Page suivante" data-num="'+(i+1)+'" '+(i===c.pages.length-1?'disabled':''))}
   ${button('zoom',zoom?'Réduire':'Zoom +','data-num="'+i+'" aria-pressed="'+zoom+'"')}${button('close','×','aria-label="Fermer"')}</div>
   <div class="np-scroll"><div class="${zoom?'np-zoom':''}">${preview(p,i)}</div></div>`;
  dialog.setAttribute('aria-label','Page '+(i+1)+' du catalogue');
  if(!dialog.open)dialog.showModal();
  images();
 }
 function resetSelection(){
  selectionDay=dateInParis();
  selected=defaultCatalog(catalogs,selectionDay)?.id||'';
  q='';mode='offers';
 }
 async function load(){
  const seq=++request;
  resetSelection();loading=true;error='';paint();
  try{
   const {data,error:err}=await client.from('n2_promo_catalogs').select('id,title,starts,ends,created_at,pages').order('created_at',{ascending:false}).limit(30);
   if(err||!Array.isArray(data))throw Error();
   if(seq!==request||disposed)return;
   catalogs=data.filter(c=>c.pages?.length);
   resetSelection();
  }catch{error='Chargement impossible. Vérifie la connexion et réessaie.';}
  finally{if(seq===request){loading=false;paint();}}
 }
 async function upload(file){
  if(!file||!isAdmin||importing)return;
  importing=true;error='';message='Ouverture du PDF…';paint();
  const progress=(label,n,total)=>{
   if(disposed)throw Error('Session fermée');
   message=label+' · '+n+' / '+total;
   const status=root()?.querySelector('.np-feedback');
   if(status)status.textContent=message;
  };
  try{
   const {images:files,...index}=await importPromoPdf(file,(n,t)=>progress('Analyse',n,t));
   if(disposed)return;
   const existing=await client.from('n2_promo_catalogs').select('id').eq('id',index.id).maybeSingle();
   if(existing.error)throw Error();
   if(!existing.data){
    for(let i=0;i<files.length;i++){
     progress('Import des images',i+1,files.length);
     const {error:err}=await client.from('n2_promo_images').insert({catalog_id:index.id,page_no:i+1,image:files[i]});
     if(err&&err.code!=='23505')throw Error();
    }
    if(disposed)return;
    const {error:err}=await client.from('n2_promo_catalogs').insert(index);
    if(err&&err.code!=='23505')throw Error();
   }
   q='';mode='offers';message=existing.data?'Ce PDF est déjà importé.':'Catalogue publié · '+files.length+' pages';
   await load();
  }catch(err){
   message='';error=/^(Choisis|Ce catalogue|Image de la page)/.test(err.message)?err.message:'Import interrompu. Vérifie le PDF et la connexion, puis relance l’import.';
  }finally{importing=false;paint();}
 }
 function mount(){
  const el=root();
  if(!el)return;
  el.oninput=e=>{if(e.target.id==='np-search'){q=e.target.value.trim();filter();}};
  el.onchange=e=>{
   if(e.target.id==='np-select'){selected=e.target.value;q='';mode='offers';message='';paint();}
   if(e.target.id==='np-file')void upload(e.target.files[0]);
  };
  el.onclick=e=>{
   const b=e.target.closest('[data-promo]');
   if(!b)return;
   const {promo,num}=b.dataset;
   if(promo==='reload'){message='';void load();}
   if(promo==='close')el.querySelector('dialog').close();
   if(promo==='zoom'||promo==='open')open(Number(num),promo==='zoom'&&b.getAttribute('aria-pressed')!=='true');
   if(promo==='offers'||promo==='pages'){mode=promo;filter();}
  };
  images();
 }
 return {html:()=>'<section id="np-library">'+markup()+'</section>',mount,load,
  refreshDay(){if(!disposed&&!loading&&!importing&&selectionDay!==dateInParis())void load();},
  dispose(){disposed=true;observer?.disconnect();cache.clear();}};
}
