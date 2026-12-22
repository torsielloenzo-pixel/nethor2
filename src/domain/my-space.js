import {mondayFor,moveDate,personalDay,personalEmployeeIndices} from './personal-overview.js';
import {planningForDisplay} from './planning-visibility.js';

export function periodBounds(month,annual){
 const year=month.slice(0,4);
 const start=annual?year+'-01-01':month+'-01';
 const end=annual?year+'-12-31':moveDate(moveDate(start,31).slice(0,7)+'-01',-1);
 return {start,end};
}

export function personalRows(weeks,profile){
 const result=new Map();
 for(const {week_start:week,data} of weeks){
  const model=planningForDisplay(data);
  const indices=personalEmployeeIndices(model,profile);
  if(!indices.length)continue;
  for(let i=0;i<7;i++){
   const date=moveDate(week,i);
   const rows=indices.map(index=>model.days[date]?.cells?.[index]);
   if(rows.some(row=>!Array.isArray(row)||!row.length||row.length!==(model.slotCount||rows[0].length)))continue;
   const day=personalDay(model,profile,date);
   // Une ligne vide ou indisponible ne prouve pas un repos.
   if(day.kind==='rest'&&!rows.some(row=>row.some(v=>v==='r'||v==='o')))continue;
   if(['work','leave','rest'].includes(day.kind))result.set(date,day);
  }
 }
 return result;
}

const dates=(start,end)=>{
 const days=[];
 for(let d=start;d<=end;d=moveDate(d,1))days.push(d);
 return days;
};
const weekday=date=>new Date(date+'T12:00Z').getUTCDay();
export function spaceStats(rows,today,month,annual){
 const {start,end}=periodBounds(month,annual);
 const weekStart=mondayFor(today);
 const week=dates(weekStart,moveDate(weekStart,6)).map(date=>({date,...rows.get(date)}));
 const period=dates(start,end);
 const known=period.map(date=>rows.get(date)).filter(Boolean);
 const work=known.filter(d=>d.kind==='work');
 const morning=work.filter(d=>d.ranges[0].start<720).length;
 const hours=days=>days.reduce((sum,d)=>sum+(d.hours||0),0);
 const bars=[];
 for(const date of period){
  const key=annual?date.slice(0,7):mondayFor(date);
  if(key!==bars.at(-1)?.key)bars.push({key,first:date,total:0,known:0});
  const bar=bars.at(-1);
  bar.last=date;
  if(rows.has(date)){bar.known++;bar.total+=rows.get(date).hours;}
 }
 const future=dates(moveDate(today,1),moveDate(today,84));
 const kind=date=>rows.get(date)?.kind;
 const off=date=>['rest','leave'].includes(kind(date));
 const nextRest=future.find(d=>kind(d)==='rest');
 const nextLeave=future.find(d=>kind(d)==='leave');
 const weekend=future.find(d=>weekday(d)===6&&off(d)&&off(moveDate(d,1)));
 const resume=future.find(d=>kind(d)==='work'&&off(moveDate(d,-1)));
 const first=[today,...future].find(d=>kind(d)==='work');
 let streak=0;
 if(first)while(streak<84&&kind(moveDate(first,streak))==='work')streak++;
 return {week,weekHours:hours(week),hours:hours(work),known:known.length,length:period.length,
  days:work.length,morning,afternoon:work.length-morning,bars,nextRest,nextLeave,weekend,resume,first,streak,
  rest:known.filter(d=>d.kind==='rest').length,leave:known.filter(d=>d.kind==='leave').length,
  saturday:work.filter(d=>weekday(d.date)===6).length,sunday:work.filter(d=>weekday(d.date)===0).length,
  closing:work.filter(d=>d.ranges.at(-1).end>=(weekday(d.date)===0?780:1230)).length};
}
