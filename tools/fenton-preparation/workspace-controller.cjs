'use strict';
const {prepareLot}=require('./workspace-bridge.cjs'),{prepare}=require('./batch-client.cjs'),{validate}=require('./results.cjs'),{attempt}=require('./request-control.cjs'),{fail,token}=require('./contract.cjs');
const clone=x=>JSON.parse(JSON.stringify(x));
// Source-only integration controller. Production use intentionally disabled.
// Caller must provide an isolated synthetic harness; no adapter is imported from the browser,
// no real transport, persistence, or mutation of WorkspaceApp.state.
const PUBLIC_ENABLED=false;
function createController({testOnly=false,localCalculate,send,guardedDispatch,serialize,maxBytes,tokenFactory,schedule,timeoutMs=15000,appVersion='5.15.0'}={}){
  if(testOnly!==true)fail('fentonDisabled');
  for(const f of [localCalculate,serialize,tokenFactory,schedule])if(typeof f!=='function')fail('controllerConfiguration');
  if((typeof send==='function')===(typeof guardedDispatch==='function'))fail('controllerConfiguration');
  let active=null,used=new Set(),uncertain=false;
  async function run(entries,{explicit=false,online=false,isCurrent=()=>true,onProgress=()=>{}}={}){
    if(explicit!==true)fail('explicitConfirmationRequired');
    if(active)fail('calculationBusy');
    if(typeof isCurrent!=='function'||typeof onProgress!=='function'||!Array.isArray(entries))fail('controllerConfiguration');
    const fresh=()=>{const id=token(tokenFactory());if(used.has(id)||used.size>=1000000)fail('correlation');used.add(id);return id;};
    // Full snapshot before any asynchronous operation; no identity sent to remote.
    const snapshot=clone(entries),plan=prepareLot(snapshot,{tokenFactory:fresh});
    // A previously uncertain external request must not disable local-only/offline work.
    if(uncertain&&online===true&&plan.requests.length)fail('uncertainRequiresResolution');
    const packets=online===true?plan.requests.flatMap(r=>prepare(r,{serialize,maxBytes,tokenFactory:fresh}).packets):[];
    const links=new Map(plan.links.map(x=>[x.observationId,x.index])),correlations=new Map(plan.links.map(x=>[x.observationId,x]));
    const localSet=new Set(plan.local);
    const rows=snapshot.map((_,index)=>({index,state:'pending',family:localSet.has(index)?'local':'FENTON2025'}));
    const job={controller:new AbortController(),rows,localResults:new Map(),externalResults:new Map()};
    active=job;
    // Bound full snapshot notifications for large lots; final state always emitted.
    const stride=Math.max(1,Math.ceil(rows.length/128));let changes=0;
    const progress=(force=false)=>{if(!force&&++changes%stride!==0)return;try{onProgress({rows:rows.map(x=>({...x})),complete:rows.filter(x=>x.state==='complete').length,total:rows.length});}catch(_){}};
    const current=()=>active===job&&!job.controller.signal.aborted&&isCurrent()===true;
    function cancelPending(){for(const r of rows)if(r.state==='pending')r.state='cancelled';}
    function finish(){
      if(!isCurrent())return {kind:'discarded-stale-run',rows:[],localResults:[],externalResults:[]};
      for(const r of rows)if(r.state==='calculating')r.state='cancelled';
      cancelPending();progress(true);
      return {kind:'synthetic-workspace-run',rows:clone(rows),localResults:[...job.localResults].map(([index,result])=>({index,result})),externalResults:[...job.externalResults].map(([index,result])=>({index,result})),archivable:false};
    }
    try{
      progress(true);
      for(const index of plan.local){
        if(!current())return finish();
        rows[index].state='calculating';
        try{const result=await localCalculate(clone(snapshot[index].child));if(!current())return finish();job.localResults.set(index,result);rows[index].state='complete';}
        catch(_){if(!current())return finish();rows[index].state='failed';}
        progress();
      }
      if(online!==true){for(const link of plan.links)rows[link.index].state='offline';return finish();}
      for(const packet of packets){
        if(!current())break;
        const ids=packet.request.infants.flatMap(i=>i.observations.map(o=>o.observationId)),indices=ids.map(id=>links.get(id));
        if(indices.some(i=>i===undefined))fail('responseCorrelation');
        for(const index of indices)rows[index].state='calculating';progress();
        let outcome;
        if(guardedDispatch){
          // The durable dispatcher owns the send deadline and completion barrier;
          // do not wrap it in a second timeout which could hide ongoing storage.
          try{
            outcome=await guardedDispatch(clone(packet.request),packet.body,{signal:job.controller.signal,isCurrent:current,links:ids.map(id=>clone(correlations.get(id)))});
            if(!outcome||!['complete','uncertain','cancelled','failed'].includes(outcome.state)||outcome.archivable!==false)fail('controllerDispatch');
          }catch(_){outcome={state:'uncertain'};}
        }else outcome=await attempt({dispatch:()=>send(packet.request,packet.body,{signal:job.controller.signal}),schedule,timeoutMs,signal:job.controller.signal});
        if(outcome.state==='uncertain')uncertain=true;
        if(!isCurrent()){if(outcome.state!=='cancelled'&&outcome.state!=='failed')uncertain=true;return finish();}
        if(outcome.state!=='complete'){
          for(const index of indices)rows[index].state=outcome.state==='uncertain'?'uncertain':outcome.state==='cancelled'?'cancelled':'failed';
          break;
        }
        let result;try{result=validate(packet.request,outcome.value,{source:'simulated',referenceVersion:null,apiVersion:null,appVersion});}
        catch(_){if(guardedDispatch)uncertain=true;for(const index of indices)rows[index].state=guardedDispatch?'uncertain':'failed';break;}
        if(!current()){uncertain=true;for(const index of indices)rows[index].state='uncertain';break;}
        for(const r of result.rows){
          const index=links.get(r.observationId);job.externalResults.set(index,{mode:result.mode,provenance:result.provenance,row:r});rows[index].state='complete';
        }
        progress();
      }
      return finish();
    }finally{if(active===job)active=null;}
  }
  function cancel(){active?.controller.abort();}
  return Object.freeze({run,cancel});
}
module.exports={PUBLIC_ENABLED,createController};
