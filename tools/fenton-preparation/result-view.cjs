'use strict';
const {normalize,fail,keys}=require('./contract.cjs'),{validate}=require('./results.cjs');
const locale={
fr:{heading:'Résultats Fenton 2025',simulation:'SIMULATION — non clinique',external:'Résultat externe — provenance à vérifier',mode:'Mode',growth:'Suivi de croissance',birthsize:'Mesures à la naissance',age:'Âge (sem. + j)',measure:'Mesure',value:'Valeur',z:'Z-score',percentile:'Percentile',delta:'Delta Z',weightG:'Poids (g)',headCm:'Périmètre crânien (cm)',lengthCm:'Longueur (cm)',reference:'Version de référence',api:'Version API',app:'Version application',unknown:'Non renseignée'},
en:{heading:'Fenton 2025 results',simulation:'SIMULATION — not clinical',external:'External result — provenance to verify',mode:'Mode',growth:'Growth monitoring',birthsize:'Birthsize',age:'Age (weeks + days)',measure:'Measurement',value:'Value',z:'Z-score',percentile:'Percentile',delta:'Delta Z',weightG:'Weight (g)',headCm:'Head circumference (cm)',lengthCm:'Length (cm)',reference:'Reference version',api:'API version',app:'Application version',unknown:'Not provided'},
ar:{heading:'نتائج Fenton 2025',simulation:'محاكاة — ليست للاستخدام السريري',external:'نتيجة خارجية — المصدر بحاجة إلى تحقق',mode:'الوضع',growth:'متابعة النمو',birthsize:'القياسات عند الولادة',age:'العمر (أسابيع + أيام)',measure:'القياس',value:'القيمة',z:'درجة Z',percentile:'المئين',delta:'فرق Z',weightG:'الوزن (غ)',headCm:'محيط الرأس (سم)',lengthCm:'الطول (سم)',reference:'إصدار المرجع',api:'إصدار الواجهة',app:'إصدار التطبيق',unknown:'غير متوفر'}};
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function model(input,result){
  const request=normalize(input);
  keys(result,['version','mode','requestId','provenance','rows']);
  keys(result.provenance,['family','source','referenceVersion','apiVersion','appVersion']);
  if(result.mode!==request.mode||result.provenance.family!=='FENTON2025')fail('resultView');
  const clean=validate(request,{version:result.version,requestId:result.requestId,rows:result.rows},result.provenance);
  const rowsById=new Map(clean.rows.map(r=>[r.observationId,r])),rows=[];
  request.infants.forEach((infant,i)=>infant.observations.forEach((o,j)=>{
    const row=rowsById.get(o.observationId);
    for(const [measure,m] of Object.entries(row.metrics))rows.push({infant:i+1,observation:j+1,ageDays:o.ageDays,sex:infant.sex,birthGestationalDays:request.mode==='birthsize'?o.ageDays:infant.birthGestationalDays??null,measure,value:o.measures[measure],z:m.z,percentile:m.percentile,delta:m.delta??null});
  }));
  return {mode:clean.mode,provenance:clean.provenance,rows};
}
// Development render fragment uses the actual application's card/table/notice classes.
// No classification or local normative chart. No active external links or raw HTML.
function render(input,result,lang='fr'){
  if(!Object.hasOwn(locale,lang))fail('resultLanguage');
  const l=locale[lang],m=model(input,result),p=m.provenance,txt=v=>esc(v??l.unknown);
  const row=r=>'<tr><th scope="row"><bdi>'+r.infant+' / '+r.observation+'</bdi></th>'+[Math.floor(r.ageDays/7)+' + '+r.ageDays%7,l[r.measure],r.value,r.z,r.percentile,r.delta??'—'].map(v=>'<td><bdi>'+esc(v)+'</bdi></td>').join('')+'</tr>';
  return '<section class="card" lang="'+lang+'" dir="'+(lang==='ar'?'rtl':'ltr')+'"><h2>'+l.heading+'</h2><p class="notice warn" role="status">'+(p.source==='simulated'?l.simulation:l.external)+'</p><p>'+l.mode+' : '+l[m.mode]+'</p><div class="table-scroll"><table><thead><tr><th scope="col">#</th>'+[l.age,l.measure,l.value,l.z,l.percentile,l.delta].map(v=>'<th scope="col">'+v+'</th>').join('')+'</tr></thead><tbody>'+m.rows.map(row).join('')+'</tbody></table></div><dl class="measurement-snapshot">'+[[l.reference,p.referenceVersion],[l.api,p.apiVersion],[l.app,p.appVersion]].map(([k,v])=>'<div><dt>'+k+'</dt><dd><bdi>'+txt(v)+'</bdi></dd></div>').join('')+'</dl></section>';
}
module.exports={model,render};
