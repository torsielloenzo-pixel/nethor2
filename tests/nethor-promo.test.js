import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {canNavigate} from '../src/ui/team-access.js';
import {renderNethorPromo} from '../src/ui/nethor-promo.js';

test('Lecture mobile pour tous, administration sur ordinateur',()=>{
  assert.equal(canNavigate('promo',{role:'admin'},false),true);
  assert.equal(canNavigate('promo',{role:'admin'},true),true);
  for(const role of ['role_point-de-vente','responsable','employe','lecture_seule',undefined]){
    assert.equal(canNavigate('promo',{role},false),false,role);
    assert.equal(canNavigate('promo',{role},true),Boolean(role),role);
  }
  assert.equal(canNavigate('promo',null,false),false);
});

test('Interface moderne et prudente avant la première collecte',()=>{
  const html=renderNethorPromo();
  assert.match(html,/Les prospectus, au même endroit/);
  assert.match(html,/En attente de première collecte/);
  assert.match(html,/Actualiser les résultats/);
  assert.match(html,/Préparation des rayons/);
  assert.match(html,/Ces fonctions ne sont pas encore activées/);
  assert.doesNotMatch(html,/Module en préparation/);
});

test('Catalogue confirmé : lien officiel uniquement, sans injection HTML',()=>{
  const html=renderNethorPromo({data:{
    collected_at:'2026-11-12T07:00:00+01:00',checked_on:'2026-11-12',
    window_start:'2026-11-09',window_end:'2026-11-22',status:'ok',
    catalogs:[
      {title:'TEMPS FORT <script>alert(1)</script>',category:'weekly',
       url:'https://www.netto.fr/prospectus/temps-fort-novembre-S46',
       start_date:'2026-11-10',end_date:'2026-11-16'},
      {title:'Thématique',category:'thematic',
       url:'https://www.netto.fr/prospectus/jouets-noel',
       start_date:'2026-11-03',end_date:'2026-11-30'},
      {title:'URL malveillante',category:'weekly',
       url:'https://example.org/prospectus/hack',
       start_date:'2026-11-10',end_date:'2026-11-16'}
    ]}});
  assert.match(html,/2<\/strong>/);
  assert.match(html,/Cette semaine/);
  assert.match(html,/Opérations thématiques/);
  assert.match(html,/TEMPS FORT &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html,/<script>alert\(1\)<\/script>/);
  assert.doesNotMatch(html,/example\.org/);
  assert.match(html,/https:\/\/www\.netto\.fr\/prospectus\/jouets-noel/);
});

test('Navigation nommée seulement Promotions, accès et collecte réservés sur desktop',()=>{
  const js=readFileSync(new URL('../src/ui/live.js',import.meta.url),'utf8');
  assert.match(js,/promo:'Promotions'/);
  assert.match(js,/key==='promo'&&state\.profile\?\.role==='admin'/);
  assert.match(js,/const promoNav=ROOT\.querySelector\('\[data-nav="promo"\]'\)/);
  assert.match(js,/canNavigate\('promo',state\.profile,smallScreen\(\)\)/);
  assert.match(js,/promoNav\.hidden=!permitted/);
  assert.match(js,/promoNav\.style\.display=permitted\?'':'none'/);
  assert.match(js,/promo:pagePromo/);
  assert.match(js,/function pagePromo\(\)/);
  assert.match(js,/function loadPromoCatalogs\(\)/);
  assert.match(js,/promoCatalogState\.data=data/);
  const ui=readFileSync(new URL('../src/ui/nethor-promo.js',import.meta.url),'utf8');
  assert.match(ui,/data-action="promo-refresh"/);
});

test('Collecte planifiée et catalogue exposé dans la publication PWA',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/preview-pages.yml',import.meta.url),'utf8');
  const sw=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.match(workflow,/schedule:/);
  assert.match(workflow,/collect-netto-promotions\.py --output _site\/data\/netto-catalogues\.json/);
  assert.match(workflow,/nethor-promotions\.css/);
  assert.match(html,/nethor-promotions\.css/);
  assert.match(sw,/nethor-promotions\.css/);
});

import {promoDates,importPromoPdf} from '../src/import/promo-pdf.js';
import {catalogStatus,searchCatalog,defaultCatalog} from '../src/ui/promo-library.js';
test('Dates des catalogues, fin inclusive et passage de décembre à janvier',()=>{
 assert.deepEqual(promoDates('Du mardi 22 au jeudi 31 décembre 2026'),['2026-12-22','2026-12-31']);
 assert.deepEqual(promoDates('DU MARDI 29 DÉCEMBRE 2026 AU LUNDI 11 JANVIER 2027(a)'),['2026-12-29','2027-01-11']);
 assert.deepEqual(promoDates('du 29 décembre au 5 janvier 2027'),['2026-12-29','2027-01-05']);
 assert.equal(promoDates('du 31 au 31 février 2026'),null);
 assert.equal(catalogStatus({starts:'2026-12-22',ends:'2026-12-31'},'2026-12-31'),'En cours');
});
test('Recherche dans les encarts et les pages sans découpage',()=>{
 const pages=[{text:'Œufs',offers:[]},{text:'Saumon fumé',offers:[{name:'Saumon fumé'}]}];
 assert.equal(searchCatalog(pages,'fume saumon').offers[0].i,1);
 assert.deepEqual(searchCatalog(pages,'oeufs'),{offers:[],sheets:[{i:0}]});
 assert.deepEqual(searchCatalog(pages,'2').sheets,[{i:1}]);
});
test('Bloque les fichiers vides ou trop volumineux avant lecture',async()=>{
 for(const size of [0,52428801])await assert.rejects(importPromoPdf({size}),/Choisis un PDF/);
});
test('La semaine en cours reste prioritaire sur le Blanc et les imports futurs',()=>{
 const s52={id:'a',title:'Netto-S52',starts:'2026-12-22',ends:'2026-12-31'};
 const next={id:'b',title:'Netto-S53-S01',starts:'2026-12-29',ends:'2027-01-11'};
 const white={...next,id:'c',title:'Netto-S52-Blanc'};
 for(const list of [[white,next,s52],[s52,next,white]]){
  assert.equal(defaultCatalog(list,'2026-12-28'),s52);
  assert.equal(defaultCatalog(list,'2026-12-29'),next);
  assert.equal(defaultCatalog(list,'2027-01-11'),next);
  assert.equal(defaultCatalog(list,'2027-01-12'),undefined);
 }
 assert.equal(defaultCatalog([white],'2027-01-04'),white);
 assert.equal(defaultCatalog([{},next],'2026-12-23'),undefined);
});
