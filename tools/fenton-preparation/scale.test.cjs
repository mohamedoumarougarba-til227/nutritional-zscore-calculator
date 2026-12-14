'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const {normalize}=require('./contract.cjs'),{prepare}=require('./batch-client.cjs'),{validate}=require('./results.cjs'),{createController}=require('./workspace-controller.cjs');
const id=n=>n.toString(16).padStart(32,'0');
function lot(infants,visits){
 let n=1;return {version:1,mode:'growth',requestId:id(n++),infants:Array.from({length:infants},()=>({infantId:id(n++),sex:'F',birthGestationalDays:196,observations:Array.from({length:visits},(_,j)=>({observationId:id(n++),ageDays:196+j,chronologicalDays:j,measures:{weightG:'1350.000',lengthCm:'39.00',headCm:'27.00'}}))}))};
}
test('50,000 synthetic observations split by actual UTF8 bytes, preserving each longitudinal series and exact correlation',()=>{
 const input=lot(5000,10);let n=100000,start=performance.now(),pack=prepare(input,{serialize:JSON.stringify,maxBytes:1000000,tokenFactory:()=>id(++n)}).packets;
 const seen=new Set(),rows=new Set();let total=0;
 for(const p of pack){
  assert.equal(Buffer.byteLength(p.body),p.bytes);assert.ok(p.bytes<=1000000);
  for(const i of p.request.infants){assert.ok(!seen.has(i.infantId));seen.add(i.infantId);assert.equal(i.observations.length,10);for(const o of i.observations){assert.ok(!rows.has(o.observationId));rows.add(o.observationId);total++;}}
  const raw={version:1,requestId:p.request.requestId,rows:p.request.infants.flatMap(i=>i.observations.map(o=>({infantId:i.infantId,observationId:o.observationId,metrics:{weightG:{z:'-0.4150',percentile:'34'},lengthCm:{z:'-0.1700',percentile:'43'},headCm:{z:'-0.4670',percentile:'32'}}})))};
  const result=validate(p.request,raw,{source:'simulated',referenceVersion:null,apiVersion:null,appVersion:'5.15.0'});assert.equal(result.rows.length,raw.rows.length);
 }
 assert.equal(total,50000);assert.equal(seen.size,5000);assert.equal(rows.size,50000);
 console.log('Synthetic scale: '+total+' observations; '+pack.length+' packets; '+Math.round(performance.now()-start)+' ms (local preparation/validation, not provider latency)');
});
test('one observation above local 50,000 row boundary rejected',()=>{const x=lot(5000,10);x.infants.push({infantId:id(999999),sex:'F',observations:[{observationId:id(999998),ageDays:213,measures:{weightG:'1350'}}]});assert.throws(()=>normalize(x),/rowCount/);});
test('large mixed lot retains local work offline and bounds progress snapshots',async()=>{
 const n=5000,entries=Array.from({length:n},(_,i)=>({child:i%10===0?{growthProfile:'fenton',fentonConfirmed:true,fentonMode:'growth',ageMode:'pma',postmenstrualDays:'213',gender:'F',weight:'1350'}:{growthProfile:'who'}}));
 let remote=0,local=0,notices=0,token=0,last;
 const c=createController({testOnly:true,localCalculate:()=>{local++;return {local:true};},send:()=>{remote++;},serialize:JSON.stringify,maxBytes:1000000,tokenFactory:()=>id(++token),schedule:()=>()=>{}});
 const out=await c.run(entries,{explicit:true,online:false,onProgress:p=>{notices++;last=p;}});
 assert.equal(local,4500);assert.equal(remote,0);assert.equal(out.rows.filter(r=>r.state==='offline').length,500);assert.equal(last.complete,4500);assert.ok(notices<=130);
 console.log('Synthetic mixed lot: '+n+' visits; '+notices+' progress notifications; 0 remote calls');
});
