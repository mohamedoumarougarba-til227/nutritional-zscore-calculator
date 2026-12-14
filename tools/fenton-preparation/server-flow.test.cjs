'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFlow,PUBLIC_ENABLED}=require('./server-flow.cjs'),{createAdmission}=require('./server-admission.cjs'),{create}=require('./anonymous-ingress.cjs'),{attempt}=require('./request-control.cjs');
const id=n=>n.toString(16).padStart(32,'0');
const origin='https://example.invalid',meta={method:'POST',origin,fetchSite:'same-origin',contentType:'application/json',trustedEdge:true,network:'fixture-network'};
const encode=x=>new TextEncoder().encode(JSON.stringify(x));
const request=id=>({version:1,mode:'growth',requestId:id,infants:[{infantId:'a'.repeat(32),sex:'F',observations:[{observationId:'b'.repeat(32),ageDays:213,measures:{weightG:'1350.00'}}]}]});
const response=r=>encode({version:1,requestId:r.requestId,rows:[{infantId:r.infants[0].infantId,observationId:r.infants[0].observations[0].observationId,metrics:{weightG:{z:'-0.4150',percentile:'34',delta:'-0.190'}}}]});
async function setup(options={}){
 let calls=0,ledger=new Map(),tickets=new Map(),events=[];
 const ingress=create({testOnly:true,secret:Buffer.alloc(32,1),origin,challenge:async()=>true,admitIssue:async()=>true,random:()=>id(99)});
 const cookie=(await ingress.issue(meta,'fixture')).cookie.split(';')[0].split('=')[1];
 const recordTicket=async x=>{if(tickets.has(x.requestId))return 'duplicate';tickets.set(x.requestId,x);return 'issued';};
 const reserve=async x=>{events.push('reserve');if(tickets.get(x.requestId)?.ticketHash!==x.ticketHash)return 'ticket';if(ledger.has(x.requestId))return 'duplicate';ledger.set(x.requestId,'active');return 'reserved';};
 const finish=async x=>{events.push(x.outcome);ledger.set(x.requestId,x.outcome);return 'finished';};
 const makeAdmission=()=>createAdmission({testOnly:true,secret:Buffer.alloc(32,2),recordTicket,reserve:options.reserve||reserve,finish:options.finish||finish});
 const make=()=>createFlow({testOnly:true,ingress,admission:makeAdmission(),adapter:async(r,o)=>{calls++;events.push('send');return options.adapter?options.adapter(r,o):response(r);},timeoutMs:1000,storeTimeoutMs:1000,...options.flow});
 let flow=make();
 const req=request(id(1)),ticket=await flow.issue(meta,cookie,encode(req),{explicit:true}),args={meta,cookie,ticket,explicit:true};
 return {flow,make,ledger,tickets,events,args,req,bytes:encode(req),calls:()=>calls};
}
test('integrated flow is hard disabled outside test seam',()=>{assert.equal(PUBLIC_ENABLED,false);assert.throws(()=>createFlow({}),/fentonDisabled/);});
test('anonymous session, signed ticket, admission, dispatch, exact result, settlement, replay across new controller',async()=>{const h=await setup();const r=await h.flow.run(h.bytes,h.args);assert.equal(r.provenance.source,'simulated');assert.equal(r.rows[0].metrics.weightG.z,'-0.4150');assert.deepEqual(h.events,['reserve','send','settled']);await assert.rejects(h.make().run(h.bytes,h.args),/quotaUnavailable/);assert.equal(h.calls(),1);});
test('invalid origin, input size, invalid UTF8, wrong ticket and no explicit calculation never dispatch',async()=>{let h=await setup({flow:{maxInputBytes:2048}});await assert.rejects(h.flow.run(h.bytes,{...h.args,explicit:false}),/explicitConfirmationRequired/);await assert.rejects(h.flow.run(h.bytes,{...h.args,meta:{...meta,origin:'https://evil.invalid'}}),/anonymousOrigin/);await assert.rejects(h.flow.run(new Uint8Array(2049),h.args),/flowInputSize/);await assert.rejects(h.flow.run(Uint8Array.from([255]),h.args),/flowInput/);await assert.rejects(h.flow.run(h.bytes,{...h.args,ticket:'bad'}),/quotaUnavailable/);assert.equal(h.calls(),0);assert.equal(h.ledger.size,0);});
test('timeout after dispatch retains uncertainty, aborts transport and ignores late result',async()=>{let resolve,signal;const h=await setup({adapter:(r,o)=>{signal=o.signal;return new Promise(x=>resolve=()=>x(response(r)));},flow:{timeoutMs:20}});await assert.rejects(h.flow.run(h.bytes,h.args),/upstreamUncertain/);assert.equal(signal.aborted,true);assert.equal(h.ledger.get(h.req.requestId),'uncertain');resolve();await Promise.resolve();await assert.rejects(h.make().run(h.bytes,h.args),/quotaUnavailable/);assert.equal(h.calls(),1);});
test('admission acknowledgement lost: no upstream dispatch even after a late commit',async()=>{let resolve;const h=await setup({reserve:()=>new Promise(r=>resolve=r),flow:{storeTimeoutMs:20}});await assert.rejects(h.flow.run(h.bytes,h.args),/quotaUnavailable/);resolve('reserved');await Promise.resolve();assert.equal(h.calls(),0);});
test('settlement failure suppresses calculated result and never retries',async()=>{let n=0;const h=await setup({finish:async()=>{n++;throw Error('secret database detail');}});await assert.rejects(h.flow.run(h.bytes,h.args),/quotaUnavailable/);assert.equal(h.calls(),1);assert.equal(n,1);assert.equal(h.ledger.get(h.req.requestId),'active');});
test('oversized and malformed response is not a numerical result, reservation stays spent',async()=>{for(const adapter of [()=>new Uint8Array(2049),()=>Uint8Array.from([255]),()=>encode({version:1,requestId:id(1),rows:[]})]){const h=await setup({adapter,flow:{maxResponseBytes:2048}});await assert.rejects(h.flow.run(h.bytes,h.args),/flowResponseSize|flowResponse|responseCount/);assert.equal(h.ledger.get(h.req.requestId),'settled');}});
test('pre-abort does not reserve, post-dispatch cancellation remains uncertain',async()=>{let h=await setup(),c=new AbortController();c.abort();await assert.rejects(h.flow.run(h.bytes,{...h.args,signal:c.signal}),/cancelled/);assert.equal(h.ledger.size,0);let started;const p=new Promise(r=>started=r);h=await setup({adapter:()=>{started();return new Promise(()=>{});}});c=new AbortController();const run=h.flow.run(h.bytes,{...h.args,signal:c.signal});await p;c.abort();await assert.rejects(run,/upstreamUncertain/);assert.equal(h.ledger.get(h.req.requestId),'uncertain');});
test('scheduler cleanup failure cannot erase a completed or uncertain outcome',async()=>{const schedule=()=>()=>{throw Error('cleanup');};assert.deepEqual(await attempt({dispatch:()=>42,schedule,timeoutMs:5}),{state:'complete',value:42});assert.deepEqual(await attempt({dispatch:()=>{throw Error('lost');},schedule,timeoutMs:5}),{state:'uncertain'});});

test('explicit bound issuance and payload substitution rejected before compute reservation',async()=>{
 const h=await setup(),fresh=request(id(2));
 await assert.rejects(h.flow.issue(meta,h.args.cookie,encode(fresh)),/explicitConfirmationRequired/);
 await assert.rejects(h.flow.issue(meta,h.args.cookie,Uint8Array.from([255]),{explicit:true}),/flowInput/);
 const altered=structuredClone(h.req);altered.infants[0].observations[0].measures.weightG='1400';
 await assert.rejects(h.flow.run(encode(altered),h.args),/quotaUnavailable/);
 assert.equal(h.calls(),0);assert.equal(h.ledger.size,0);assert.equal(h.tickets.size,1);
 await assert.rejects(h.make().issue(meta,h.args.cookie,h.bytes,{explicit:true}),/quotaUnavailable/);
 assert.equal((await h.flow.run(h.bytes,h.args)).provenance.source,'simulated');
});
