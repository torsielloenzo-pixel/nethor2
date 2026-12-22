import {spaceStats} from '../domain/my-space.js';
import {moveDate} from '../domain/personal-overview.js';

function hours(n){
 const minutes=Math.round(n*60);
 return Math.floor(minutes/60)+' h'+(minutes%60?' '+String(minutes%60).padStart(2,'0'):'');
}
const label=(date,opts={weekday:'short',day:'numeric',month:'short'})=>
 new Date(date+'T12:00Z').toLocaleDateString('fr-FR',{...opts,timeZone:'UTC'});
const eventRow=(name,value,date)=>date?
 `<button data-home-planning-date="${date}"><span>${name}</span><b>${value}</b><i aria-hidden="true">›</i></button>`:
 `<div><span>${name}</span><small>À confirmer</small></div>`;
const history=`<button class="ms-history" data-action="personal-history-toggle"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"/></svg><span>Historique personnel<small>Comparer les versions de mes horaires</small></span><i aria-hidden="true">›</i></button>`;
function weekCard(s,today,contract){
 const complete=s.week.every(d=>d.kind);
 const goal=Number(contract);
 const delta=s.weekHours-goal;
 const comparison=complete&&goal>0?`Contrat de ${hours(goal)} · ${delta===0?'Conforme':(delta>0?'+':'−')+hours(Math.abs(delta))}`:complete?'Heures planifiées':'Semaine partielle';
 const max=Math.max(8,...s.week.map(d=>d.hours||0));
 return `<section class="ms-week"><button data-home-planning-week="${today}">Cette semaine <i aria-hidden="true">›</i></button>
 <strong>${s.week.some(d=>d.kind)?hours(s.weekHours):'—'}</strong><small>${comparison}</small>
 <div class="ms-days">${s.week.map((d,i)=>{
  const title=d.kind==='work'?hours(d.hours):d.kind==='rest'?'Repos':d.kind==='leave'?'Congé':'Non renseigné';
  return `<button data-home-planning-date="${d.date}" aria-label="${label(d.date)}, ${title}" ${d.date===today?'aria-current="date"':''}><span style="--height:${100*(d.hours||0)/max}%"></span>${['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'][i]}</button>`;
 }).join('')}</div></section>`;
}
function periodCard(s,{annual,month,today}){
 const title=annual?month.slice(0,4):label(month+'-01',{month:'long',year:'numeric'});
 const max=Math.max(1,...s.bars.map(b=>b.total));
 const metrics=[['Matins',s.morning],['Après-midi',s.afternoon],['Fermetures',s.closing],['Samedis',s.saturday],['Dimanches',s.sunday],['Repos',s.rest],['Congés',s.leave]];
 const current=month.slice(0,annual?4:7)===today.slice(0,annual?4:7);
 return `<section class="ms-card"><div class="ms-head"><h2>Mon activité</h2><div class="ms-tabs">
 ${['Mois','Année'].map((l,i)=>`<button data-space="${i?'year':'month'}" aria-pressed="${annual===!!i}">${l}</button>`).join('')}</div></div>
 <div class="ms-period"><button aria-label="Période précédente" data-space="prev" ${(annual?month.startsWith('2025'):month==='2025-01')?'disabled':''}>‹</button>
 <strong>${title}</strong><button aria-label="Période suivante" data-space="next">›</button></div>
 ${!current?'<button class="ms-now" data-space="now">Revenir à la période actuelle</button>':''}
 ${!s.known?'<p>Aucun horaire personnel publié pour cette période.</p>':`
 <div class="ms-total"><div><strong>${hours(s.hours)}</strong>Planifiées</div><div><strong>${s.days}</strong>Jour${s.days===1?'':'s'} prévu${s.days===1?'':'s'}</div></div>
 <p>${s.known} jours renseignés sur ${s.length} · Planning ${s.known===s.length?'complet':'partiel'}</p>
 <div class="ms-metrics">${metrics.map(([k,v])=>`<div>${k}<b>${v}</b></div>`).join('')}</div>
 <details><summary>Évolution par ${annual?'mois':'semaine'}</summary>
 ${s.bars.map(b=>`<div class="ms-bar"><span>${annual?label(b.first,{month:'short'}):Number(b.first.slice(-2))+' – '+Number(b.last.slice(-2))}</span><div><i style="width:${b.total/max*100}%"></i></div><b>${b.known?hours(b.total):'—'}</b></div>`).join('')}
 <p>Les heures sont comptées dans les limites de la période sélectionnée. Un tiret indique une absence de données.</p></details>
 <p>Le début du premier service détermine le matin ou l’après-midi. Fermeture estimée si le service finit à 20 h 30 ou après, ou dès 13 h le dimanche.</p>`}
 </section>`;
}
export function renderMySpace(view,profile){
 const {rows,loading,error,today,month,annual}=view;
 const s=spaceStats(rows,today,month,annual);
 const upcoming=!!s.first||s.nextRest||s.nextLeave;
 const weekend=s.weekend;
 const next=`<section class="ms-card ms-next"><h2>À venir</h2>
 ${eventRow('Prochain repos',s.nextRest&&label(s.nextRest),s.nextRest)}
 ${eventRow('Week-end libre',weekend&&label(weekend,{day:'numeric',month:'short'})+' – '+label(moveDate(weekend,1),{day:'numeric',month:'short'}),weekend)}
 ${eventRow('Prochains congés',s.nextLeave&&label(s.nextLeave),s.nextLeave)}
 ${eventRow('Reprise',s.resume&&label(s.resume),s.resume)}
 ${eventRow('Jours consécutifs',s.streak+' dès le '+(s.first&&label(s.first,{day:'numeric',month:'short'})),s.first)}
 <p>Prévisions sur 12 semaines, selon les plannings publiés. Les jours consécutifs sont comptés à partir d’aujourd’hui ou du prochain service.</p></section>`;
 return `<div class="ms-space">
 ${error?'<div role="alert" class="ms-card">Planning indisponible. <button data-space="retry">Réessayer</button></div>':
 loading&&!rows.size?'<p role="status">Chargement de tes horaires…</p>':
 `${weekCard(s,today,profile.contract_hours)}
 ${!upcoming&&!s.week.some(d=>d.kind)?'<div class="ms-card">Aucun horaire personnel à venir sur les plannings publiés.</div>':''}`}
 ${history}
 ${!error&&loading&&rows.size?'<section class="ms-card ms-wait" role="status">Calcul de la période…</section>':''}
 ${!error&&!loading?periodCard(s,{annual,month,today})+(upcoming?next:''):''}
 </div>`;
}
