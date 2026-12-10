'use strict';
const {decimal,fail}=require('./contract.cjs');
const {byteLength}=require('./batch.cjs');
// Three observed WEB Growth exports, NOT an official API decoder.
// Never match clinical observations automatically using rounded age or absent IDs.
const prefix={weightG:['Weight_g','W_Z','W_%','W_changeZ'],headCm:['Head_cm','H_Z','H_%','H_changeZ'],lengthCm:['Length_cm','L_Z','L_%','L_changeZ']};
const single=['Date','GA_weeks','Weight_g','W_Z','W_changeZ','W_%','Head_cm','H_Z','H_changeZ','H_%','Length_cm','L_Z','L_changeZ','L_%'];
const layouts={single,longitudinal:single.slice(1),mixed:['ID','Sex','GA_weeks','Weight_g','W_Z','W_%','Head_cm','H_Z','H_%','Length_cm','L_Z','L_%']};
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
function readObserved(text,{rows,maxBytes=4*1024*1024,maxRows=50000}={}){
  if(typeof text!=='string'||typeof rows!=='function'||!Number.isSafeInteger(maxBytes)||maxBytes<1||!Number.isSafeInteger(maxRows)||maxRows<1||byteLength(text)>maxBytes)fail('observedCsvSize');
  const it=rows(text,','),metadata=Object.create(null);let layout=null,header,count=0;
  // Manual next() is essential: breaking a for-of loop closes the generator.
  for(let step=it.next();!step.done;step=it.next()){
    const line=step.value;
    if(!Array.isArray(line)||line.some(v=>typeof v!=='string'||v.length>256||/[\u0000-\u001f\u007f]/.test(v)))fail('observedCsvField');
    layout=Object.keys(layouts).find(k=>same(line,layouts[k]));
    if(layout){header=layouts[layout];break;}
    if(++count>12||line.length!==1)fail('observedCsvHeader');
    const m=/^([^:]+): ?(.*)$/.exec(line[0]);
    if(!m||!['Title','Number','GA at Birth','Date of Birth','Sex','Language','Data type'].includes(m[1])||Object.hasOwn(metadata,m[1]))fail('observedCsvMetadata');metadata[m[1]]=m[2];
  }
  if(!layout||metadata['Data type']!=='Growth')fail('observedCsvHeader');
  if(layout!=='mixed'&&!['F','M'].includes(metadata.Sex))fail('observedCsvSex');
  const records=[];
  for(const line of it){
    if(!Array.isArray(line)||line.length!==header.length||records.length>=maxRows||line.some(v=>typeof v!=='string'||v.length>128||/[\u0000-\u001f\u007f]/.test(v)))fail('observedCsvRow');
    const f=Object.fromEntries(header.map((h,i)=>[h,line[i]])),sex=layout==='mixed'?f.Sex:metadata.Sex;
    if(!['F','M'].includes(sex)||layout==='mixed'&&!/^[A-Za-z0-9_-]{1,64}$/.test(f.ID))fail('observedCsvIdentity');
    const measures={};
    for(const [k,[m,z,p,d]] of Object.entries(prefix)){
      if(f[m]===''&&f[z]===''&&f[p]===''&&(!Object.hasOwn(f,d)||f[d]===''))continue;
      if(!f[m]||!f[z]||!f[p])fail('observedCsvIncomplete');
      measures[k]={value:decimal(f[m],{positive:true}),z:decimal(f[z]),percentile:decimal(f[p],{percent:true}),...(f[d]?{delta:decimal(f[d])}:{})};
    }
    if(!Object.keys(measures).length)fail('observedCsvEmpty');
    records.push({sex,ageWeeksLexeme:decimal(f.GA_weeks,{positive:true}),...(layout==='mixed'?{sampleId:f.ID}:{}),measures});
  }
  if(!records.length)fail('observedCsvEmpty');
  return {kind:'observed-web-export-not-api',layout,records};
}
function numericalExport(parsed){
  if(parsed?.kind!=='observed-web-export-not-api'||!Array.isArray(parsed.records))fail('observedCsvShape');
  const out=['sex,ageWeeks,measure,value,z,percentile,delta'];
  for(const r of parsed.records){if(!['F','M'].includes(r.sex))fail('observedCsvSex');const age=decimal(r.ageWeeksLexeme,{positive:true});
    for(const [k,v] of Object.entries(r.measures)){if(!Object.hasOwn(prefix,k))fail('observedCsvShape');out.push([r.sex,age,k,decimal(v.value,{positive:true}),decimal(v.z),decimal(v.percentile,{percent:true}),Object.hasOwn(v,'delta')?decimal(v.delta):''].join(','));}
  }
  return out.join('\r\n')+'\r\n';
}
module.exports={readObserved,numericalExport};
