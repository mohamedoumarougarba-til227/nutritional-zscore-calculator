'use strict';
const {normalize,fromWeeks,decimal,keys,token,fail}=require('./contract.cjs');
// Exact decimal scaling by a power of ten. No floating-point rounding or unit guessing.
function scale(value,places){
  if(!Number.isSafeInteger(places)||places<0||places>3)fail('unit');
  decimal(value,{positive:true});
  const [whole,fraction='']=value.split('.'),digits=whole+fraction,point=whole.length+places;
  const shifted=point>=digits.length?digits+'0'.repeat(point-digits.length):digits.slice(0,point)+'.'+digits.slice(point);
  return decimal(shifted.replace(/^0+(?=\d)/,''),{positive:true});
}
function quantity(v,unit,units){
  if(v===undefined||v==='')return undefined;
  if(!Object.hasOwn(units,unit))fail('unit');
  return units[unit]?scale(v,units[unit]):decimal(v,{positive:true});
}
function age(v){
  keys(v,['weeks','days']);return fromWeeks(v.weeks,v.days);
}
function individual(draft,{tokenFactory}={}){
  keys(draft,['mode','sex','ageMode'],['birthAge','pma','chronologicalDays','weight','weightUnit','length','lengthUnit','head','headUnit']);
  if(typeof tokenFactory!=='function')fail('correlation');
  const birth=draft.birthAge===undefined?undefined:age(draft.birthAge);
  let ageDays,chronologicalDays;
  if(draft.mode==='birthsize'){
    if(draft.ageMode!=='birth'||birth===undefined||draft.pma!==undefined||draft.chronologicalDays!==undefined)fail('ageMode');
    ageDays=birth;chronologicalDays=0;
  }else if(draft.mode==='growth'){
    if(draft.ageMode==='pma'){
      if(draft.pma===undefined||draft.chronologicalDays!==undefined)fail('ageMode');ageDays=age(draft.pma);
    }else if(draft.ageMode==='elapsed'){
      if(birth===undefined||!Number.isSafeInteger(draft.chronologicalDays)||draft.chronologicalDays<0||draft.pma!==undefined)fail('ageMode');
      chronologicalDays=draft.chronologicalDays;ageDays=birth+chronologicalDays;
    }else fail('ageMode');
  }else fail('contractVersionOrMode');
  const measures={};
  for(const [k,v] of Object.entries({weightG:quantity(draft.weight,draft.weightUnit,{g:0,kg:3}),lengthCm:quantity(draft.length,draft.lengthUnit,{cm:0,m:2}),headCm:quantity(draft.head,draft.headUnit,{cm:0})}))if(v!==undefined)measures[k]=v;
  const ids=[token(tokenFactory()),token(tokenFactory()),token(tokenFactory())];if(new Set(ids).size!==3)fail('correlation');
  return normalize({version:1,mode:draft.mode,requestId:ids[0],infants:[{infantId:ids[1],sex:draft.sex,...(birth===undefined?{}:{birthGestationalDays:birth}),observations:[{observationId:ids[2],ageDays,...(chronologicalDays===undefined?{}:{chronologicalDays}),measures}]}]});
}
module.exports={individual,scale};
