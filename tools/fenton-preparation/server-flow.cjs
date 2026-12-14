'use strict';
const {normalize,fail,keys}=require('./contract.cjs'),{validate}=require('./results.cjs'),{attempt}=require('./request-control.cjs');
const PUBLIC_ENABLED=false;
const scheduler=(f,ms)=>{const t=setTimeout(f,ms);return()=>clearTimeout(t);};
// Entire synthetic server flow. Inputs arrive as bounded bytes. The trusted ingress
// verifier and durable admission are injected; no endpoint, credentials or live adapter.
function createFlow({testOnly=false,ingress,admission,adapter,maxInputBytes=1000000,maxResponseBytes=2000000,timeoutMs=15000,storeTimeoutMs=5000,schedule=scheduler,appVersion='5.15.0'}={}){
 if(testOnly!==true)fail('fentonDisabled');
 if(typeof ingress?.verify!=='function'||typeof admission?.issue!=='function'||typeof admission?.admit!=='function'||typeof adapter!=='function'||typeof schedule!=='function')fail('flowConfiguration');
 for(const [n,min,max] of [[maxInputBytes,1,16777216],[maxResponseBytes,1,16777216],[timeoutMs,1,120000],[storeTimeoutMs,1,120000]])if(!Number.isSafeInteger(n)||n<min||n>max)fail('flowConfiguration');
 // The timeout of a store operation is not a rollback acknowledgement.
 // Do not retry or dispatch after an ambiguous admission; its reservation may be committed.
 async function store(dispatch){
  const r=await attempt({dispatch,schedule,timeoutMs:storeTimeoutMs});
  if(r.state!=='complete')fail('quotaUnavailable');
  return r.value;
 }
 function decode(bytes){
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>maxInputBytes)fail('flowInputSize');
  let raw;try{raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch(_){fail('flowInput');}
  return normalize(raw);
 }
 async function issue(meta,cookie,bytes,{explicit=false,signal}={}){
  if(explicit!==true)fail('explicitConfirmationRequired');
  if(signal?.aborted)fail('cancelled');
  const ctx=ingress.verify(meta,cookie),req=decode(bytes);
  const ticket=await store(()=>admission.issue(req,ctx));
  if(signal?.aborted)fail('cancelled');
  return ticket;
 }
 async function run(bytes,{meta,cookie,ticket,explicit=false,signal}={}){
  if(explicit!==true)fail('explicitConfirmationRequired');
  if(signal?.aborted)fail('cancelled');
  const ctx=ingress.verify(meta,cookie),req=decode(bytes);
  const permit=await store(()=>admission.admit(req,ticket,ctx));
  if(!permit||permit.allowed!==true||typeof permit.release!=='function')fail('quotaDenied');
  let settlement='settled',result,error;
  const transport=new AbortController(),abort=()=>transport.abort();
  if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
  try{
   const outcome=await attempt({dispatch:()=>adapter(req,{signal:transport.signal}),schedule,timeoutMs,signal:transport.signal});
   if(outcome.state==='uncertain'){settlement='uncertain';fail('upstreamUncertain');}
   if(outcome.state!=='complete')fail(outcome.state==='cancelled'?'cancelled':'upstreamUnavailable');
   // Test adapter returns raw UTF-8 bytes, not provider schema. Limit before decoding.
   if(!(outcome.value instanceof Uint8Array)||!outcome.value.length||outcome.value.length>maxResponseBytes)fail('flowResponseSize');
   let parsed;try{parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(outcome.value));}catch(_){fail('flowResponse');}
   result=validate(req,parsed,{source:'simulated',referenceVersion:null,apiVersion:null,appVersion});
   if(signal?.aborted){settlement='uncertain';fail('upstreamUncertain');}
  }catch(e){error=e;}
  finally{
   // Actively cancel the local transport even if the adapter ignores cancellation.
   transport.abort();signal?.removeEventListener('abort',abort);
   // No successful result escapes before a confirmed durable settlement.
   await store(()=>permit.release(settlement));
  }
  if(error)throw error;
  return result;
 }
 return Object.freeze({issue,run});
}
module.exports={PUBLIC_ENABLED,createFlow};
