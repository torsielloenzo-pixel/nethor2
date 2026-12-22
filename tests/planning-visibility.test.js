import test from 'node:test';
import assert from 'node:assert/strict';
import {hiddenPlanningName,planningForDisplay} from '../src/domain/planning-visibility.js';
import {renderMobilePlanning} from '../src/ui/planning-mobile.js';
import {renderDesktopPlanningAgenda} from '../src/ui/planning-desktop-agenda.js';

const week='2026-12-21';
const employees=['Alex','Manuel','Camille'].map(name=>({name}));
const days=Object.fromEntries(Array.from({length:7},(_,i)=>['2026-12-'+(21+i),{
 cells:employees.map((_,j)=>Array.from({length:58},(_,s)=>s<4*(j+1)?'g':null))
}]));
const raw={employees,days,weekStart:week,startTime:6,slotMinutes:15};

test('Masquage exact, même sans les profils ou avec un compte actif',()=>{
 assert.ok(hiddenPlanningName(' MANUEL '));
 for(const name of ['Manuela','Emmanuel','Manuel L'])assert.ok(!hiddenPlanningName(name));
 assert.equal(planningForDisplay(raw,[{planning_name:'Manuel',account_enabled:true}]).employees.length,2);
 assert.deepEqual(planningForDisplay(raw,[{planning_name:'Alex',account_enabled:false}]).employees,[employees[2]]);
});

test('Les sept jours conservent les bons horaires et la source reste intacte',()=>{
 const initial=structuredClone(raw);
 const visible=planningForDisplay(raw);
 assert.deepEqual(visible.employees,[employees[0],employees[2]]);
 for(const [date,day] of Object.entries(visible.days)){
  assert.deepEqual(day.cells,[days[date].cells[0],days[date].cells[2]]);
 }
 assert.deepEqual(raw,initial);
 assert.equal(planningForDisplay(visible),visible);
});

for(const view of ['day','week'])test('Planning mobile et ordinateur sans ligne masquée · '+view,()=>{
 const model=planningForDisplay(raw);
 const people=model.employees.map(({name},i)=>({name,total:7*(2*i+1),days:Object.values(model.days).map(day=>({
  cells:day.cells[i],ranges:[{startMinutes:360,endMinutes:420+i*120}]
 }))}));
 const mobile=renderMobilePlanning({model,weekStart:week,selectedDay:week,view,profiles:[],currentProfile:{planning_name:'Manuel'}});
 const desktop=renderDesktopPlanningAgenda({model,people,week,day:week,view,renderPerson:p=>p.name,formatHours:n=>n+' h'});
 for(const html of [mobile,desktop]){
  assert.doesNotMatch(html,/Manuel/i);
  assert.match(html,/Camille/);
  assert.match(html,/Alex/);
 }
});
