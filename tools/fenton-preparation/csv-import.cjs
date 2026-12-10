'use strict';
const {normalize,fromWeeks,token,fail,MAX_ROWS}=require('./contract.cjs');
const {byteLength}=require('./batch.cjs');
// Local Z-Score import template only. This is NOT a Fenton API payload or CSV response.
const HEADERS=Object.freeze(['caseLabel','sex','ageWeeks','ageRemainderDays','birthWeeks','birthRemainderDays','chronologicalDays','weightG','lengthCm','headCm']);
function integer(s){if(typeof s!=='string'||!/^(?:0|[1-9]\d{0,3})$/.test(s))fail('csvAge');return Number(s);}
function age(w,d){return fromWeeks(integer(w),integer(d));}
function importLocal(text,{mode,rows,tokenFactory,maxBytes=10*1024*1024}={}){
  if(typeof text!=='string'||!Number.isSafeInteger(maxBytes)||maxBytes<1||byteLength(text)>maxBytes)fail('csvSize');
  if(typeof rows!=='function'||typeof tokenFactory!=='function')fail('csvConfiguration');
  const it=rows(text,',');
  const header=it.next().value;
  if(!Array.isArray(header)||header.length!==HEADERS.length||header.some((x,i)=>x!==HEADERS[i]))fail('csvHeader');
  const groups=new Map(),localLinks=[];let count=0;
  const requestId=token(tokenFactory());
  for(const values of it){
    if(++count>MAX_ROWS||!Array.isArray(values)||values.length!==HEADERS.length||values.some(x=>typeof x!=='string'||x.length>128))fail('csvRow');
    const [label,sex,w,d,bw,bd,chronological,weightG,lengthCm,headCm]=values;
    // Labels are local grouping keys only, never sent in the internal request.
    if(!label.trim()||/[\u0000-\u001f\u007f]/.test(label))fail('csvCaseLabel');
    if(!['F','M'].includes(sex))fail('sex');
    if((bw==='')!==(bd===''))fail('csvBirthAge');
    const birth=bw===''?undefined:age(bw,bd);
    let group=groups.get(label);
    if(!group){
      group={infantId:token(tokenFactory()),sex,...(birth===undefined?{}:{birthGestationalDays:birth}),observations:[]};groups.set(label,group);
      localLinks.push({label,infantId:group.infantId});
    }else if(group.sex!==sex||group.birthGestationalDays!==birth)fail('csvSeriesMismatch');
    const measures={};
    for(const [k,v] of Object.entries({weightG,lengthCm,headCm}))if(v!=='')measures[k]=v;
    group.observations.push({observationId:token(tokenFactory()),ageDays:age(w,d),...(chronological===''?{}:{chronologicalDays:integer(chronological)}),measures});
  }
  const request=normalize({version:1,mode,requestId,infants:[...groups.values()]});
  return {request,localLinks}; // Pass ONLY request onward. Never log localLinks.
}
function template(){return HEADERS.join(',')+'\r\n';}
module.exports={HEADERS,template,importLocal};
