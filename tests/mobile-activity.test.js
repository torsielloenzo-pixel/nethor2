import test from 'node:test';
import assert from 'node:assert/strict';
import {plannedActivity,personalOverview} from '../src/domain/personal-overview.js';
import {sharedRanges,renderMobilePlanning} from '../src/ui/planning-mobile.js';
const date='2026-12-14';
const day={date,kind:'work',ranges:[{start:360,end:480},{start:600,end:660}]};
const at=time=>plannedActivity(day,new Date(date+'T'+time+':00+01:00'));
test('Heure de Paris et coupure exclue de la progression',()=>{
 assert.equal(at('05:30').minutes,30);
 assert.equal(at('06:00').phase,'during');
 assert.deepEqual(at('08:00'),{phase:'break',minutes:120,elapsed:120,total:180});
 assert.equal(at('09:30').elapsed,120);
 assert.equal(at('10:30').elapsed,150);
 assert.equal(at('11:00').phase,'done');
});
test('Pas de compteur hors date ou sans horaire vérifiable',()=>{
 const now=new Date('2026-12-14T23:30:00Z');
 assert.equal(plannedActivity(day,now),null);
 for(const kind of ['rest','leave','unknown','unlinked'])assert.equal(plannedActivity({...day,kind},new Date(date)),null);
 assert.equal(plannedActivity({...day,ranges:[{start:500,end:480}]},new Date(date)),null);
});
test('Les alias ne doublent pas les minutes et deux créneaux contigus ne se chevauchent pas',()=>{
 assert.deepEqual(sharedRanges([...day.ranges,...day.ranges],[{start:420,end:630}]),[{start:420,end:480},{start:600,end:630}]);
 assert.deepEqual(sharedRanges(day.ranges,[{start:480,end:600}]),[]);
});
const model={employees:['A','Alias','C','D','E'].map(name=>({name})),days:{[date]:{cells:[['g','',''],['','b',''],['g','g','g'],['','','g'],['g','g','g']]}}};
const profile={planning_name:'A',planning_aliases:['Alias'],display_name:'D'};
const render=currentProfile=>renderMobilePlanning({model,currentProfile,profiles:[{planning_name:'E',account_enabled:false}],weekStart:date,selectedDay:date,view:'day',filter:'shared'});
test('Avec moi réunit les alias, respecte les exclusions et masque les contacts sans durée commune',()=>{
 const html=render(profile);
 assert.match(html,/Avec moi \(1\)/);
 assert.match(html,/En commun · 06:00–06:30/);
 assert.doesNotMatch(html,/>D<|>E</);
 assert.doesNotMatch(render({planning_name:'Absent'}),/Avec moi|En commun/);
});
test('Prochain jour connu au-delà de sept jours',()=>{
 const data=personalOverview([{week_start:date,data:model}],profile,[],'2026-12-04');
 assert.equal(data.nextWork.date,date);
 assert.equal(data.days.length,7);
});
