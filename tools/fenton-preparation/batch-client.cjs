'use strict';
const {normalize,token,fail}=require('./contract.cjs'),{byteLength,ledger}=require('./batch.cjs'),{validate}=require('./results.cjs'),{attempt}=require('./request-control.cjs');
// Distinct correlation per wire packet. Serializer is injected, never an invented provider schema.
function prepare(input,{serialize,maxBytes,tokenFactory,maxPackets=1000}={}){
  const job=normalize(input);
  if(typeof serialize!=='function'||typeof tokenFactory!=='function'||!Number.isSafeInteger(maxBytes)||maxBytes<1||!Number.isSafeInteger(maxPackets)||maxPackets<1)fail('batchConfiguration');
  const used=new Set([job.requestId]),packets=[];
  function visit(infants){
    const requestId=token(tokenFactory());if(used.has(requestId))fail('packetIdReuse');used.add(requestId);
    const request={...job,requestId,infants};
    const body=serialize(request),bytes=byteLength(body);
    if(bytes>maxBytes){if(infants.length===1)fail('seriesTooLarge');const m=Math.floor(infants.length/2);visit(infants.slice(0,m));visit(infants.slice(m));return;}
    if(packets.length>=maxPackets)fail('packetCount');
    packets.push({ordinal:packets.length,request,body:typeof body==='string'?body:Uint8Array.from(body),bytes});
  }
  visit(job.infants);
  return {jobId:job.requestId,packets};
}
// One-shot simulated execution. No public activation, live adapter or persistent queue.
// Preserve completed packets; stop immediately after any failure/uncertainty/cancellation.
function createRunner({send,timeoutMs,schedule,appVersion='5.15.0'}={}){
  if(typeof send!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>120000)fail('batchConfiguration');
  let used=false;
  return async function run(input,options={}){
    if(options.explicit!==true)fail('explicitConfirmationRequired');
    if(used)fail('batchAlreadyAttempted');
    const plan=prepare(input,options);used=true;
    const state=ledger(plan.packets),completed=[];
    for(const p of plan.packets){
      if(options.signal?.aborted){state.cancelPending();break;}
      state.transition(p.ordinal,'sending');
      const outcome=await attempt({dispatch:()=>send(p.request,p.body,{signal:options.signal}),schedule,timeoutMs,signal:options.signal});
      if(outcome.state!=='complete'){state.transition(p.ordinal,outcome.state==='failed'?'failed':outcome.state==='cancelled'?'cancelled':'uncertain');state.cancelPending();break;}
      let result;try{result=validate(p.request,outcome.value,{source:'simulated',referenceVersion:null,apiVersion:null,appVersion});}
      catch(_){state.transition(p.ordinal,'failed');state.cancelPending();break;}
      state.transition(p.ordinal,'complete');completed.push({ordinal:p.ordinal,result});
    }
    return {kind:'simulated-batch',jobId:plan.jobId,states:state.snapshot(),completed};
  };
}
module.exports={prepare,createRunner};
