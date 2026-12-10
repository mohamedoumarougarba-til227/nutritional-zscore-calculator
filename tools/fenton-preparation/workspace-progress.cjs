'use strict';
const {fail}=require('./contract.cjs'),{copy}=require('./visit-selection.cjs');
// DOM-safe static status markup for insertion into existing #single-results / batch results area.
// No actual UI wiring or network. Explicit controls remain disabled for simulated results.
const L={fr:{title:'Vos résultats',pending:'En attente',complete:'Terminé',offline:'Hors ligne — non calculé',failed:'Calcul impossible',uncertain:'Résultat incertain — ne pas relancer automatiquement',cancelled:'Non envoyé',calculating:'Calcul en cours',partial:'Résultats partiels',sim:'SIMULATION — non clinique',count:'Visites terminées'},en:{title:'Your results',pending:'Pending',complete:'Complete',offline:'Offline — not calculated',failed:'Calculation failed',uncertain:'Uncertain result — do not automatically retry',cancelled:'Not sent',calculating:'Calculating',partial:'Partial results',sim:'SIMULATION — not clinical',count:'Completed visits'},ar:{title:'نتائجك',pending:'قيد الانتظار',complete:'مكتمل',offline:'دون اتصال — لم يُحسب',failed:'تعذر الحساب',uncertain:'نتيجة غير مؤكدة — لا تعاود الإرسال تلقائيًا',cancelled:'لم يُرسل',calculating:'جارٍ الحساب',partial:'نتائج جزئية',sim:'محاكاة — ليست للاستخدام السريري',count:'الزيارات المكتملة'}};
function render({lang='fr',rows=[],busy=false,documents=false}={}){
  const l=L[lang];if(!Object.hasOwn(L,lang)||!Array.isArray(rows)||rows.length>50000)fail('progress');
  const complete=rows.filter(r=>r.state==='complete').length;
  for(const r of rows)if(!Number.isSafeInteger(r.index)||r.index<0||!Object.hasOwn(l,r.state)||!['pending','complete','offline','failed','uncertain','cancelled','calculating'].includes(r.state))fail('progressRow');
  const status=busy?copy(lang).calculating:documents?copy(lang).documents:complete<rows.length?l.partial:l.complete;
  const skeleton=busy?'<div class="indicator-grid" aria-hidden="true">'+Array.from({length:3},()=>'<div class="indicator"><div class="label">—</div><div class="score">—</div><div class="centile">—</div></div>').join('')+'</div>':'';
  // Bound status DOM; real lot browser retains existing pagination.
  const table=rows.length?'<div class="table-scroll"><table><thead><tr><th scope="col">#</th><th scope="col">'+l.count+' <bdi>'+complete+'/'+rows.length+'</bdi></th></tr></thead><tbody>'+rows.slice(0,8).map(r=>'<tr><th scope="row"><bdi>'+(r.index+1)+'</bdi></th><td>'+l[r.state]+'</td></tr>').join('')+'</tbody></table></div>':'';
  return '<section lang="'+lang+'" dir="'+copy(lang).dir+'" aria-busy="'+busy+'"><h2>'+l.title+'</h2><p class="notice warn">'+l.sim+'</p><p role="status" aria-live="polite">'+status+'</p>'+skeleton+table+'</section>';
}
module.exports={render};
