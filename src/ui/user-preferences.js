const defaults={start:'home',motion:'system',badge:'show',alerts:'all',resume:'last'};
const alternatives={start:'planning',motion:'reduce',badge:'hide',alerts:'unread',resume:'today'};
const key=id=>'nethor2-preferences-v1:'+id;

export function readPreferences(id){
 const result={...defaults};
 try{
  const saved=id && JSON.parse(localStorage.getItem(key(id)));
  for(const name of Object.keys(defaults)){
   if(saved?.[name]===alternatives[name])result[name]=saved[name];
  }
 }catch{/* Le stockage peut être refusé par le navigateur. */}
 return result;
}

export function savePreference(id,name,value){
 if(!id||!Object.hasOwn(defaults,name)||![defaults[name],alternatives[name]].includes(value))return null;
 const next={...readPreferences(id),[name]:value};
 try{localStorage.setItem(key(id),JSON.stringify(next));return next;}
 catch{return null;}
}
