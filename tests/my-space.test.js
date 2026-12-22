import test from 'node:test';
import assert from 'node:assert/strict';
import {personalRows,spaceStats,periodBounds} from '../src/domain/my-space.js';
import {renderMySpace} from '../src/ui/my-space.js';
import {moveDate} from '../src/domain/personal-overview.js';

const today='2026-12-28',month='2026-12';
const profile={planning_name:'Alex',planning_aliases:['Alex B'],contract_hours:35};
const work=(start,end)=>Array.from({length:58},(_,i)=>i>=start&&i<end?'g':null);
const rest=Array(58).fill('r'),leave=Array(58).fill('y');
function fixture(){
 const week=[[work(0,20),work(4,24)],[work(34,58),rest],[rest,rest],[work(0,24),rest],[rest,rest],[rest,rest],[leave,leave]];
 return {week_start:today,data:{employees:[{name:'Alex'},{name:'Alex B'}],
  days:Object.fromEntries(week.map((cells,i)=>[moveDate(today,i),{cells}]))}};
}
test('Deux alias ne doublent ni les jours ni les heures communes',()=>{
 const rows=personalRows([fixture()],profile);
 const s=spaceStats(rows,today,month,false);
 assert.equal(s.weekHours,18);
 assert.equal(s.days,3);
 assert.equal(s.morning,2);
 assert.equal(s.afternoon,1);
 assert.equal(s.closing,1);
 assert.equal(s.streak,2);
 assert.equal(s.resume,'2026-12-31');
 assert.equal(s.nextRest,'2026-12-30');
 assert.equal(s.nextLeave,'2027-01-03');
 assert.equal(s.weekend,'2027-01-02');
 assert.equal(s.known,4);
 assert.equal(s.leave,0);
 assert.equal(s.rest,1);
 assert.equal(s.bars.at(-1).total,18);
 assert.equal(s.bars.reduce((sum,b)=>sum+b.total,0),s.hours);
 assert.match(renderMySpace({rows,today,month,annual:false},profile),/Contrat de 35 h/);
});
test('Période annuelle et semaine à cheval sur le 1er janvier',()=>{
 const rows=personalRows([fixture()],profile);
 const s=spaceStats(rows,today,'2027-01',true);
 assert.equal(s.known,3);
 assert.equal(s.rest,2);
 assert.equal(s.leave,1);
 assert.equal(s.hours,0);
 assert.equal(s.bars.length,12);
 assert.equal(periodBounds('2028-02',false).end,'2028-02-29');
 assert.equal(periodBounds('2028-12',false).end,'2028-12-31');
});
test('Planning incomplet, ligne vide, compte sans association et utilisateur masqué',()=>{
 const w=fixture();
 w.data.days[today].cells=[work(0,0),work(0,0)];
 delete w.data.days['2027-01-03'];
 const rows=personalRows([w],profile);
 const s=spaceStats(rows,today,month,false);
 assert.equal(s.known,3);
 assert.equal(s.weekend,undefined);
 assert.equal(s.rest,1);
 assert.doesNotMatch(renderMySpace({rows,today,month,annual:false},profile),/Contrat de/);
 assert.equal(personalRows([w],{display_name:'Autre'}).size,0);
 w.data.employees[0].name='Manuel';
 assert.equal(personalRows([w],{display_name:'Manuel'}).size,0);
});
test('Dimanche à 13 h et reprise après plusieurs jours de repos',()=>{
 const w=fixture();
 w.data.days['2027-01-03'].cells=[work(0,28),rest];
 const s=spaceStats(personalRows([w],profile),today,'2027-01',false);
 assert.equal(s.sunday,1);
 assert.equal(s.closing,1);
 assert.equal(s.weekend,undefined);
});
