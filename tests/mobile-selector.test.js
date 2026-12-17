import test from 'node:test';
import assert from 'node:assert/strict';
import {renderMobilePlanning} from '../src/ui/planning-mobile.js';
const weekStart='2026-12-14';
const opts={weekStart,selectedDay:weekStart,view:'week',now:new Date('2026-12-14T08:00Z'),
 currentProfile:{planning_name:'A',planning_aliases:['B']},
 model:{employees:[{name:'A'},{name:'B'}],days:{
  [weekStart]:{cells:[['g','g','','b'],['g','g']]},
  '2026-12-15':{cells:[['r'],['o']]},
  '2026-12-16':{cells:[['y'],[]]}
 }}};
test('Fusion des alias, coupures, repos et congés',()=>{
 const html=renderMobilePlanning(opts);
 assert.equal(html.match(/data-mobile-planning-day=/g).length,7);
 assert.match(html,/data-mark="split"/);
 assert.match(html,/data-mark="leave"/);
 assert.match(html,/Semaine · 0,75 h/);
 assert.match(html,/Repos mar. 15/);
 assert.doesNotMatch(html,/calendar-subscribe|year-view/);
});
test('Compte sans profil lié et options autorisées',()=>{
 const html=renderMobilePlanning({...opts,currentProfile:null,allowYear:true,calendarSubscriptionEnabled:true});
 assert.doesNotMatch(html,/pm-focus|data-mark="split"/);
 assert.match(html,/calendar-subscribe/);
 assert.match(html,/year-view/);
});
test('Semaine vide et mode hors connexion',()=>{
 const html=renderMobilePlanning({...opts,model:null,isOnline:false});
 assert.match(html,/Aucun planning publié/);
 assert.match(html,/data-action="next" disabled/);
 assert.doesNotMatch(html,/pm-focus/);
});
test('Jour de la nouvelle année dans une semaine à cheval',()=>{
 const html=renderMobilePlanning({...opts,view:'day',weekStart:'2026-12-28',selectedDay:'2027-01-01'});
 assert.match(html,/janvier<\/span> <em>2027/);
 assert.match(html,/data-mobile-planning-day="2027-01-01" aria-pressed="true"/);
});
