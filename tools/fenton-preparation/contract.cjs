'use strict';
// Internal preparation only. Not a Fenton wire format or clinical eligibility certification.
const MODES=Object.freeze(['growth','birthsize']);
const MEASURES=Object.freeze(['weightG','lengthCm','headCm']);
const MAX_ROWS=50000; // Local resource guard, NOT a provider quota.
const TOKEN=/^[a-f0-9]{32}$/;
const DECIMAL=/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
function fail(code){throw Object.assign(new Error(code),{code});}
function keys(v,required,optional=[]){
  if(!v||typeof v!=='object'||Array.isArray(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v)))fail('shape');
  for(const k of required)if(!Object.hasOwn(v,k))fail('shape');
  for(const k of Reflect.ownKeys(v))if(!required.includes(k)&&!optional.includes(k))fail('unknownField');
}
function token(v){if(typeof v!=='string'||!TOKEN.test(v))fail('correlation');return v;}
function decimal(v,{positive=false,percent=false}={}){
  if(typeof v!=='string'||v.length>40||!DECIMAL.test(v)||!Number.isFinite(Number(v)))fail('decimal');
  if(positive&&!(Number(v)>0))fail('decimalRange');
  if(percent){
    const [whole,fraction='']=v.split('.'),magnitude=whole.replace(/^-/,'');
    if(whole.startsWith('-')&&(/[1-9]/.test(magnitude+fraction))||magnitude.length>3||Number(magnitude)>100||magnitude==='100'&&/[1-9]/.test(fraction))fail('decimalRange');
  }
  return v; // Never round, format or coerce the stored value.
}
function days(v,min,max){if(!Number.isSafeInteger(v)||v<min||v>max)fail('age');return v;}
function fromWeeks(weeks,remainder){days(weeks,0,100);days(remainder,0,6);return weeks*7+remainder;}
function normalize(input){
  keys(input,['version','mode','requestId','infants']);
  if(input.version!==1||!MODES.includes(input.mode))fail('contractVersionOrMode');
  const requestId=token(input.requestId);
  if(!Array.isArray(input.infants)||!input.infants.length||input.infants.length>MAX_ROWS)fail('infantCount');
  const ids=new Set(),rows=new Set();let count=0;
  const infants=input.infants.map(infant=>{
    keys(infant,['infantId','sex','observations'],['birthGestationalDays']);
    const infantId=token(infant.infantId);
    if(ids.has(infantId))fail('duplicateInfant');ids.add(infantId);
    if(!['F','M'].includes(infant.sex))fail('sex');
    if(!Array.isArray(infant.observations)||!infant.observations.length||infant.observations.length>MAX_ROWS)fail('observationCount');
    if(input.mode==='birthsize'&&infant.observations.length!==1)fail('birthsizeSingleObservation');
    // Provisional conservative endpoints from user manuals. Exact day inclusivity to be qualified.
    const birth=infant.birthGestationalDays===undefined?undefined:days(infant.birthGestationalDays,154,input.mode==='birthsize'?294:258);
    let prior=-1,inferredBirth=birth;
    const observations=infant.observations.map(o=>{
      if(++count>MAX_ROWS)fail('rowCount');
      keys(o,['observationId','ageDays','measures'],['chronologicalDays']);
      const observationId=token(o.observationId);
      if(rows.has(observationId))fail('duplicateObservation');rows.add(observationId);
      const ageDays=days(o.ageDays,154,input.mode==='growth'?350:294);
      const chronologicalDays=o.chronologicalDays===undefined?undefined:days(o.chronologicalDays,0,196);
      if(input.mode==='birthsize'&&(chronologicalDays!==undefined&&chronologicalDays!==0||birth!==undefined&&birth!==ageDays))fail('birthsizeAgeMismatch');
      if(input.mode==='growth'&&(birth!==undefined&&ageDays<birth||chronologicalDays!==undefined&&birth!==undefined&&birth+chronologicalDays!==ageDays))fail('ageMismatch');
      if(input.mode==='growth'&&chronologicalDays!==undefined){
        const inferred=days(ageDays-chronologicalDays,154,258);
        if(inferredBirth!==undefined&&inferredBirth!==inferred)fail('ageMismatch');
        inferredBirth=inferred;
      }
      if(ageDays<prior)fail('seriesOrder');prior=ageDays;
      keys(o.measures,[],MEASURES);
      const measures={};for(const k of MEASURES)if(Object.hasOwn(o.measures,k))measures[k]=decimal(o.measures[k],{positive:true});
      if(!Object.keys(measures).length)fail('missingMeasures');
      return {observationId,ageDays,...(chronologicalDays===undefined?{}:{chronologicalDays}),measures};
    });
    if(input.mode==='growth'&&inferredBirth!==undefined&&observations.some(o=>o.ageDays<inferredBirth))fail('ageMismatch');
    return {infantId,sex:infant.sex,...(birth===undefined?{}:{birthGestationalDays:birth}),observations};
  });
  return {version:1,mode:input.mode,requestId,infants};
}
module.exports={MODES,MEASURES,MAX_ROWS,fail,keys,token,decimal,days,fromWeeks,normalize};
