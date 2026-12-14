'use strict';
const {normalize,fail}=require('./contract.cjs'),{attempt}=require('./request-control.cjs');
// Test-only boundary. Trusted mapping must cover the entire packet, with one stable
// token per visit. No browser-supplied arbitrary token can authorize production sends.
function create({testOnly=false,locks,resolveVisits,send,validate,retain,schedule,timeoutMs=15000}={}){
 if(testOnly!==true)fail('visitLockDisabled');
 if(!['claim','begin','finish'].every(k=>typeof locks?.[k]==='function')||![resolveVisits,send,validate,schedule].every(f=>typeof f==='function')||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>120000)fail('visitLockConfiguration');
 if(retain!==undefined&&typeof retain!=='function')fail('visitLockConfiguration');
 async function run(input,{explicit=false,signal,isCurrent=()=>true}={}){
  if(typeof isCurrent!=='function')fail('visitLockConfiguration');
  const current=()=>{try{return !signal?.aborted&&isCurrent()===true;}catch(_){return false;}};
  if(explicit!==true)fail('explicitConfirmationRequired');
  const req=normalize(input),id=req.requestId;
  if(!current())return {state:'cancelled',archivable:false};
  const visits=structuredClone(await resolveVisits(structuredClone(req)));
  if(!Array.isArray(visits)||visits.length!==req.infants.reduce((n,i)=>n+i.observations.length,0))fail('visitLockMapping');
  if(await locks.claim(id,visits)!==true)fail('visitLockUnavailable');
  if(!current()){if(await locks.finish(id,'notSent')!==true)fail('visitLockUnavailable');return {state:'cancelled',archivable:false};}
  if(await locks.begin(id)!==true)fail('visitLockUnavailable');
  const ctl=new AbortController(),abort=()=>ctl.abort();
  signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
  let state='uncertain',value;
  try{
   const out=await attempt({dispatch:()=>{if(!current())fail('visitLockStale');return send(structuredClone(req),{signal:ctl.signal});},schedule,timeoutMs,signal:ctl.signal});
   if(out.state==='complete'&&!ctl.signal.aborted&&current()){
    try{
     // Legacy in-memory validation remains synchronous. The integrated retention
     // path may verify Web Crypto asynchronously, then durably retain and read back.
     value=retain?await validate(structuredClone(req),out.value):validate(req,out.value);
     if(value===undefined||value===null||value===false||value&&typeof value.then==='function')fail('visitLockValidation');
     if(!current()||ctl.signal.aborted)fail('visitLockStale');
     if(retain&&await retain(structuredClone(req),structuredClone(value),{visits:[...visits],signal:ctl.signal,isCurrent:current})!==true)fail('visitLockRetention');
     if(!current()||ctl.signal.aborted)fail('visitLockStale');
     state='complete';
    }catch(_){state='uncertain';}
   }
   if(ctl.signal.aborted||!current())state='uncertain';
  }finally{
   ctl.abort();signal?.removeEventListener('abort',abort);
   // Lost confirmation leaves claim in place; never resend or retry settlement.
   if(await locks.finish(id,state)!==true)fail('visitLockUnavailable');
  }
  if(state==='complete'&&!current())return {state:'uncertain',archivable:false};
  return state==='complete'?{state,value,archivable:false}:{state,archivable:false};
 }
 return Object.freeze({run});
}
module.exports={create};
