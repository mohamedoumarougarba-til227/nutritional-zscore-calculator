'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{createAdmission,PUBLIC_ENABLED}=require('./server-admission.cjs');
const id=n=>n.toString(16).padStart(32,'0');
const ctx={actor:'verified-synthetic-session',network:'verified-synthetic-network',verified:true};
const input={version:1,mode:'growth',requestId:id(1),infants:[{infantId:id(2),sex:'F',observations:[{observationId:id(3),ageDays:213,measures:{weightG:'1350'}}]}]};
function setup(overrides={}){let clock=1000,calls=[],seen=new Set(),tickets=new Map();const a=createAdmission({testOnly:true,secret:Buffer.alloc(32,7),now:()=>clock,recordTicket:async x=>{if(tickets.has(x.requestId))return 'duplicate';tickets.set(x.requestId,x);return 'issued';},reserve:async x=>{calls.push(x);if(tickets.get(x.requestId)?.ticketHash!==x.ticketHash)return 'ticket';if(seen.has(x.requestId))return 'duplicate';seen.add(x.requestId);return 'reserved';},finish:async x=>{calls.push(x);return 'finished';},...overrides});return {a,calls,tickets,tick:n=>clock+=n};}
test('server admission hard disabled outside fixture',()=>{assert.equal(PUBLIC_ENABLED,false);assert.throws(()=>createAdmission({}),/fentonDisabled/);});
test('signed ticket binds request actor and network, raw actor labels not stored',async()=>{const {a,calls}=setup(),t=await a.issue(input,ctx);let p=await a.admit(input,t,ctx);assert.equal(p.allowed,true);assert.equal(calls[0].rows,1);assert.match(calls[0].actor,/^[a-f0-9]{64}$/);assert.equal(JSON.stringify(calls).includes('synthetic'),false);await p.release('uncertain');assert.equal(calls[1].outcome,'uncertain');await assert.rejects(p.release('settled'),/quotaReservation/);});
test('ticket tamper, other actor, network and unverified ingress rejected before reserve',async()=>{let {a,calls}=setup(),t=await a.issue(input,ctx);for(const c of [{...ctx,actor:'other'},{...ctx,network:'other'},{...ctx,verified:false}])await assert.rejects(a.admit(input,t,c),/ticketInvalid|untrustedIngress/);await assert.rejects(a.admit(input,t.slice(0,-1)+(t.endsWith('0')?'1':'0'),ctx),/ticketInvalid/);assert.equal(calls.length,0);});
test('expiration and mismatched ID rejected; duplicates fail closed',async()=>{let {a,tick,calls}=setup(),t=await a.issue(input,ctx);await assert.rejects(a.admit({...input,requestId:id(4)},t,ctx),/ticketExpiredOrMismatch/);await a.admit(input,t,ctx);await assert.rejects(a.admit(input,t,ctx),/duplicateAdmission/);tick(120000);await assert.rejects(a.admit(input,t,ctx),/ticketExpiredOrMismatch/);assert.equal(calls.length,2);});
test('store outage or ambiguous release fails closed without retry',async()=>{let {a}=setup({reserve:async()=>{throw Error('private connection detail');}});await assert.rejects(a.admit(input,await a.issue(input,ctx),ctx),/quotaUnavailable/);let n=0;({a}=setup({finish:async()=>{n++;throw Error('lost acknowledgement');}}));let p=await a.admit(input,await a.issue(input,ctx),ctx);await assert.rejects(p.release('settled'),/quotaUnavailable/);await assert.rejects(p.release('settled'),/quotaReservation/);assert.equal(n,1);});

test('ticket binds exact normalized payload; changed precision or measurements rejected before reserve',async()=>{
 const {a,calls,tickets}=setup(),t=await a.issue(input,ctx);
 for(const weightG of ['1350.0','1400']){
  const changed=structuredClone(input);changed.infants[0].observations[0].measures.weightG=weightG;
  await assert.rejects(a.admit(changed,t,ctx),/ticketInvalid/);
 }
 assert.equal(calls.length,0);assert.equal(tickets.size,1);
 assert.deepEqual(Object.keys(tickets.get(input.requestId)).sort(),['actor','network','requestId','ticketHash']);
 await assert.rejects(a.issue(input,ctx),/duplicateTicket/);
 assert.ok((await a.admit(input,t,ctx)).allowed);
});
test('no ticket returned on failed or ambiguous issuance',async()=>{
 const {a}=setup({recordTicket:async()=>{throw Error('ack lost');}});
 await assert.rejects(a.issue(input,ctx),/ticketUnavailable/);
});
