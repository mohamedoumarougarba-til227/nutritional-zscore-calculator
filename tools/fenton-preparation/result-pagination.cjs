'use strict';
const {model}=require('./result-view.cjs'),{fail}=require('./contract.cjs');
const L={fr:['Précédent','Suivant','Page','Visites','Mesure','Âge (sem. + j)','Valeur','Z-score','Percentile','Delta Z','SIMULATION — non clinique','Résultat externe — provenance à vérifier','Poids (g)','Longueur (cm)','Périmètre crânien (cm)'],en:['Previous','Next','Page','Visits','Measurement','Age (weeks + days)','Value','Z-score','Percentile','Delta Z','SIMULATION — not clinical','External result — provenance to verify','Weight (g)','Length (cm)','Head circumference (cm)'],ar:['السابق','التالي','صفحة','الزيارات','القياس','العمر (أسابيع + أيام)','القيمة','درجة Z','المئين','فرق Z','محاكاة — ليست للاستخدام السريري','نتيجة خارجية — المصدر بحاجة إلى تحقق','الوزن (غ)','الطول (سم)','محيط الرأس (سم)']};
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Validate the complete packet once; group observations, never split an observation
// across UI pages. The projection is not a signed packet or a clinical export.
function create(input,result,{pageSize=25,testOnly=false}={}){
 if(testOnly!==true)fail('resultPaginationDisabled');
 if(![10,25,50,100].includes(pageSize))fail('pageSize');
 const m=model(input,result),groups=[];let last;
 for(const row of m.rows){
  if(!last||last.infant!==row.infant||last.observation!==row.observation){last={infant:row.infant,observation:row.observation,rows:[]};groups.push(last);}
  last.rows.push(row);
 }
 const pages=Math.ceil(groups.length/pageSize);
 function page(n=1){
  if(!Number.isSafeInteger(n)||n<1||n>pages)fail('pageNumber');
  const start=(n-1)*pageSize,visits=groups.slice(start,start+pageSize);
  return {page:n,pages,total:groups.length,start:start+1,end:start+visits.length,mode:m.mode,provenance:{...m.provenance},rows:visits.flatMap(g=>g.rows.map(r=>({...r})))};
 }
 function render(n=1,lang='fr'){
  if(!Object.hasOwn(L,lang))fail('resultLanguage');
  const l=L[lang],p=page(n),measure={weightG:l[12],lengthCm:l[13],headCm:l[14]};
  const body=p.rows.map(r=>'<tr><th scope="row"><bdi>'+r.infant+' / '+r.observation+'</bdi></th>'+[measure[r.measure],Math.floor(r.ageDays/7)+' + '+r.ageDays%7,r.value,r.z,r.percentile,r.delta??'—'].map(v=>'<td><bdi>'+esc(v)+'</bdi></td>').join('')+'</tr>').join('');
  return '<section lang="'+lang+'" dir="'+(lang==='ar'?'rtl':'ltr')+'"><p class="notice warn">'+l[p.provenance.source==='simulated'?10:11]+'</p><div class="table-scroll"><table><thead><tr><th scope="col">#</th>'+l.slice(4,10).map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div><div class="page-buttons"><button type="button" data-fenton-page="'+(n-1)+'"'+(n===1?' disabled':'')+'>'+l[0]+'</button><span role="status" aria-live="polite">'+l[2]+' <bdi>'+n+' / '+pages+'</bdi> · '+l[3]+' <bdi>'+p.start+'–'+p.end+' / '+p.total+'</bdi></span><button type="button" data-fenton-page="'+(n+1)+'"'+(n===pages?' disabled':'')+'>'+l[1]+'</button></div></section>';
 }
 return Object.freeze({page,render,pages,total:groups.length});
}
module.exports={create};
