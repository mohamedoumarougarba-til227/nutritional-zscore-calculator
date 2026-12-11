'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{create}=require('./visit-lock-dispatch.cjs');
const id=n=>n.toString(16).padStart(32,'0'),visit=id(99),input=n=>({version:1,mode:'growth',requestId:id(n),infants:[{infantId:id(2),sex:'F',observations:[{observationId:id(3),ageDays:213,measures:{weightG:'1350'}}]}]});
function setup(extra={}){let active=false,seen=new Set(),calls=0,states=[];const locks={claim:async i=>{if(active)throw Error('visitLockUnresolved');if(seen.has(i))throw Error('visitLockReplay');seen.add(i);active=true;return true;},begin:async()=>true,finish:async(_,s)=>{states.push(s);if(s!=='uncertain')active=false;return true;}};const make=()=>create({testOnly:true,locks,resolveVisits:()=>[visit],send:async()=>{calls++;return 42;},validate:(_,v)=>v,schedule:(f,ms)=>{let t=setTimeout(f,ms);return()=>clearTimeout(t);},timeoutMs:20,...extra});return {make,locks,calls:()=>calls,states};}
test('uncertain visit blocks fresh request ID across controller recreation',async()=>{let late;const h=setup({send:()=>new Promise(r=>late=r)});assert.equal((await h.make().run(input(1),{explicit:true})).state,'uncertain');late(42);await assert.rejects(h.make().run(input(4),{explicit:true}),/visitLockUnresolved/);assert.deepEqual(h.states,['uncertain']);});
test('validated completion permits explicit fresh calculation, not old request replay',async()=>{let h=setup();assert.equal((await h.make().run(input(1),{explicit:true})).value,42);await assert.rejects(h.make().run(input(1),{explicit:true}),/visitLockReplay/);assert.equal((await h.make().run(input(4),{explicit:true})).state,'complete');assert.equal(h.calls(),2);});
test('invalid upstream response conservatively keeps visit locked',async()=>{let h=setup({validate:()=>{throw Error('invalid');}});assert.equal((await h.make().run(input(1),{explicit:true})).state,'uncertain');await assert.rejects(h.make().run(input(4),{explicit:true}),/visitLockUnresolved/);});
test('pre-dispatch cancellation releases only known unsent claim',async()=>{const c=new AbortController(),h=setup();const claim=h.locks.claim;h.locks.claim=async(...a)=>{const v=await claim(...a);c.abort();return v;};assert.equal((await h.make().run(input(1),{explicit:true,signal:c.signal})).state,'cancelled');assert.equal(h.calls(),0);assert.deepEqual(h.states,['notSent']);});
test('mapping mismatch and missing confirmation refuse dispatch',async()=>{let h=setup({resolveVisits:()=>[]});await assert.rejects(h.make().run(input(1),{explicit:true}),/visitLockMapping/);await assert.rejects(h.make().run(input(1)),/explicitConfirmationRequired/);assert.equal(h.calls(),0);});

test('integrated retention awaits async verification and durable acknowledgement before release',async()=>{
 const events=[],h=setup({validate:async(_,v)=>{events.push('verify');return {value:v};},retain:async(req,value,{visits,isCurrent})=>{assert.equal(value.value,42);assert.deepEqual(visits,[visit]);assert.equal(isCurrent(),true);events.push('durable-readback');return true;}});
 const old=h.locks.finish;h.locks.finish=async(...args)=>{events.push('finish');return old(...args);};
 assert.equal((await h.make().run(input(1),{explicit:true})).state,'complete');assert.deepEqual(events,['verify','durable-readback','finish']);
});
test('lost persistence acknowledgement or changed visit keeps lock and suppresses result',async()=>{
 for(const retain of [async()=>false,async()=>{throw Error('ack-lost');}]){
  const h=setup({retain});const out=await h.make().run(input(1),{explicit:true});assert.equal(out.state,'uncertain');assert.equal(Object.hasOwn(out,'value'),false);await assert.rejects(h.make().run(input(4),{explicit:true}),/visitLockUnresolved/);
 }
 let current=true;const h=setup({retain:async()=>{current=false;return true;}});
 assert.equal((await h.make().run(input(1),{explicit:true,isCurrent:()=>current})).state,'uncertain');assert.deepEqual(h.states,['uncertain']);
});
test('failed completion acknowledgement never returns a successful value or retries send',async()=>{
 const h=setup({retain:async()=>true});h.locks.finish=async()=>{throw Error('ack-lost');};
 await assert.rejects(h.make().run(input(1),{explicit:true}),/ack-lost/);assert.equal(h.calls(),1);await assert.rejects(h.make().run(input(4),{explicit:true}),/visitLockUnresolved/);
});
