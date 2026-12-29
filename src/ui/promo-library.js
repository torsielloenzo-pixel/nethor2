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

const departments=[
 ['Animaux',/chien|chat(s)?\b|croquette|litiere|felix\b|whiskas/],
 ['DPH',/lessive|javel|savon|shampo|dentifrice|douche|vaisselle|toilette|essuie tout|nettoyant|deodorant|couche[s]?\b/],
 ['Surgelés',/surgele|glace[s]?\b|sorbet|magnum\b/],
 ['Boissons',/coca|cola|limonade|jus de|nectar|eau\b|eaux\b|biere|vin\b|whisk|vodka|rhum|soda|champagne|oasis|orangina|pepsi|perrier|volvic|sirop|monster\b/],
 ['Fruits et légumes',/^(pommes?|poires?|tomates?|courgettes?|bananes?|oranges?|carottes?|clementines?|avocats?|fraises?)\b/],
 ['Frais',/yaourt|beurre|fromage|emmental|jambon|saumon|poulet|steak|boeuf|porc|sauciss|lardon|mozzarella|camembert|oeufs?/],
 ['Épicerie',/pates\b|spaghetti|coquillettes|riz\b|huile|biscuit|chocolat|cafe|nutella|confiture|farine|sucre|cereales|chips|gateau|sauce|thon\b|bonbon|compote|miel\b/],
 ['Non alimentaire',/poele|casserole|batterie|outil|jouet|chaussette|pantalon|couette|oreiller|ampoule|perceuse/]
];
export function department(name){
 const n=normalizePromo(name);
 return departments.find(([,re])=>new RegExp('\\b(?:'+re.source+')').test(n))?.[0]||'';
}
const tokens=s=>normalizePromo(String(s).replace(/(\d)\s*[.,]\s*(\d)/g,'$1d$2').replace(/(\d)\s*\+\s*(\d)/g,'$1plus$2')).split(' ').filter(Boolean);
function near(a,b){
 if(a.length<5||Math.abs(a.length-b.length)>1||/\d/.test(a+b))return false;
 let i=0;
 while(i<a.length&&a[i]===b[i])i++;
 return a.slice(i+Number(a.length>=b.length))===b.slice(i+Number(b.length>=a.length));
}
export function lookup(text,q,fuzzy=false){
 const words=tokens(text);
 return tokens(q).every(t=>words.some(w=>w.includes(t)||fuzzy&&near(t,w)));
}
const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
export function validity(c,p,item,today){
 const [a,b]=item?.dates||p.dates||[c.starts,c.ends];
 if(item&&!item.dates&&p.dates&&(a!==c.starts||b!==c.ends))return ['Dates à vérifier','warn','Page · '+range(a,b)];
 if(!a||!b||a>b||c.starts&&a<c.starts||c.ends&&b>c.ends)return ['Dates à vérifier','warn',''];
 const start=days(today,a),end=days(today,b);
 const weekend=end-start<=2&&[5,6,0].includes(new Date(a).getUTCDay())&&new Date(b).getUTCDay()===0;
 const label=end<0?'Terminée':start>1?'Dès le '+short(a):start===1?'Dès demain':end===0?'Dernier jour':end===1?'Fin demain':'Encore '+(end+1)+' jours';
 return [(!item?.dates&&item?'Catalogue · ':'')+(weekend?'Week-end · ':'')+label,end<0?'past':start>0?'future':end<=1?'warn':'active',
 (item?.dates?'Encart':p.dates?'Page':'Catalogue')+' · '+range(a,b)];
}
export function createPromoLibrary(client,isAdmin,userId){
 let period='En cours',dept='',favorites=false,items=[],recent=[],saved={};
 const storageKey='nethor.promo.v2.'+userId;
 if(userId)try{
  const data=JSON.parse(localStorage.getItem(storageKey));
  if(Array.isArray(data?.recent))recent=data.recent.slice(0,5);
  if(data?.saved&&typeof data.saved==='object')saved=data.saved;
 }catch{}
 function persist(){
  try{if(userId)localStorage.setItem(storageKey,JSON.stringify({recent,saved}));}
  catch{message='Stockage indisponible · sélection temporaire';}
 }
 function remember(){
  if(!q)return;
  recent=[q,...recent.filter(x=>x!==q)].slice(0,5);persist();
 }

 let selectionDay='',catalogs=[],selected='',q='',mode='offers',loading=false,importing=false,message='',error='',observer,disposed=false,request=0;
 const cache=new Map();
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
 function images(scope=root()){
  observer?.disconnect();
  if(!root())return;
  observer=new IntersectionObserver((entries,active)=>{
   if(disposed||observer!==active)return;
   for(const e of entries){
    if(!e.isIntersecting)continue;
    const img=e.target.firstElementChild;active.unobserve(e.target);
    sheet(catalogs[Number(img.closest("[data-cat]").dataset.cat)],Number(img.dataset.sheet)).then(src=>{if(img.isConnected)img.src=src;})
     .catch(()=>{if(img.isConnected)img.alt='Image indisponible';});
   }
  },{rootMargin:'320px'});
  scope.querySelectorAll('img[data-sheet]:not([src])').forEach(img=>observer.observe(img.parentElement));
 }

 let limit=60;
 const bookmarks=new Map();
 const pool=()=>catalogs.filter(c=>catalogStatus(c,selectionDay)===period);
 const tab=(action,label,value,on)=>button(action,esc(label),'data-value="'+esc(value)+'" aria-pressed="'+on+'"');
 function markup(){
  const periods=['Terminé','En cours','À venir'];
  const list=pool();
  const picker=list.length>1?'<select id="np-select" aria-label="Catalogue"><option value="">Tous les catalogues ('+list.length+')</option>'+list.map(c=>'<option value="'+esc(c.id)+'" '+(selected===c.id?'selected':'')+'>'+esc(c.title)+' · '+esc(range(c.starts,c.ends))+'</option>').join('')+'</select>':'';
  return '<div class="np-tabs">'+periods.map((v,i)=>tab('period',['Archives','En cours','À venir'][i],v,period===v)).join('')+'</div>'+
   (catalogs.some(c=>!c.starts||!c.ends)?'<div class="np-strip">'+tab('period','Dates à vérifier','Dates non détectées',period==='Dates non détectées')+'</div>':'')+
   '<div class="np-feedback" role="status">'+esc(error||message||(loading?'Chargement…':''))+'</div>'+
   (list.length?picker+
    '<div class="np-find"><input id="np-search" aria-label="Rechercher dans les promotions" type="search" maxlength="90" autocomplete="off" placeholder="Produit, marque ou page…" value="'+esc(q)+'"><div id="np-recent" hidden></div></div>'+
    '<div id="np-results">'+results()+'</div><dialog class="np-dialog"></dialog>':
    loading||error?'':'<p>Aucun catalogue pour cette période.</p>')+
   '<div class="np-tools">'+(isAdmin?'<label class="np-upload">Importer un PDF<input type="file" id="np-file" accept=".pdf,application/pdf" '+(importing?'disabled':'')+'></label>':'')+button('reload','↻','aria-label="Actualiser les catalogues" '+(loading||importing?'disabled':'') )+'</div>';
 }
 function index(){
  items=[];
  catalogs.forEach((c,cat)=>c.pages.forEach((p,i)=>{
   const add=(item,j)=>items.push({c,cat,p,i,item,key:c.id+':'+i+':'+j,idx:items.length,
    dept:item?department(item.name):'',text:item?item.name+' '+(item.detail||''):p.text});
   add(null,-1);
   p.offers.forEach(add);
  }));
 }
 function badge(row){
  const [label,tone,dates]=validity(row.c,row.p,row.item,selectionDay);
  return '<span class="np-badge '+tone+'" title="'+esc(dates)+'">'+esc(label)+'</span>';
 }
 function star(r){
  return button('star',saved[r.key]?'★':'☆','class="np-star" aria-label="'+(saved[r.key]?'Retirer de ma sélection':'Ajouter à ma sélection')+'" aria-pressed="'+!!saved[r.key]+'" data-num="'+r.idx+'"');
 }
 function check(r){
  return '<label class="np-done"><input type="checkbox" data-done="'+r.idx+'" '+(saved[r.key]===2?'checked':'')+'> Implanté</label>';
 }
 function card(r){
  const {c,cat,p,i,item,idx}=r;
  return '<article data-cat="'+cat+'">'+button(item?'detail':'open',
   '<span class="np-photo">'+preview(p,i,item?.rect)+'</span><span class="np-info">'+badge(r)+
   '<strong>'+esc(item?.name||'Page '+(i+1))+'</strong><small>'+esc(c.title)+(item?' · p. '+(i+1):'')+'</small></span>',
   'class="np-card" data-num="'+idx+'"')+(item?star(r)+(favorites?check(r):''):'')+'</article>';
 }
 function results(){
  const list=pool().filter(c=>!selected||selected===c.id);
  const rows=items.filter(r=>list.includes(r.c));
  const picks=rows.filter(r=>r.item&&saved[r.key]);
  const products=rows.filter(r=>r.item&&(!favorites||saved[r.key]));
  const depts=new Set(products.map(r=>r.dept));
  const filtered=products.filter(r=>!dept||r.dept===dept);
  const page=/^(?:p(?:age)?\.?\s*)?(\d{1,3})$/i.exec(q);
  const direct=page&&rows.some(r=>r.i+1===+page[1]);
  const hits=filtered.filter(r=>!q||lookup(r.text,q));
  const approx=!hits.length&&q&&!direct?filtered.filter(r=>lookup(r.text,q,true)):[];
  const pages=rows.filter(r=>!r.item&&(direct?r.i+1===+page[1]:!q||lookup(r.text,q))&&
   ((!dept&&!favorites)||filtered.some(o=>o.p===r.p)));
  const showPages=mode==='pages'||(direct&&!favorites&&!dept)||(!hits.length&&!approx.length&&pages.length&&!dept&&!favorites);
  const shown=showPages?pages:approx.length?approx:hits;
  const resume=list.length===1&&bookmarks.get(list[0].id);
  const last=resume&&rows.find(r=>!r.item&&r.i===resume);
  const meta=list.length===1?esc(list[0].title)+' · '+esc(range(list[0].starts,list[0].ends)):list.length+' catalogues';
  const progress=picks.filter(r=>saved[r.key]===2).length+' / '+picks.length;
  return '<div class="np-row"><p>'+meta+'</p>'+tab('favorites','★ '+(favorites?progress:'Sélection · '+picks.length),'',favorites)+'</div>'+
   (favorites?'<p>'+progress+' implantés · sélection personnelle sur cet appareil</p>':'')+
   '<div class="np-strip">'+tab('dept','Tous','',!dept)+departments.filter(([d])=>depts.has(d)||dept===d).map(([d])=>tab('dept',d,d,dept===d)).join('')+'</div>'+
   '<div class="np-tabs">'+['offers','list','pages'].map((m,i)=>tab('mode',['Produits','Liste','Catalogue'][i],m,(showPages?'pages':mode)===m)).join('')+'</div>'+
   (showPages&&last&&!q?button('open','Reprendre page '+(last.i+1),'data-num="'+last.idx+'"'):'')+
   '<p role="status">'+(showPages&&mode!=='pages'?'Pages correspondantes · ':!showPages&&approx.length?'Résultats proches · ':'')+shown.length+(showPages?' page':' produit')+(shown.length>1?'s':'')+'</p>'+
   (shown.length?'<div class="np-grid '+(!showPages&&mode==='list'?'np-list':'')+'">'+shown.slice(0,limit).map(card).join('')+'</div>':
    '<p>'+(favorites&&!picks.length?'Touche l’étoile d’un produit pour préparer ta sélection.':'Essaie un nom plus court ou enlève un filtre.')+'</p>'+button('reset','Voir tout'))+
   (shown.length>limit?button('more','Afficher la suite'):'');
 }
 function paint(){
  if(!root()||disposed)return;
  root().innerHTML=markup();images();
 }
 function filter(reset=true){
  if(reset)limit=60;
  const el=root()?.querySelector('#np-results');
  if(el){el.innerHTML=results();images();}
 }
 function modal(r,html,label,detail=false){
  const dialog=root().querySelector('dialog');
  dialog.classList.toggle('np-detail',detail);
  dialog.dataset.cat=r.cat;
  dialog.setAttribute('aria-label',label);
  dialog.innerHTML=html;
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
  images();
  return dialog;
 }
 const close=button('close','×','aria-label="Fermer"');
 function detail(r){
  const {item,c,i,p}=r;
  modal(r,'<div class="np-controls">'+badge(r)+star(r)+close+'</div>'+
   '<h2>'+esc(item.name)+'</h2><p>'+esc([r.dept,validity(c,p,item,selectionDay)[2]].filter(Boolean).join(' · '))+'</p>'+
   '<div class="np-art">'+preview(p,i,item.rect)+'</div><p>'+esc(c.title)+' · Page '+(i+1)+' · Vérifie les conditions sur le visuel original.</p>'+
   (saved[r.key]?check(r):'')+button('open','Voir dans le catalogue','data-num="'+r.idx+'"'),item.name,true);
 }
 function open(r,zoom=false){
  const {p,i,c,idx}=r;
  bookmarks.set(c.id,i);
  const nav=(step,label)=>button('open',step<0?'‹':'›','aria-label="'+label+'" data-num="'+items.find(o=>o.c===c&&!o.item&&o.i===i+step)?.idx+'" '+(!c.pages[i+step]?'disabled':''));
  const dialog=modal(r,'<div class="np-controls">'+nav(-1,'Page précédente')+'<strong>'+(i+1)+' / '+c.pages.length+'</strong>'+nav(1,'Page suivante')+
   button('zoom',zoom?'Réduire':'Zoom +','data-num="'+idx+'" aria-pressed="'+zoom+'"')+close+'</div>'+
   '<div class="np-scroll"><div class="'+(zoom?'np-zoom':'')+'">'+preview(p,i)+'</div></div>',c.title+' · Page '+(i+1));
  const area=dialog.querySelector('.np-scroll');
  let start;
  area.ontouchstart=e=>{start=e.touches.length===1&&!zoom&&(window.visualViewport?.scale||1)<=1?e.touches[0]:null;};
  area.ontouchend=e=>{
   if(!start)return;
   const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY;
   if(Math.abs(dx)>Math.max(55,Math.abs(dy)*1.6))dialog.querySelectorAll('[data-promo=open]')[dx<0?1:0].click();
   start=null;
  };
 }
 function resetSelection(){
  selectionDay=dateInParis();
  period='En cours';selected='';dept='';favorites=false;limit=60;q='';mode='offers';
 }

 async function load(){
  const seq=++request;
  resetSelection();loading=true;error='';paint();
  try{
   const {data,error:err}=await client.from('n2_promo_catalogs').select('id,title,starts,ends,created_at,pages').order('created_at',{ascending:false}).limit(30);
   if(err||!Array.isArray(data))throw Error();
   if(seq!==request||disposed)return;
   catalogs=data.filter(c=>c.pages?.length);
   const first=defaultCatalog(catalogs);
   if(first)catalogs=[first,...catalogs.filter(c=>c!==first)];
   index();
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
  const history=show=>{
   const box=el.querySelector('#np-recent');
   if(!box)return;
   box.hidden=!show||!!q||!recent.length;
   if(!box.hidden&&!box.contains(document.activeElement))box.innerHTML=recent.map(v=>tab('recent',v,v,false)).join('')+button('clear','Effacer');
  };
  el.onfocusin=e=>history(e.target.id==='np-search'||!!e.target.closest('#np-recent'));
  el.onfocusout=e=>{if(!e.relatedTarget?.closest('#np-recent'))history(false);};
  el.oninput=e=>{
   if(e.target.id==='np-search'){q=e.target.value.trim();history(false);filter();}
  };
  el.onkeydown=e=>{
   if(e.target.id==='np-search'&&e.key==='Enter'){remember();e.target.blur();}
  };
  el.onchange=e=>{
   if(e.target.id==='np-select'){selected=e.target.value;dept='';limit=60;paint();}
   if(e.target.id==='np-file')void upload(e.target.files[0]);
   if(e.target.dataset.done!==undefined){
    const r=items[+e.target.dataset.done];
    saved[r.key]=e.target.checked?2:1;persist();filter(false);
   }
  };
  el.onpointerdown=e=>{if(e.target.closest('#np-recent'))e.preventDefault();};
  el.onclick=e=>{
   const b=e.target.closest('[data-promo]');
   if(!b)return;
   const {promo,num,value}=b.dataset,r=items[+num];
   history(false);
   if(promo==='reload'){message='';void load();}
   if(promo==='period'){resetSelection();period=value;paint();}
   if(promo==='close'){el.querySelector('dialog').close();if(mode==='pages')filter(false);}
   if(promo==='detail'){remember();detail(r);}
   if(promo==='open'||promo==='zoom'){remember();open(r,promo==='zoom'&&b.getAttribute('aria-pressed')!=='true');}
   if(promo==='mode'){mode=value;if(mode!=='pages'&&/^(?:p(?:age)?\.?\s*)?\d{1,3}$/i.test(q)){q='';el.querySelector('#np-search').value='';}filter();}
   if(promo==='dept'){dept=value;filter();}
   if(promo==='favorites'){favorites=!favorites;dept='';q='';mode='list';limit=60;paint();}
   if(promo==='reset'){dept='';favorites=false;q='';selected='';mode='offers';limit=60;paint();}
   if(promo==='more'){limit+=60;filter(false);}
   if(promo==='star'){
    if(saved[r.key])delete saved[r.key];else saved[r.key]=1;
    persist();filter(false);
    if(b.closest('dialog'))detail(r);
   }
   if(promo==='recent'){q=value;el.querySelector('#np-search').value=q;filter();}
   if(promo==='clear'){recent=[];persist();}
  };
  images();
 }
 return {html:()=>'<section id="np-library">'+markup()+'</section>',mount,load,
  refreshDay(){if(!disposed&&!loading&&!importing&&selectionDay!==dateInParis())void load();},
  dispose(){disposed=true;observer?.disconnect();cache.clear();}};
}

