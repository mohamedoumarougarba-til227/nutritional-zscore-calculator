'use strict';
const {fail,token}=require('./contract.cjs');
const KINDS=['csv','pdf','jpg'];
// Result-ready and document-ready are independent. The browser receives only opaque artifact IDs,
// never upstream URLs. This is a test seam; no actual provider or public gateway is configured.
function createArtifacts({load,check,timeoutMs=15000,maxArtifacts=12}={}){
  if(typeof load!=='function'||typeof check!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>60000||!Number.isSafeInteger(maxArtifacts)||maxArtifacts<1||maxArtifacts>30)fail('artifactConfiguration');
  let current=null,sequence=0;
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
    reset();current={requestId,entries,controller:new AbortController(),generation:sequence,running:false};return snapshot();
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
            Promise.resolve().then(()=>{if(controller.signal.aborted)throw Error('artifactCancelledOrTimeout');return load({requestId:job.requestId,id:entry.id,kind:entry.kind,signal:controller.signal});}).then(resolve,reject);
          });
          if(current!==job||controller.signal.aborted)break;
          if(check(entry.kind,value)!==true)fail('artifactInvalid');
          entry.value=value;entry.state='ready';
        }catch(_){if(current===job)entry.state='unavailable';}
        finally{clearTimeout(timer);job.controller.signal.removeEventListener('abort',abort);}
      }
    }finally{job.running=false;}
    return snapshot();
  }
  function get(id){const e=current?.entries.find(x=>x.id===id);if(!e||e.state!=='ready')fail('artifactNotReady');return e.value;}
  return Object.freeze({attach,prefetch,snapshot,get,reset});
}
module.exports={createArtifacts};
