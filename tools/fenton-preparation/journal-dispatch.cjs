'use strict';
const {attempt}=require('./request-control.cjs'),{token,fail}=require('./contract.cjs');
// Synthetic integration seam: write-ahead barrier before dispatch, never replay.
// A durable server admission remains independently mandatory; journal is not a quota.
function create({journal,schedule,send,validate,timeoutMs=15000,testOnly=false}={}){
 if(testOnly!==true)fail('journalDisabled');
 if(!['reserve','begin','settle'].every(k=>typeof journal?.[k]==='function')||typeof send!=='function'||typeof validate!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>120000)fail('journalConfiguration');
 async function run(request,{explicit=false,signal}={}){
  if(explicit!==true)fail('explicitConfirmationRequired');
  const id=token(request.requestId);
  if(signal?.aborted)return {state:'cancelled'};
  if(await journal.reserve(id)!==true)fail('journalUnavailable');
  if(signal?.aborted)return {state:'cancelled'};
  if(await journal.begin(id)!==true)fail('journalUnavailable');
  let state='uncertain',value;
  try{
   const out=await attempt({dispatch:()=>send(request,{signal}),schedule,timeoutMs,signal});
   if(out.state==='complete'){
    try{value=await validate(request,out.value);state='complete';}catch(_){state='failed';}
   }else if(out.state==='cancelled'||out.state==='failed')state='failed';
   if(signal?.aborted&&state==='complete'){state='uncertain';value=undefined;}
  }finally{
   // If acknowledgement is lost, suppress result. Never rerun the send or settlement.
   if(await journal.settle(id,state)!==true)fail('journalUnavailable');
  }
  return state==='complete'?{state,value,archivable:false}:{state,archivable:false};
 }
 return Object.freeze({run});
}
module.exports={create};
