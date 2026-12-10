'use strict';
const {normalize,fail}=require('./contract.cjs'),{attempt}=require('./request-control.cjs');
// Test-only boundary. Trusted mapping must cover the entire packet, with one stable
// token per visit. No browser-supplied arbitrary token can authorize production sends.
function create({testOnly=false,locks,resolveVisits,send,validate,schedule,timeoutMs=15000}={}){
 if(testOnly!==true)fail('visitLockDisabled');
 if(!['claim','begin','finish'].every(k=>typeof locks?.[k]==='function')||![resolveVisits,send,validate,schedule].every(f=>typeof f==='function')||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>120000)fail('visitLockConfiguration');
 async function run(input,{explicit=false,signal}={}){
  if(explicit!==true)fail('explicitConfirmationRequired');
  const req=normalize(input),id=req.requestId;
  if(signal?.aborted)return {state:'cancelled',archivable:false};
  const visits=await resolveVisits(req);
  if(!Array.isArray(visits)||visits.length!==req.infants.reduce((n,i)=>n+i.observations.length,0))fail('visitLockMapping');
  if(await locks.claim(id,visits)!==true)fail('visitLockUnavailable');
  if(signal?.aborted){if(await locks.finish(id,'notSent')!==true)fail('visitLockUnavailable');return {state:'cancelled',archivable:false};}
  if(await locks.begin(id)!==true)fail('visitLockUnavailable');
  const ctl=new AbortController(),abort=()=>ctl.abort();
  signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
  let state='uncertain',value;
  try{
   const out=await attempt({dispatch:()=>send(req,{signal:ctl.signal}),schedule,timeoutMs,signal:ctl.signal});
   if(out.state==='complete'&&!ctl.signal.aborted){
    try{value=validate(req,out.value);if(value===undefined||value===null||value===false||value&&typeof value.then==='function')fail('visitLockValidation');state='complete';}catch(_){state='uncertain';}
   }
   if(ctl.signal.aborted)state='uncertain';
  }finally{
   ctl.abort();signal?.removeEventListener('abort',abort);
   // Lost confirmation leaves claim in place; never resend or retry settlement.
   if(await locks.finish(id,state)!==true)fail('visitLockUnavailable');
  }
  return state==='complete'?{state,value,archivable:false}:{state,archivable:false};
 }
 return Object.freeze({run});
}
module.exports={create};
