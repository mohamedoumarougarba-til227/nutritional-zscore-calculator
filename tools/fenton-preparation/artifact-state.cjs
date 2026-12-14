'use strict';
const {fail,token}=require('./contract.cjs');
const KINDS=['csv','pdf','jpg'];
// Result-ready and document-ready are independent. The browser receives only opaque artifact IDs,
// never upstream URLs. This is a test seam; no actual provider or public gateway is configured.
function createArtifacts({load,check,timeoutMs=15000,maxArtifacts=12,maxArtifactBytes=8*1024*1024,maxCacheBytes=16*1024*1024}={}){
  if(typeof load!=='function'||typeof check!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>60000||!Number.isSafeInteger(maxArtifacts)||maxArtifacts<1||maxArtifacts>30)fail('artifactConfiguration');
  if(!Number.isSafeInteger(maxArtifactBytes)||maxArtifactBytes<1||maxArtifactBytes>16*1024*1024||!Number.isSafeInteger(maxCacheBytes)||maxCacheBytes<maxArtifactBytes||maxCacheBytes>64*1024*1024)fail('artifactConfiguration');
  let current=null,sequence=0,inFlight=0;
  const size=value=>typeof value==='string'?new TextEncoder().encode(value).byteLength:value instanceof Uint8Array?value.byteLength:-1;
  const copy=value=>value instanceof Uint8Array?Uint8Array.from(value):value;
  function reset(){
    current?.controller.abort();current=null;sequence++;
  }
  function attach({requestId,descriptors,explicit=false}={}){
    if(explicit!==true)fail('explicitConfirmationRequired');
    token(requestId);
    if(!Array.isArray(descriptors)||descriptors.length>maxArtifacts)fail('artifactDescriptors');
    const ids=new Set();
    const entries=descriptors.map(d=>{
      if(!d||Object.keys(d).length!==2||!KINDS.includes(d.kind))fail('artifactDescriptors');
      token(d.id);if(ids.has(d.id))fail('artifactDuplicate');ids.add(d.id);
      return {id:d.id,kind:d.kind,state:'pending',value:null};
    });
    reset();current={requestId,entries,controller:new AbortController(),generation:sequence,running:false,bytes:0};return snapshot();
  }
  function snapshot(){return current?{requestId:current.requestId,entries:current.entries.map(({id,kind,state})=>({id,kind,state}))}:null;}
  async function prefetch(){
    const job=current;if(!job||job.running)fail('artifactState');
    job.running=true;
    try{
      // Bounded serial loads: CSV first, then visual documents. No retry, no new calculation.
      for(const entry of [...job.entries].sort((a,b)=>KINDS.indexOf(a.kind)-KINDS.indexOf(b.kind))){
        if(current!==job||job.controller.signal.aborted)break;
        if(entry.state!=='pending')continue;
        // A timed-out loader that ignores abort retains its slot until it really settles.
        // Do not start another transfer or discard this accounting on reset.
        if(inFlight||job.bytes>=maxCacheBytes){entry.state='unavailable';continue;}
        entry.state='loading';
        const controller=new AbortController(),abort=()=>controller.abort();job.controller.signal.addEventListener('abort',abort,{once:true});
        if(job.controller.signal.aborted)abort();
        let timer;
        try{
          const value=await new Promise((resolve,reject)=>{
            const stop=()=>reject(Error('artifactCancelledOrTimeout'));
            controller.signal.addEventListener('abort',stop,{once:true});
            if(controller.signal.aborted){stop();return;}
            timer=setTimeout(()=>controller.abort(),timeoutMs);
            inFlight++;
            Promise.resolve().then(()=>{if(controller.signal.aborted)throw Error('artifactCancelledOrTimeout');return load({requestId:job.requestId,id:entry.id,kind:entry.kind,signal:controller.signal,maxBytes:Math.min(maxArtifactBytes,maxCacheBytes-job.bytes)});}).then(value=>{inFlight--;resolve(value);},error=>{inFlight--;reject(error);});
          });
          if(current!==job||controller.signal.aborted)break;
          const n=size(value);if(n<1||n>maxArtifactBytes||job.bytes+n>maxCacheBytes)fail('artifactSize');
          if(check(entry.kind,copy(value))!==true)fail('artifactInvalid');
          entry.value=copy(value);job.bytes+=n;entry.state='ready';
        }catch(_){if(current===job)entry.state='unavailable';}
        finally{clearTimeout(timer);job.controller.signal.removeEventListener('abort',abort);}
      }
    }finally{job.running=false;}
    return snapshot();
  }
  function get(id){const e=current?.entries.find(x=>x.id===id);if(!e||e.state!=='ready')fail('artifactNotReady');return copy(e.value);}
  return Object.freeze({attach,prefetch,snapshot,get,reset});
}
module.exports={createArtifacts};
