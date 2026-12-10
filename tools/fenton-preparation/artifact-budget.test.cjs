'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{createArtifacts}=require('./artifact-state.cjs');
const id=n=>n.toString(16).padStart(32,'0'),desc=n=>({kind:'pdf',id:id(n)});
test('byte limit and cache total apply to optional documents, immutable copies',async()=>{
 const q=createArtifacts({maxArtifactBytes:5,maxCacheBytes:8,load:async()=>Uint8Array.from([1,2,3,4,5]),check:()=>true});
 q.attach({requestId:id(1),explicit:true,descriptors:[desc(2),desc(3)]});
 const s=await q.prefetch();assert.deepEqual(s.entries.map(e=>e.state),['ready','unavailable']);const b=q.get(id(2));b[0]=99;assert.equal(q.get(id(2))[0],1);
});
test('UTF-8 size and oversize response rejected without cache write',async()=>{
 const q=createArtifacts({maxArtifactBytes:5,maxCacheBytes:8,load:async()=> 'ééé',check:()=>true});
 q.attach({requestId:id(1),explicit:true,descriptors:[desc(2)]});
 assert.equal((await q.prefetch()).entries[0].state,'unavailable');assert.throws(()=>q.get(id(2)),/artifactNotReady/);
});
test('abandoned loader blocks further downloads including after reset until it settles',async()=>{
 let release,started,calls=0;const ready=new Promise(r=>started=r);
 const q=createArtifacts({timeoutMs:15,load:()=>{calls++;if(calls===1){started();return new Promise(r=>release=r);}return 'ok';},check:()=>true});
 q.attach({requestId:id(1),explicit:true,descriptors:[desc(2)]});const p=q.prefetch();await ready;await p;
 q.attach({requestId:id(3),explicit:true,descriptors:[desc(4)]});await q.prefetch();assert.equal(calls,1);
 release('late');await Promise.resolve();await Promise.resolve();
 q.attach({requestId:id(5),explicit:true,descriptors:[desc(6)]});await q.prefetch();assert.equal(calls,2);assert.equal(q.get(id(6)),'ok');
});
