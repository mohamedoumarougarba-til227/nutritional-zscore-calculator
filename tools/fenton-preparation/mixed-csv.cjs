'use strict';
const {CSVManager}=require('../../src/js/services/csv-manager.js');
const {model}=require('./result-view.cjs'),{decimal,fail}=require('./contract.cjs');
const extra=['fenton_mode','fenton_age_days','fenton_reference_version','fenton_api_version','fenton_app_version','fenton_source','fenton_weight_g','fenton_length_cm','fenton_head_cm',...['weight','length','head'].flatMap(k=>['z','percentile','delta'].map(m=>'fenton_'+k+'_'+m))];
const num=v=>v===null||v===undefined?'':'"'+decimal(v)+'"';
const quote=CSVManager.cell.bind(CSVManager);
// Clinical exports not enabled. Verify receives a trusted result, not a user-supplied provenance label.
// Fixture exports always carry an explicit simulation marker and are not normal CSV downloads.
function build(entries,{verify,testOnly=false}={}){
 if(!Array.isArray(entries)||!entries.length||entries.length>5000)fail('mixedExportSize');
 const local=entries.filter(e=>e.kind==='local');
 const table=[...CSVManager.rows(CSVManager.results(local.map(e=>e.entry)),',')];
 const header=table.shift();
 if(!header||new Set(header).size!==header.length||extra.some(k=>header.includes(k)))fail('mixedExportSchema');
 const index=new Map(header.map((k,i)=>[k,i]));

 // Existing CSVManager output is already escaped. Read rows, then re-quote verbatim instead
 // of calling its formula guard twice. Local number representation remains unchanged.
 const localRows=table.map(row=>row.map(v=>'"'+v.replace(/"/g,'""')+'"'));
 let cursor=0;
 const out=[header.concat(extra).map(quote).join(',')];
 for(const item of entries){
  if(item.kind==='local'){
   if(item.entry?.child?.growthProfile==='fenton'||item.entry?.result?.referenceFamily==='FENTON2025')fail('mixedExportSchema');
   const row=localRows[cursor++];if(!row||row.length!==header.length)fail('mixedExportSchema');
   out.push(row.concat(extra.map(()=>quote(''))).join(','));continue;
  }
  if(item.kind!=='fenton')fail('mixedExportSchema');
  const m=model(item.input,item.result);
  if(!testOnly&&(m.provenance.source!=='official'||typeof verify!=='function'||verify(item.input,item.result)!==true))fail('exportUnverified');
  // Group validated rows by one observation; no fabricated WHO/BMI/classification fields.
  const groups=new Map();
  for(const r of m.rows){const k=r.infant+'/'+r.observation;if(!groups.has(k))groups.set(k,{ageDays:r.ageDays,sex:r.sex,birthGestationalDays:r.birthGestationalDays,measures:{}});groups.get(k).measures[r.measure]=r;}
  for(const g of groups.values()){
   const row=header.map(()=>quote(''));
   function put(k,v){if(!index.has(k))fail('mixedExportSchema');row[index.get(k)]=quote(v);}
   put('reference_family','FENTON2025');put('growth_profile','fenton');put('status',testOnly?'SIMULATION_NOT_CLINICAL':'external-result');
   put('reference',m.provenance.referenceVersion??'unknown');put('engineVersion','');put('gender',g.sex);if(m.mode==='growth')put('postmenstrual_days',g.ageDays);if(g.birthGestationalDays!==null){put('birth_gestation_days',g.birthGestationalDays);put('gestational_age_weeks',Math.floor(g.birthGestationalDays/7));put('gestational_age_days',g.birthGestationalDays%7);}
   const p=m.provenance,ms=g.measures;
   const extension=[quote(m.mode),num(String(g.ageDays)),quote(p.referenceVersion),quote(p.apiVersion),quote(p.appVersion),quote(testOnly?'SIMULATION_NOT_CLINICAL':p.source),
    num(ms.weightG?.value),num(ms.lengthCm?.value),num(ms.headCm?.value),...['weightG','lengthCm','headCm'].flatMap(k=>[num(ms[k]?.z),num(ms[k]?.percentile),num(ms[k]?.delta)])];
   out.push(row.concat(extension).join(','));
  }
 }
 if(cursor!==localRows.length)fail('mixedExportSchema');
 return '\uFEFF'+out.join('\r\n');
}
module.exports={build,extra};
