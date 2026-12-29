import test from 'node:test';
import assert from 'node:assert/strict';
import {department,lookup,validity,createPromoLibrary} from '../src/ui/promo-library.js';
test('Recherche et rayons',()=>{
 assert.ok(lookup('Coca-Cola 1,5 L','coca 1.5'));
 assert.ok(lookup('2 + 1 gratuit','2+1'));
 assert.ok(lookup('Pâtes','pates'));
 assert.ok(lookup('Nutella','Nutela',true));
 assert.equal(department('Coca-Cola'),'Boissons');
 assert.equal(department('Article inconnu'),'');
});
test('Dates de l’encart, de page et du catalogue',()=>{
 const c={starts:'2026-12-29',ends:'2027-01-03'};
 const dates=['2026-12-30','2026-12-31'];
 assert.match(validity(c,{},{dates},'2026-12-29')[0],/Dès demain/);
 assert.equal(validity(c,{dates},{},'2026-12-29')[0],'Dates à vérifier');
 assert.equal(validity(c,{},{dates},'2026-12-31')[0],'Dernier jour');
 assert.equal(validity(c,{},{dates},'2027-01-01')[0],'Terminée');
 assert.equal(validity({},{},{},'2026-12-29')[0],'Dates à vérifier');
});
test('Périodes, recherche dans deux PDF et sélection personnelle',async t=>{
 const page={text:'Coca et Pâtes',width:600,height:800,offers:[{name:'Coca-Cola',detail:'1,5 L 2 + 1',rect:[0,0,290,300]},{name:'Pâtes',rect:[300,0,290,300]}]};
 const data=['S 53','Fêtes','Été','Futur','Sans date'].map((title,i)=>({id:String(i),title,starts:i===4?null:i===3?'2090-01-01':'2020-01-01',ends:i===2?'2021-01-01':'2095-01-01',pages:[page]}));
 const db={from(){return this},select(){return this},order(){return this},limit(){return {data}}};
 const results={},root={querySelector:s=>s==='#np-results'?results:null,querySelectorAll:()=>[]};
 globalThis.document={querySelector:()=>root};
 globalThis.IntersectionObserver=class{disconnect(){}};
 globalThis.localStorage={getItem:k=>localStorage[k],setItem:(k,v)=>localStorage[k]=v};
 t.after(()=>{for(const k of ['document','IntersectionObserver','localStorage'])delete globalThis[k]});
 const lib=createPromoLibrary(db,false,'enzo');
 await lib.load();lib.mount();
 const count=html=>html.match(/<article /g)?.length||0;
 assert.equal(count(lib.html()),4);
 assert.doesNotMatch(lib.html(),/Importer un PDF/);
 const click=(promo,value,num)=>root.onclick({target:{closest:()=>({dataset:{promo,value,num},closest:()=>null})}});
 root.oninput({target:{id:'np-search',value:'coca 1.5'}});
 assert.equal(count(results.innerHTML),2);
 click('star','',1);click('favorites');
 assert.equal(count(lib.html()),1);
 root.onchange({target:{dataset:{done:'1'},checked:true}});
 assert.match(lib.html(),/1 \/ 1 implantés/);
 for(const v of ['Terminé','À venir','Dates non détectées']){
  click('period',v);assert.equal(count(lib.html()),2);
 }
 lib.dispose();
});
