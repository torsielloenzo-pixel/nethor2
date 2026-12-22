import {normalizeName} from './employee-linker.js';

// Masquage d'affichage indépendant de l'état du compte et des imports Excel.
export const hiddenPlanningName=name=>normalizeName(name)==='manuel';

export function planningForDisplay(source,profiles=[]){
  if(!source||!Array.isArray(source.employees)||!source.days)return null;
  const disabled=new Set();
  for(const p of profiles){
    if(p.account_enabled!==false)continue;
    for(const name of [p.planning_name,p.display_name,...(p.planning_aliases||[])]){
      if(name)disabled.add(normalizeName(name));
    }
  }
  // Conserver les indices source pour chaque journée, sans modifier le brouillon.
  const keep=[];
  source.employees.forEach(({name},i)=>{
    if(!hiddenPlanningName(name)&&!disabled.has(normalizeName(name)))keep.push(i);
  });
  if(keep.length===source.employees.length)return source;
  const days=Object.fromEntries(Object.entries(source.days).map(([date,day])=>
    [date,{...day,cells:keep.map(i=>day.cells?.[i])}]));
  return {...source,employees:keep.map(i=>source.employees[i]),days};
}
