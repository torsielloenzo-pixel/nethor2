// Le Thor, Vaucluse. Only the fixed town coordinates leave the device.
const url='https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=43.9277&lon=4.9930';
const paris=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
const hour=3600000;
function localTime(time){
 const {year,month,day,hour}=Object.fromEntries(paris.formatToParts(time).map(p=>[p.type,p.value]));
 return {date:year+'-'+month+'-'+day,hour:Number(hour)};
}

export function sky(code){
 if(typeof code!=='string')return '';
 if(code.includes('thunder'))return 'storm';
 if(/snow|sleet/.test(code))return 'snow';
 if(code.includes('rain'))return 'rain';
 if(code==='fog')return 'mist';
 if(code==='cloudy')return 'cloud';
 if(/^(clearsky|fair|partlycloudy)_night$/.test(code))return 'night';
 if(code==='partlycloudy_day')return 'mixed';
 if(/^(clearsky|fair)_day$/.test(code))return 'sun';
 return '';
}

export function forecast(series,date,now){
 // Sample each hour so the switch from hourly to six-hour forecasts
 // neither double counts overlapping periods nor skips a local day.
 const today=localTime(now).date;
 if(!date||date<today)return '';
 const counts=new Map();
 for(let i=0;i<(date===today?1:24*8);i++){
  const t=now+i*hour;
  if(date!==today){
   const local=localTime(t);
   if(local.date!==date||local.hour<9||local.hour>=18)continue;
  }
  for(const hours of [1,6]){
   const row=series.find(r=>r.time<=t&&t<r.time+hours*hour&&r[hours]);
   if(!row)continue;
   const kind=row[hours];
   counts.set(kind,(counts.get(kind)||0)+1);
   break;
  }
 }
 return [...counts].sort((a,b)=>b[1]-a[1])[0]?.[0]||'';
}

let series=[],refreshAt=0,pending,timer;
function paint(){
 const card=document.querySelector('.n2h-today[data-sky-date]');
 if(!card||document.hidden)return;
 const now=Date.now();
 const kind=forecast(series,card.dataset.skyDate,now);
 if(kind)card.dataset.sky=kind;
 else delete card.dataset.sky;
 clearTimeout(timer);
 if(pending)return;
 if(now<refreshAt){
  timer=setTimeout(paint,Math.max(1000,Math.min(hour-now%hour,refreshAt-now)));
  return;
 }
 refreshAt=now+5*60000;
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),8000);
 pending=fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal})
  .then(async response=>{
   if(!response.ok)throw Error('Weather unavailable');
   const data=await response.json();
   const rows=data.properties.timeseries.map(({time,data})=>({
    time:Date.parse(time),1:sky(data.next_1_hours?.summary?.symbol_code),6:sky(data.next_6_hours?.summary?.symbol_code)
   }));
   if(!rows.length)throw Error('No forecast');
   series=rows;
   refreshAt=Math.max(now+hour,Date.parse(response.headers.get('expires'))||0);
  })
  .catch(()=>{series=[];})
  .finally(()=>{clearTimeout(timeout);pending=null;paint();});
}
if(typeof document!=='undefined'){
 document.addEventListener('visibilitychange',paint);
 window.addEventListener('pageshow',paint);
}
export {paint};
