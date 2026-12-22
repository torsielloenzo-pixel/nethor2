import test from 'node:test';
import assert from 'node:assert/strict';
import {readPreferences,savePreference} from '../src/ui/user-preferences.js';
import {renderSettingsPage} from '../src/ui/settings-security.js';

test('Préférences isolées par compte et conservées après relecture',()=>{
 const store=new Map();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)
 }});
 savePreference('a','start','planning');
 savePreference('a','alerts','unread');
 assert.equal(readPreferences('a').start,'planning');
 assert.equal(readPreferences('a').alerts,'unread');
 assert.equal(readPreferences('b').start,'home');
 assert.equal(savePreference('a','start','accounts'),null);
 assert.equal(savePreference('a','role','admin'),null);
 assert.equal(savePreference(null,'start','planning'),null);
 store.set([...store.keys()][0],'{');
 assert.equal(readPreferences('a').start,'home');
});
test('Stockage refusé, aucun faux succès',()=>{
 Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('refus')}});
 assert.equal(readPreferences('a').motion,'system');
 assert.equal(savePreference('a','motion','reduce'),null);
});
test('Le filtre conserve les alertes et échappe leur contenu',()=>{
 const notifications={enabled:true,items:[{id:1,message:'<img>'},{id:2,read_at:'hier',message:'ancienne'}]};
 const html=renderSettingsPage({view:'notifications',notifications,preferences:{alerts:'unread'}});
 assert.match(html,/&lt;img&gt;/);
 assert.doesNotMatch(html,/ancienne/);
 assert.match(html,/data-pref="badge"/);
 assert.equal(notifications.items.length,2);
 const all=renderSettingsPage({view:'notifications',notifications,mobile:true});
 assert.match(all,/ancienne/);
 assert.match(all,/data-pref="badge"/);
});
test('Une erreur de chargement ne présente aucune ancienne alerte',()=>{
 const html=renderSettingsPage({view:'notifications',notifications:{error:'Indisponible',items:[{id:1,message:'ancienne'}]}});
 assert.match(html,/Indisponible/);
 assert.doesNotMatch(html,/ancienne/);
});
test('Reprise mobile uniquement et repli sur la semaine si année indisponible',()=>{
 const html=renderSettingsPage({view:'planning',preferredView:'year',allowYear:false});
 assert.doesNotMatch(html,/data-pref="resume"/);
 assert.match(html,/aria-pressed="true" data-action="settings-planning-view" data-settings-choice="week"/);
 assert.match(renderSettingsPage({view:'planning',mobile:true}),/data-pref="resume"/);
});
