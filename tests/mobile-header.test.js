import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const js=read('src/ui/live.js');
const css=read('mobile.css');
const index=read('index.html');
const shell=js.slice(js.indexOf('function renderShell(){'),js.indexOf('async function signOut(){'));

test('entête mobile : menu SVG puis logo officiel puis NETHOR et page',()=>{
  const menu=shell.indexOf('id="mobileMenu"');
  const logo=shell.indexOf('class="nethor-header-logo" src="./assets/icon.svg"');
  const title=shell.indexOf('class="nethor-mobile-titles"');
  assert.ok(menu>0&&logo>menu&&title>logo);
  assert.match(shell,/aria-controls="sidebar" aria-expanded="false"/);
  assert.match(shell,/id="mobileMenu"[^>]*><svg aria-hidden="true"[^>]*><path d="M3 6h18M3 12h13M3 18h18"/);
  assert.match(shell,/<strong>NETHOR<\/strong><span id="mobileCurrentPage">Accueil<\/span>/);
});

test('nom de page lié à la navigation : affiché dynamiquement dans l’entête',()=>{
  assert.match(js,/const MOBILE_PAGE_TITLES=\{home:'Accueil',planning:'Planning'/);
  for(const label of ["Mon espace","NethorSync","Importer","Équipe","Historique","Paramètres"]){
    assert.ok(js.includes("'"+label+"'"),label);
  }
  assert.match(js,/ROOT\.querySelector\('#mobileCurrentPage'\)\.textContent=MOBILE_PAGE_TITLES\[state\.page\]/);
});

test('bleu du fond identique au logo, contrastes, et desktop non touché',()=>{
  const logo=read('assets/icon.svg');
  assert.match(logo,/fill="#101f3e"/);
  assert.match(css,/ENTETE MOBILE NETHOR/);
  assert.match(css,/@media\(max-width:760px\)\{\s*#app \.topbar\{/);
  assert.match(css,/#app \.topbar\{\s*background:#101f3e;/);
  assert.match(css,/#app \.topbar \.nethor-desktop-titles\{display:none\}/);
  assert.match(css,/#app \.topbar \.top-actions\{display:none\}/);
  assert.match(css,/\.nethor-mobile-titles\{display:none\}/);
});

test('PWA iOS : fond continu dans la zone de statut et cache renouvelé',()=>{
  assert.match(index,/apple-mobile-web-app-status-bar-style" content="black-translucent"/);
  assert.match(read('sw.js'),/const CACHE_NAME='nethor-[^']+-v\d+'/);
  assert.match(read('sw.js'),/src\/ui\/live\.js/);
  assert.match(read('sw.js'),/mobile\.css/);
});

test('la touche sur le symbole SVG ouvre réellement le tiroir mobile, sans collision',()=>{
  assert.match(js,/const menuButton=event\.target\.closest\('#mobileMenu'\)/);
  assert.match(js,/menuButton\.setAttribute\('aria-expanded','true'\)/);
  assert.match(js,/event\.target\.closest\('#sidebarBackdrop,.drawer-close'\)/);
  assert.match(shell,/class="drawer-close" aria-label="Fermer la navigation"/);
  assert.match(js,/drawer\.querySelector\('\.drawer-close'\)\.focus/);
  assert.match(js,/querySelector\('#mobileMenu'\)\?\.focus/);
  assert.match(js,/setAttribute\('aria-expanded','false'\)/);
  assert.match(js,/drawer\.classList\.add\('open'\)/);
  assert.match(js,/el=>el\.inert=true/);
  assert.match(js,/el=>el\.inert=false/);
  assert.match(css,/#app\.menu-open \.app\{overflow:visible!important\}/);
  assert.match(css,/#app\.menu-open #sidebar\{position:fixed;z-index:1001/);
  assert.match(css,/#app\.menu-open \.mobile-drawer-backdrop\{position:fixed;inset:0;z-index:1000/);
});
