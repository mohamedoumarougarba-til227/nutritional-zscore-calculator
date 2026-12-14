'use strict';
// Executed only by the existing disposable Docker qualification. No provider, no
// hosted DB, no ports, no credentials from environment. All IDs below are synthetic.
const assert=require('node:assert/strict'),{execFile}=require('node:child_process'),{promisify}=require('node:util');
const {createFlow}=require('./server-flow.cjs'),{createAdmission}=require('./server-admission.cjs'),{create}=require('./anonymous-ingress.cjs');
const exec=promisify(execFile),name=process.argv[2];
if(!/^fenton-quota-fixture-\d+$/.test(name||'')||process.env.CI!=='true')throw Error('fixture only');
const hex=(v,n)=>{if(typeof v!=='string'||v.length!==n||!/^[0-9a-f]+$/.test(v))throw Error('fixture ID');return "'"+v+"'";};
async function pg(sql){const {stdout}=await exec('docker',['exec',name,'psql','-XqAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','fixture','-c',sql],{timeout:5000,maxBuffer:65536});return stdout.trim();}
const asBackend=sql=>pg('SET ROLE fenton_fixture_backend; '+sql);
const recordTicket=x=>asBackend('SELECT fenton_private.issue_ticket('+[hex(x.requestId,32),hex(x.actor,64),hex(x.network,64),hex(x.ticketHash,64)].join(',')+')');
const reserve=x=>{if(!Number.isSafeInteger(x.rows)||x.rows<1||x.rows>50000)throw Error('rows');return asBackend('SELECT fenton_private.reserve_issued('+[hex(x.requestId,32),hex(x.actor,64),hex(x.network,64),x.rows,hex(x.ticketHash,64)].join(',')+')');};
const finish=x=>{if(!['settled','uncertain'].includes(x.outcome))throw Error('outcome');return asBackend('SELECT fenton_private.finish_issued('+hex(x.requestId,32)+",'"+x.outcome+"')");};
const enc=x=>new TextEncoder().encode(JSON.stringify(x));
const id=n=>n.toString(16).padStart(32,'0');
async function main(){
 // The earlier SQL tests have already proved persistence of uncertainty.
 // Fresh separate scenario in the same explicitly disposable database.
 await pg('TRUNCATE fenton_private.reservation, fenton_private.ticket_issue; UPDATE fenton_private.control SET enabled=true,concurrency=2,actor_concurrency=1 WHERE singleton');
 const origin='https://example.invalid',meta={method:'POST',origin,fetchSite:'same-origin',contentType:'application/json',trustedEdge:true,network:'fixture-net'};
 const ingress=create({testOnly:true,secret:Buffer.alloc(32,3),origin,challenge:async()=>true,admitIssue:async()=>true,random:()=>id(51)});
 const cookie=(await ingress.issue(meta,'fixture')).cookie.split(';')[0].split('=')[1];
 let calls=0,n=500;
 const response=r=>enc({version:1,requestId:r.requestId,rows:[{infantId:id(2),observationId:id(3),metrics:{weightG:{z:'-0.4150',percentile:'34'}}}]});
 function flow(adapter){return createFlow({testOnly:true,ingress,admission:createAdmission({testOnly:true,secret:Buffer.alloc(32,4),recordTicket,reserve,finish}),adapter,timeoutMs:40,storeTimeoutMs:5000});}
 function req(requestId){return enc({version:1,mode:'growth',requestId,infants:[{infantId:id(2),sex:'F',observations:[{observationId:id(3),ageDays:213,measures:{weightG:'1350'}}]}]});}
 const f=flow(async r=>{calls++;return response(r);}),body=req(id(++n)),t=await f.issue(meta,cookie,body,{explicit:true}),args={meta,cookie,ticket:t,explicit:true};
 const altered=JSON.parse(new TextDecoder().decode(body));altered.infants[0].observations[0].measures.weightG='1400';await assert.rejects(f.run(enc(altered),args),/quotaUnavailable/);assert.equal(calls,0);
 assert.equal((await f.run(body,args)).rows[0].metrics.weightG.z,'-0.4150');
 assert.equal(await pg("SELECT state FROM fenton_private.reservation WHERE request_id="+hex(t.split('.')[0],32)),'settled');
 // Fresh service object plus independent psql processes: ledger is not in Node memory.
 await assert.rejects(flow(async r=>{calls++;return response(r);}).run(body,args),/quotaUnavailable/);
 assert.equal(calls,1);
 let signal;const g=flow(async(r,o)=>{calls++;signal=o.signal;return new Promise(()=>{});}),body2=req(id(++n)),t2=await g.issue(meta,cookie,body2,{explicit:true});
 await assert.rejects(g.run(body2,{...args,ticket:t2}),/upstreamUncertain/);
 assert.equal(signal.aborted,true);
 assert.equal(await pg("SELECT state FROM fenton_private.reservation WHERE request_id="+hex(t2.split('.')[0],32)),'uncertain');
 const h=flow(async r=>{calls++;return response(r);}),body3=req(id(++n)),t3=await h.issue(meta,cookie,body3,{explicit:true});
 await assert.rejects(h.run(body3,{...args,ticket:t3}),/quotaUnavailable/);
 assert.equal(calls,2);
 await pg('UPDATE fenton_private.control SET enabled=false WHERE singleton');
 assert.equal(await pg('SELECT enabled FROM fenton_private.control WHERE singleton'),'f');
 assert.equal(await pg('SELECT count(*) FROM fenton_private.ticket_issue'),'3');
 console.log('PASS integrated synthetic server flow with PostgreSQL: bound durable issuance, least privilege, payload substitution refusal, settled, replay, deadline, uncertain reservation and actor cap');
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
