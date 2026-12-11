'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('./workspace-controller.cjs'),P=require('./workspace-progress.cjs');
const id=n=>n.toString(16).padStart(32,'0');
const draft={growthProfile:'fenton',fentonConfirmed:true,fentonMode:'growth',ageMode:'pma',postmenstrualDays:'213',gender:'F',weight:'1350',weightUnit:'g',height:'39',heightUnit:'cm',headCircumference:'27',name:'SYNTHETIC'};
const entries=()=>[{child:{growthProfile:'who',caseId:'LOCAL'}},{child:{...draft}},{child:{growthProfile:'us'}},{child:{...draft,gender:'M'}}];
const reply=r=>({version:1,requestId:r.requestId,rows:r.infants.flatMap(i=>i.observations.map(o=>({infantId:i.infantId,observationId:o.observationId,metrics:Object.fromEntries(Object.keys(o.measures).map(k=>[k,{z:'-0.415',percentile:'34'}]))})))});
function harness(extra={}){
 let n=0,local=[],remote=[];
 const controller=C.createController({testOnly:true,localCalculate:d=>{assert.notEqual(d.growthProfile,'fenton');local.push(d);return {local:true};},send:async r=>{remote.push(r);return reply(r);},serialize:JSON.stringify,maxBytes:200000,tokenFactory:()=>id(++n),schedule:(f,ms)=>{let t=setTimeout(f,ms);return()=>clearTimeout(t);},...extra});
 return {controller,local,remote};
}
test('public controller hard disabled; no adapters accepted without explicit test mode',()=>{assert.equal(C.PUBLIC_ENABLED,false);assert.throws(()=>C.createController({}),/fentonDisabled/);});
test('explicit calculation only; mixed lot uses original local path and isolated Fenton result shape',async()=>{const h=harness(),e=entries(),before=JSON.stringify(e);await assert.rejects(h.controller.run(e,{online:true}),/explicitConfirmationRequired/);assert.equal(h.remote.length,0);const out=await h.controller.run(e,{explicit:true,online:true});assert.equal(h.local.length,2);assert.equal(h.remote.length,1);assert.equal(out.externalResults.length,2);assert.deepEqual(out.rows.map(r=>r.state),Array(4).fill('complete'));assert.equal(JSON.stringify(e),before);assert.equal(JSON.stringify(h.remote).includes('SYNTHETIC'),false);assert.equal(out.archivable,false);});
test('offline leaves Fenton uncalculated and local references work',async()=>{const h=harness();const out=await h.controller.run(entries(),{explicit:true,online:false});assert.equal(h.remote.length,0);assert.equal(h.local.length,2);assert.deepEqual(out.rows.map(r=>r.state),['complete','offline','complete','offline']);});
test('no fallback calculation on external uncertainty',async()=>{const h=harness({send:async()=>{throw Error('unknown');}});const out=await h.controller.run(entries(),{explicit:true,online:true});assert.equal(h.local.length,2);assert.deepEqual(out.rows.map(r=>r.state),['complete','uncertain','complete','uncertain']);assert.equal(out.externalResults.length,0);});
test('duplicate click refused, obsolete workspace response discarded',async()=>{let finish,start;const started=new Promise(r=>start=r),h=harness({send:r=>new Promise(resolve=>{finish=()=>resolve(reply(r));start();})});let current=true;const p=h.controller.run(entries(),{explicit:true,online:true,isCurrent:()=>current});await started;await assert.rejects(h.controller.run(entries(),{explicit:true,online:true}),/calculationBusy/);current=false;finish();assert.equal((await p).kind,'discarded-stale-run');});
test('progress does not expose values or names and status callback cannot break calculation',async()=>{const h=harness();let seen=[];const out=await h.controller.run(entries(),{explicit:true,online:true,onProgress:p=>{seen.push(p);throw Error('view error');}});assert.equal(out.externalResults.length,2);assert.ok(seen.length>2);assert.equal(JSON.stringify(seen).includes('SYNTHETIC'),false);assert.equal(seen.at(-1).complete,4);});
test('cancel after dispatch leaves uncertain rows, no local fallback',async()=>{let start;const started=new Promise(r=>start=r),h=harness({send:()=>{start();return new Promise(()=>{});}});let p=h.controller.run(entries(),{explicit:true,online:true});await started;h.controller.cancel();const out=await p;assert.deepEqual(out.rows.map(r=>r.state),['complete','uncertain','complete','uncertain']);});
test('localized progress skeleton and status; bounded pagination',()=>{const rows=Array.from({length:10},(_,index)=>({index,state:'calculating'}));const h=P.render({lang:'ar',rows,busy:true});assert.match(h,/dir="rtl"/);assert.match(h,/aria-busy="true"/);assert.match(h,/aria-live="polite"/);assert.equal((h.match(/<tr>/g)||[]).length,9);assert.doesNotMatch(h,/<script/);assert.throws(()=>P.render({rows:[{index:0,state:'<script>'}]}),/progressRow/);});

