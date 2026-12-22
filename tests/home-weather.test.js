import test from 'node:test';
import assert from 'node:assert/strict';
import {sky,forecast} from '../src/ui/home-weather.js';

test('La carte distingue les précipitations, les nuages et la nuit',()=>{
 for(const [code,kind] of Object.entries({clearsky_day:'sun',fair_night:'night',partlycloudy_day:'mixed',cloudy:'cloud',fog:'mist',heavyrainshowers_day:'rain',sleet:'snow',lightrainandthunder:'storm',unknown:''})){
  assert.equal(sky(code),kind);
 }
});

test('À minuit à Paris, la prévision horaire prime sur celle à six heures',()=>{
 const time=Date.parse('2026-07-01T22:00Z');
 const rows=[{time,1:'rain',6:'cloud'}];
 assert.equal(forecast(rows,'2026-07-02',time+1000),'rain');
 assert.equal(forecast(rows,'2026-07-01',time+1000),'');
 assert.equal(forecast(rows,'2026-07-02',time+3600000),'cloud');
 assert.equal(forecast(rows,'2026-07-02',time+21600000),'');
});

test('La tendance de journée exclut la nuit, même au changement d’heure',()=>{
 const time=Date.parse('2026-03-29T00:00Z');
 const rows=['night','sun','rain','night'].map((kind,i)=>({time:time+i*21600000,6:kind}));
 assert.equal(forecast(rows,'2026-03-29',time-86400000),'sun');
 assert.equal(forecast([],'2026-03-29',time),'');
});
