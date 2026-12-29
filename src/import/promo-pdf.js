// Ne pas réinterpréter un prix de lot ou un avantage carte en prix de caisse.
// Les encarts sont des vues de l'image de la page, avec leurs étiquettes d'origine.
const cdn='https://cdn.jsdelivr.net/npm/pdfjs-dist@5.4.624/';
const months='janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre'.split(' ');
export const normalizePromo=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/œ/g,'oe').replace(/æ/g,'ae').replace(/[^a-z0-9]+/g,' ').trim();
export function promoDates(text){
 const parts=normalizePromo(text).match(/\bdu (?:[a-z]+ )?(\d{1,2})(?:er)? (?:([a-z]+) )?(?:(20\d\d) )?au (?:[a-z]+ )?(\d{1,2}) ([a-z]+) (20\d\d)\b/);
 if(!parts)return null;
 const [,d,m,startYear,e,n,y]=parts;
 const a=months.indexOf(m||n),b=months.indexOf(n);
 if(a<0||b<0||(startYear&&+startYear!==+y-(a>b?1:0)))return null;
 const first=new Date(Date.UTC(+y-(a>b?1:0),a,+d)),last=new Date(Date.UTC(+y,b,+e));
 if(first.getUTCDate()!==+d||last.getUTCDate()!==+e||last<first||last-first>100*86400000)return null;
 return [first,last].map(t=>t.toISOString().slice(0,10));
}
function blocks(ctx){
 const {width:w,height:h}=ctx.canvas;
 const pixels=ctx.getImageData(0,0,w,h).data;
 const white=new Uint8Array(w*h);
 for(let i=0;i<white.length;i++)white[i]=pixels[4*i]>218&&pixels[4*i+1]>218&&pixels[4*i+2]>218?1:0;
 // Find unbroken white borders, then subdivide along full internal separators.
 function lines(vertical,from,to,start,end,threshold){
  const found=[];
  for(let n=Math.ceil(from);n<to;n++){
   let total=0;
   for(let j=Math.ceil(start);j<end;j++)total+=white[vertical?j*w+n:n*w+j];
   if(total/(end-start)<threshold)continue;
   if(found.length&&found.at(-1)[1]===n-1)found.at(-1)[1]=n;
   else found.push([n,n]);
  }
  return found.filter(([a,b])=>b-a<13).map(([a,b])=>Math.round((a+b)/2));
 }
 const left=lines(true,0,w*.13,h*.08,h*.8,.89).at(-1);
 const right=lines(true,w*.87,w,h*.08,h*.8,.89)[0];
 if(!left||!right)return [];
 const top=lines(false,0,h*.12,left,right,.94)[0];
 const bottom=lines(false,h*.75,h*.92,left,right,.97).sort((a,b)=>Math.abs(a-h*.89)-Math.abs(b-h*.89))[0];
 if(!top||!bottom)return [];
 const out=[];
 function split(x,y,r,b){
  const row=lines(false,y+230,b-230,x+2,r-2,.945)[0];
  if(row){split(x,y,r,row);split(x,row,r,b);return;}
  const col=lines(true,x+215,r-215,y+2,b-2,.945)[0];
  if(col){split(x,y,col,b);split(col,y,r,b);return;}
  out.push([x,y,r-x,b-y]);
 }
 split(left,top,right,bottom);
 return out;
}
function indexPage(ctx,items){
 const clean=s=>s.replace(/\s+/g,' ').trim();
 const text=clean(items.map(t=>t.str).join(' ')).slice(0,12000);
 const offers=[];
 for(const rect of blocks(ctx)){
  const [x,y,w,h]=rect;
  const words=items.filter(t=>t.x>=x&&t.x<x+w&&t.y>=y&&t.y<y+h);
  const title=words.filter(t=>t.title);
  if(!title.length||!words.some(t=>t.str.includes('€')))continue;
  // Never attach a single product name to a multi-product panel.
  if(Math.max(...title.map(t=>t.x))-Math.min(...title.map(t=>t.x))>125||
     Math.max(...title.map(t=>t.y))-Math.min(...title.map(t=>t.y))>165)continue;
  const name=clean([...new Set(title.map(t=>t.str.trim()))].join(' ')).replace(/\([a-z]\)|[§Ω∏#]/g,'').trim();
  if(name.length<3||name.length>150||h<230||w<215)continue;
  // Un encart presque blanc peut n’être qu'une légende d'une photo commune.
  const rgb=ctx.getImageData(x,y,w,h).data;
  let colour=0;
  for(let i=0;i<rgb.length;i+=40)if(Math.min(rgb[i],rgb[i+1],rgb[i+2])<195)colour++;
  if(colour*40<rgb.length*.32)continue;
  const detail=clean(words.map(t=>t.str).join(" ")).slice(0,2000);
  offers.push({name,rect,detail,dates:promoDates(detail)});
 }
 return {text,offers,dates:promoDates(text),width:ctx.canvas.width,height:ctx.canvas.height};
}
export async function importPromoPdf(file,progress=()=>{}){
 if(!file.size||file.size>50*1024*1024)throw Error('Choisis un PDF de moins de 50 Mo.');
 const bytes=await file.arrayBuffer();
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 const id=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
 const pdf=await import(cdn+'legacy/build/pdf.min.mjs');
 pdf.GlobalWorkerOptions.workerSrc=cdn+'legacy/build/pdf.worker.min.mjs';
 const task=pdf.getDocument({data:bytes,isEvalSupported:false,enableXfa:false,wasmUrl:cdn+'wasm/',stopAtErrors:true});
 const pages=[],images=[];
 let dates=null;
 try{
  const doc=await task.promise;
  if(doc.numPages>100)throw Error('Ce catalogue dépasse 100 pages.');
  for(let i=1;i<=doc.numPages;i++){
   progress(i,doc.numPages);
   const p=await doc.getPage(i);
   const base=p.getViewport({scale:1});
   const scale=Math.min(1005/base.width,1900/base.height);
   const viewport=p.getViewport({scale});
   const canvas=document.createElement('canvas');
   canvas.width=Math.round(viewport.width);canvas.height=Math.round(viewport.height);
   const ctx=canvas.getContext('2d',{willReadFrequently:true});
   await p.render({canvasContext:ctx,viewport}).promise;
   const content=await p.getTextContent();
   const items=content.items.filter(t=>t.height>=3&&t.str.trim()).map(t=>{
    const [x,y]=viewport.convertToViewportPoint(t.transform[4],t.transform[5]);
    const font=p.commonObjs.has(t.fontName)?p.commonObjs.get(t.fontName)?.name:'';
    return {str:t.str,x,y,title:/BdCnO/.test(font)};
   });
   if(i===1)dates=promoDates(items.filter(t=>t.y<canvas.height*.2).sort((a,b)=>a.y-b.y).map(t=>t.str).join(' '));
   const page=indexPage(ctx,items);
   if(i===1)page.dates=dates;
   let image=canvas.toDataURL('image/webp',.76);
   if(!image.startsWith('data:image/webp;'))image=canvas.toDataURL('image/jpeg',.84);
   if(!/^data:image\/(webp|jpeg);base64,/.test(image)||image.length>1500000||image.length<1500)throw Error('Image de la page '+i+' illisible ou trop volumineuse.');
   pages.push(page);images.push(image);
   canvas.width=0;p.cleanup();
  }
  return {id,title:file.name.replace(/\.pdf$/i,'').trim().slice(0,100)||"Catalogue",starts:dates?.[0]||null,ends:dates?.[1]||null,pages,images};
 }finally{await task.destroy();}
}