test('uncertain result blocks a fresh request within the same controller',async()=>{let h=harness({send:async()=>{throw Error('lost');}});await h.controller.run(entries(),{explicit:true,online:true});await assert.rejects(h.controller.run(entries(),{explicit:true,online:true}),/uncertainRequiresResolution/);});

test('guarded dispatch uses real local engines, no duplicate send, and local work survives uncertainty',async()=>{
 if(!globalThis.crypto)globalThis.crypto=require('node:crypto').webcrypto;
 const {GrowthEngine}=require('../../src/js/services/growth-engine.js');
 const engine=new GrowthEngine(require('../../src/data/who-official.json'),require('../../src/data/who-2007.json'),require('../../src/data/who-additional.json'),require('../../src/data/cdc-growth.json'));
 const local=[{growthProfile:'who',ageMode:'totalMonths',ageTotalMonths:'18',gender:'F',weight:'10000',height:'80',position:'L',oedema:'n'},{growthProfile:'who',ageMode:'totalMonths',ageTotalMonths:'84',gender:'M',weight:'23000',height:'120',position:'H',oedema:'n'},{growthProfile:'us',ageMode:'totalMonths',ageTotalMonths:'36',gender:'F',weight:'14500',height:'95',position:'H',oedema:'n'},{growthProfile:'intergrowth',ageMode:'pma',postmenstrualDays:'245',gender:'F',weight:'2000',height:'43',headCircumference:'30',position:'L',oedema:'n'}];
 const baseline=local.map(d=>engine.calculate(d).result),expected=['WHO2006','WHO2007','CDC2000','INTERGROWTH2015'];
 assert.deepEqual(baseline.map(r=>r.referenceFamily),expected);
 const L=require('./visit-lock-dispatch.cjs');let locked=false,dispatches=0,retains=0,finish=[],n=0;
 const locks={claim:async()=>{if(locked)throw Error('visitLockUnresolved');locked=true;return true;},begin:async()=>true,finish:async(_,state)=>{finish.push(state);if(state!=='uncertain')locked=false;return true;}};
 const dispatcher=L.create({testOnly:true,locks,resolveVisits:()=>[id(500)],send:async r=>{dispatches++;return reply(r);},validate:async(_,r)=>r,retain:async()=>{retains++;return false;},schedule:(f,ms)=>{const t=setTimeout(f,ms);return()=>clearTimeout(t);}});
 const controller=C.createController({testOnly:true,localCalculate:d=>engine.calculate(d),guardedDispatch:(r,_,o)=>{assert.equal(o.links.length,1);return dispatcher.run(r,{...o,explicit:true});},serialize:JSON.stringify,maxBytes:200000,tokenFactory:()=>id(++n),schedule:(f,ms)=>{const t=setTimeout(f,ms);return()=>clearTimeout(t);}});
 const e=[...local.map(child=>({child})),{child:draft}];
 const run=await controller.run(e,{explicit:true,online:true});assert.equal(dispatches,1);assert.equal(retains,1);assert.deepEqual(finish,['uncertain']);assert.equal(run.externalResults.length,0);assert.equal(run.rows.at(-1).state,'uncertain');
 for(let i=0;i<baseline.length;i++){const actual=run.localResults[i].result.result;assert.equal(actual.referenceFamily,expected[i]);assert.deepEqual(actual.weightForAge,baseline[i].weightForAge);assert.deepEqual(actual.heightForAge,baseline[i].heightForAge);}
 await assert.rejects(controller.run(e,{explicit:true,online:true}),/uncertainRequiresResolution/);
 const offline=await controller.run(e,{explicit:true,online:false});assert.equal(offline.localResults.length,4);assert.equal(offline.rows.at(-1).state,'offline');
 const localOnly=await controller.run(e.slice(0,-1),{explicit:true,online:true});assert.equal(localOnly.localResults.length,4);assert.equal(dispatches,1);
});
