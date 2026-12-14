'use strict';
const {individual}=require('./individual.cjs'),{fail,token,normalize}=require('./contract.cjs');
// Strict civil dates, no timezone or locale dependence. No exact dates in outbound payload.
function civil(s){
  if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))fail('date');
  const [y,m,d]=s.split('-').map(Number);if(y<1900||y>9999)fail('date');
  const t=Date.UTC(y,m-1,d);if(new Date(t).toISOString().slice(0,10)!==s)fail('date');return t/86400000;
}
function int(v){if(typeof v==='number'&&Number.isSafeInteger(v)&&v>=0)return v;if(typeof v==='string'&&/^\d{1,5}$/.test(v))return Number(v);fail('age');}
function exact(v){if(v===undefined||v===null||v==='')return '';if(typeof v!=='string'&&typeof v!=='number')fail('measurement');return String(v).trim().replace(',','.');}
function gest(d){return {weeks:int(d.gestationalAgeWeeks),days:int(d.gestationalAgeDays)};}
// Explicit mapping of current WorkspaceApp field names. All identity and unrelated clinical fields
// stay local. New fentonMode / fentonConfirmed fields are proposed, not added to shared schemas.
function prepareVisit(d,{tokenFactory}={}){
  if(!d||d.growthProfile!=='fenton'||d.fentonConfirmed!==true)fail('confirmationRequired');
  const mode=d.fentonMode;
  const draft={mode,sex:d.gender,weight:exact(d.weight),weightUnit:d.weightUnit||'g',length:exact(d.height),lengthUnit:d.heightUnit||'cm',head:exact(d.headCircumference),headUnit:'cm'};
  if(d.measurementDate!==undefined&&d.measurementDate!=='')civil(d.measurementDate);
  if(mode==='birthsize'){
    draft.ageMode='birth';draft.birthAge=gest(d);
    if(d.birthDate&&d.measurementDate&&civil(d.birthDate)!==civil(d.measurementDate))fail('birthsizeDate');
  }else if(mode==='growth'&&d.ageMode==='pma'){
    draft.ageMode='pma';const n=int(d.postmenstrualDays);draft.pma={weeks:Math.floor(n/7),days:n%7};
    if(d.gestationalAgeWeeks!==undefined&&d.gestationalAgeWeeks!=='')draft.birthAge=gest(d);
  }else if(mode==='growth'&&['days','dates'].includes(d.ageMode)){
    draft.ageMode='elapsed';draft.birthAge=gest(d);
    draft.chronologicalDays=d.ageMode==='dates'?civil(d.measurementDate)-civil(d.birthDate):int(d.ageDays);
    if(draft.chronologicalDays<0)fail('age');
  }else fail('ageMode');
  return individual(draft,{tokenFactory});
}
// Partition a mixed lot without calling local engines for Fenton or transmitting local rows.
// Local series key must be explicitly supplied by the app, never inferred from a name.
// Distinct modes remain separate; same explicit growth series stays grouped, birthsize is one visit.
function prepareLot(entries,{tokenFactory}={}){
  if(!Array.isArray(entries)||entries.length>50000||typeof tokenFactory!=='function')fail('lot');
  const local=[],groups=new Map(),links=[],ids=new Set();
  const next=()=>{const t=token(tokenFactory());if(ids.has(t))fail('correlation');ids.add(t);return t;};
  entries.forEach((entry,index)=>{
    if(!entry||!entry.child)fail('lot');
    const d=entry.child;
    if(['who','us','intergrowth'].includes(d.growthProfile)||d.growthProfile===undefined){local.push(index);return;}
    if(d.growthProfile!=='fenton')fail('profile');
    const req=prepareVisit(d,{tokenFactory:next}),i=req.infants[0],o=i.observations[0],mode=req.mode;
    if(!groups.has(mode))groups.set(mode,{version:1,mode,requestId:next(),infants:[],series:new Map()});
    const group=groups.get(mode),key=entry.localSeriesKey;
    if(key!==undefined&&(typeof key!=='string'||!key.length||key.length>128))fail('seriesKey');
    let target=mode==='growth'&&key!==undefined?group.series.get(key):null;
    if(target){
      if(target.sex!==i.sex||target.birthGestationalDays!==i.birthGestationalDays)fail('seriesMismatch');
      target.observations.push(o);
    }else{
      target=i;group.infants.push(target);if(mode==='growth'&&key!==undefined)group.series.set(key,target);
    }
    links.push({index,mode,infantId:target.infantId,observationId:o.observationId});
  });
  const requests=[...groups.values()].map(g=>normalize({version:g.version,mode:g.mode,requestId:g.requestId,infants:g.infants}));
  return {local,requests,links};
}
module.exports={civil,prepareVisit,prepareLot};
