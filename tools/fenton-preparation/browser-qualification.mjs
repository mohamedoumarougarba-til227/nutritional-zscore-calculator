import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{serve}=require('./browser-fixture.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let browser,server,profile,session,stderr='',browserFailure=null;const errors=[],external=[];let seq=0;const pending=new Map();
try{
 server=serve();await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 profile=mkdtempSync(join(tmpdir(),'zscore-fenton-chrome-'));
 // Private CDP pipes avoid DevToolsActivePort polling, port races and WebSocket setup.
 browser=spawn(existsSync('/opt/google/chrome/chrome')?'/opt/google/chrome/chrome':'google-chrome',
  ['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--disable-sync','--no-first-run','--no-default-browser-check','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],
  {stdio:['ignore','ignore','pipe','pipe','pipe']});
 browser.stderr.on('data',data=>{stderr=(stderr+String(data)).slice(-4000);});
 function rejectPending(error){browserFailure=error;for(const q of pending.values()){clearTimeout(q.timer);q.reject(error);}pending.clear();}
 browser.on('error',error=>rejectPending(Error('Chrome process unavailable: '+error.message)));
 browser.on('exit',(code,signal)=>rejectPending(Error('Chrome exited: '+code+'/'+signal)));
 browser.stdio[3].on('error',error=>rejectPending(error));browser.stdio[4].on('error',error=>rejectPending(error));
 let buffered='';
 browser.stdio[4].setEncoding('utf8');
 browser.stdio[4].on('data',chunk=>{
  buffered+=chunk;
  if(buffered.length>16000000){rejectPending(Error('CDP message too large'));browser.kill();return;}
  let offset;
  while((offset=buffered.indexOf('\0'))>=0){
   const raw=buffered.slice(0,offset);buffered=buffered.slice(offset+1);
   if(!raw)continue;let m;try{m=JSON.parse(raw);}catch(_){rejectPending(Error('Invalid CDP JSON'));return;}
   if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error('CDP '+m.error.message)):p.resolve(m.result);}
   if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);
   if(m.method==='Network.requestWillBeSent'&&/^https?:/.test(m.params.request.url)&&!m.params.request.url.startsWith(origin+'/'))external.push('nonlocal request');
  }
 });
 function send(method,params={},targetSession=session,timeout=20000){
  if(browserFailure)return Promise.reject(browserFailure);
  return new Promise((resolve,reject)=>{
   const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},timeout);
   pending.set(id,{resolve,reject,timer});
   browser.stdio[3].write(JSON.stringify({id,method,params,...(targetSession?{sessionId:targetSession}:{})})+'\0');
  });
 }
 const version=await send('Browser.getVersion',{},null,45000);
 assert.match(version.product,/Chrome\//);
 const target=await send('Target.createTarget',{url:'about:blank'},null);
 session=(await send('Target.attachToTarget',{targetId:target.targetId,flatten:true},null)).sessionId;
 assert.ok(session);
 console.log('Chrome pipe connected: '+version.product);
 async function ev(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
 const invoke=(fn,arg)=>ev('('+fn.toString()+')('+JSON.stringify(arg)+')');
 async function wait(expr){for(let i=0;i<100;i++){try{if(await ev(expr))return;}catch{}await sleep(100);}throw Error('Timeout '+expr);}
 const change=(name,value)=>invoke(({name,value})=>{const e=document.querySelector('form [name="'+name+'"]:not(:disabled)');if(!e)throw Error('missing '+name);e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}));return e.value;},{name,value});
 const click=s=>invoke(s=>{const e=document.querySelector(s);if(!e||e.disabled)throw Error('unavailable '+s);e.click();return true;},s);
 await send('Network.enable');await send('Runtime.enable');await send('Page.enable');
 for(const width of [320,390,1440])for(const lang of ['fr','en','ar'])for(const panel of ['single','batch']){
  await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:origin+'/?lang='+lang+'&panel='+panel});await wait('!!window.fixture&&!!document.querySelector("[name=growthProfile] option[value=fenton]")');
  for(const [theme,system,expected] of [['light','dark','light'],['dark','light','dark'],['system','light','light'],['system','dark','dark']]){
   await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:system},{name:'prefers-reduced-motion',value:'reduce'}]});
   await ev('window.fixtureTheme('+JSON.stringify(theme)+')');
   assert.equal(await ev('document.documentElement.dataset.theme'),expected);
   assert.equal(await ev('getComputedStyle(document.documentElement).colorScheme'),expected);
   assert.ok(await ev('document.querySelector("form").getBoundingClientRect().width<=innerWidth+1'));
  }
  await change('growthProfile','fenton');await wait('document.querySelector("#fixture-consent").open');await click('#fixture-consent [value=no]');await wait('!document.querySelector("#fixture-consent").open&&document.querySelector("[name=growthProfile]").value==="who"');
  assert.deepEqual(await ev('window.fixture.counts()'),{remote:0,local:0});
  await change('growthProfile','fenton');await wait('document.querySelector("#fixture-consent").open');await click('#fixture-consent [value=yes]');await wait('window.fixture.isConfirmed()');
  assert.ok(await ev('document.querySelector("[data-fenton-fields]").hidden===false&&document.querySelector(".clinical-fields").hidden===true'));
  await change('ageMode','dates');assert.ok(await ev('document.querySelector("[data-age=dates]").hidden===false'));
  await change('ageMode','pma');await change('postmenstrualDays','213');await change('gender','F');await change('weight','1350');await change('height','39');await change('headCircumference','27');
  await click('#fixture-calculate');await wait('window.fixture.counts().remote===1&&document.querySelector("#fixture-results [aria-busy=true]")');
  assert.ok(await ev('document.querySelector("#fixture-calculate").disabled'));
  await ev('window.fixture.release()');await wait('!!window.fixture.last&&!document.querySelector("#fixture-calculate").disabled');
  assert.equal(await ev('window.fixture.last.rows.every(r=>r.state==="complete")'),true);
  assert.equal(await ev('window.fixture.last.archivable'),false);
  assert.deepEqual(await ev('window.fixture.counts()'),{remote:1,local:panel==='batch'?1:0});
  assert.equal(await ev('document.querySelector("#fixture-results section").dir'),lang==='ar'?'rtl':'ltr');
  assert.ok(await ev('document.querySelector("#fixture-results").getBoundingClientRect().width<=innerWidth+1'));
  await change('growthProfile','who');assert.ok(await ev('document.querySelector(".clinical-fields").hidden===false&&document.querySelector("[data-fenton-fields]").hidden===true'));
  console.log('PASS synthetic actual form and DOM connector '+lang+' '+panel+' '+width);
 }
 console.log('PASS 18 real Chrome synthetic form combinations; no external network or provider calls.');
 console.log('PASS 72 theme checks (light, dark, system/light, system/dark) on actual WorkspaceApp preference method');
 // Real IndexedDB transaction with the application's own authenticated encryption.
 const vault=await ev("(async()=>{const id='a'.repeat(32),password='fixture-password-2026',text='synthetic vault payload only';const verifyEncrypted=async(b,key)=>{try{return key===id&&(await (await EncryptedBackup.decrypt(b,password)).text())===text;}catch(_){return false;}};const options={indexedDB,testOnly:true,verifyEncrypted};const V=FentonFixture.vault;let a=await V.open(options),b=await V.open(options);const enc=await EncryptedBackup.encrypt(new Blob([text]),password);let plaintext=false,unverified=false,scope=false;try{await a.put({id,expectedRevision:0,blob:new Blob([text])});}catch(e){plaintext=e.message==='vaultEncryptedRequired';}try{await a.put({id,expectedRevision:0,blob:await EncryptedBackup.encrypt(new Blob(['different']),password)});}catch(e){unverified=e.message==='vaultUnverified';}try{await V.open({...options,scope:'collaboration'});}catch(e){scope=e.message==='vaultDisabled';}const race=await Promise.allSettled([a.put({id,expectedRevision:0,blob:enc}),b.put({id,expectedRevision:0,blob:enc})]);a.close();b.close();a=await V.open(options);const row=await a.get(id),reopen=(await (await EncryptedBackup.decrypt(row.blob,password)).text())===text;const list=await a.list();let stale=false;try{await a.remove(id,2);}catch(e){stale=e.message==='vaultConflict';}await a.remove(id,1);const deleted=(await a.get(id))===null&&(await a.list()).length===0;a.close();return {plaintext,unverified,scope,success:race.filter(x=>x.status==='fulfilled').length,conflict:race.filter(x=>x.status==='rejected'&&x.reason.message==='vaultConflict').length,reopen,count:list.length,stale,deleted};})()");
 assert.deepEqual(vault,{plaintext:true,unverified:true,scope:true,success:1,conflict:1,reopen:true,count:1,stale:true,deleted:true});
 console.log('PASS real IndexedDB encrypted vault: concurrent revision conflict, close/reopen, verification, explicit delete, scope isolation');
 const restored=await ev("(async()=>{const password='restore-fixture-password',ids=['1','2','3','4'].map(x=>x.repeat(32)),V=FentonFixture.vault;const opts={indexedDB,testOnly:true,verifyEncrypted:async(b,id)=>{try{return await(await EncryptedBackup.decrypt(b,password)).text()===id;}catch(_){return false;}}};const v=await V.open(opts),make=async id=>({id,blob:await EncryptedBackup.encrypt(new Blob([id]),password)});const a=await make(ids[0]),b=await make(ids[1]),c=await make(ids[2]),d=await make(ids[3]);let explicit=false,corrupt=false,duplicate=false,collision=false;try{await v.restoreAll([a,b]);}catch(e){explicit=e.message==='vaultConfirmation';}try{await v.restoreAll([a,{id:b.id,blob:a.blob}],{explicit:true});}catch(e){corrupt=e.message==='vaultUnverified';}const emptyAfterBad=(await v.list()).length===0;try{await v.restoreAll([a,a],{explicit:true});}catch(e){duplicate=e.message==='vaultConflict';}const imported=await v.restoreAll([a,b],{explicit:true});try{await v.restoreAll([c,a,d],{explicit:true});}catch(e){collision=e.message==='vaultConflict';}const rollback=(await v.list()).length===2&&(await v.get(c.id))===null&&(await v.get(d.id))===null;v.close();const next=await V.open(opts),persisted=(await next.list()).length===2;await next.remove(a.id,1);await next.remove(b.id,1);const clean=(await next.list()).length===0;next.close();return {explicit,corrupt,duplicate,collision,emptyAfterBad,imported:imported.length,rollback,persisted,clean};})()");
 assert.deepEqual(restored,{explicit:true,corrupt:true,duplicate:true,collision:true,emptyAfterBad:true,imported:2,rollback:true,persisted:true,clean:true});
 console.log('PASS real IndexedDB atomic additive restore: verification before writes, collision rollback, reopen and targeted cleanup');
 const recovery=await ev("(async()=>{const V=FentonFixture.journal,options={indexedDB,testOnly:true},id='8'.repeat(32),id2='9'.repeat(32),id3='7'.repeat(32);let a=await V.open(options),b=await V.open(options);const race=await Promise.allSettled([a.reserve(id),b.reserve(id)]);await a.begin(id);await a.reserve(id2);a.close();b.close();a=await V.open(options);const interrupted=await a.inspect(id),unsent=await a.inspect(id2);let replay=false;try{await a.reserve(id);}catch(e){replay=e.message==='journalReplay';}let count=0;const run=FentonFixture.dispatch.create({testOnly:true,journal:a,schedule:(f,ms)=>{let t=setTimeout(f,ms);return()=>clearTimeout(t);},send:async()=>{count++;return 42;},validate:(_,x)=>x});await run.run({requestId:id3},{explicit:true});a.close();a=await V.open(options);const completed=await a.inspect(id3),rows=await a.list();a.close();return {wins:race.filter(x=>x.status==='fulfilled').length,interrupted:interrupted.state,unsent:unsent.state,mayResubmit:rows.some(x=>x.mayResubmit),replay,count,completed:completed.state,rows:rows.length};})()");
 assert.deepEqual(recovery,{wins:1,interrupted:'uncertain',unsent:'reserved',mayResubmit:false,replay:true,count:1,completed:'complete',rows:3});
 console.log('PASS real IndexedDB write-ahead journal: concurrent claim, interrupted send, reopen, replay refusal, completed metadata');
 const paging=await ev("(()=>{let n=1;const id=()=> (++n).toString(16).padStart(32,'0'),input={version:1,mode:'growth',requestId:id(),infants:Array.from({length:101},()=>({infantId:id(),sex:'F',observations:[{observationId:id(),ageDays:213,measures:{weightG:'1350.00',lengthCm:'39.00',headCm:'27.00'}}]}))};const raw={version:1,requestId:input.requestId,rows:input.infants.map(i=>({infantId:i.infantId,observationId:i.observations[0].observationId,metrics:{weightG:{z:'-0.4150',percentile:'34'},lengthCm:{z:'-0.1700',percentile:'43'},headCm:{z:'-0.4670',percentile:'32'}}}))};const result=FentonFixture.results.validate(input,raw,{source:'simulated',referenceVersion:null,apiVersion:null,appVersion:'5.15.0'}),p=FentonFixture.pagination.create(input,result,{pageSize:25,testOnly:true}),root=document.querySelector('#fixture-results');const show=n=>{root.innerHTML=p.render(n,'ar');for(const b of root.querySelectorAll('button:not(:disabled)'))b.addEventListener('click',()=>show(Number(b.dataset.fentonPage)));};show(1);const first=root.querySelectorAll('tbody tr').length;const disabled=root.querySelector('button').disabled;for(let i=0;i<4;i++)root.querySelector('button:last-child').click();const last=root.querySelectorAll('tbody tr').length,final=root.querySelector('button:last-child').disabled;root.querySelector('button').click();return {first,disabled,last,final,back:root.querySelectorAll('tbody tr').length,rtl:root.querySelector('section').dir,total:p.total};})()");
 assert.deepEqual(paging,{first:75,disabled:true,last:3,final:true,back:75,rtl:'rtl',total:101});
 console.log('PASS real Chrome paginated exact results: 101 visits, 303 measures, bounded DOM and RTL controls');
 const locks=await ev("(async()=>{const V=FentonFixture.visitLock,opts={indexedDB,testOnly:true},id=n=>n.toString(16).padStart(32,'0');let a=await V.open(opts),b=await V.open(opts);const shared=id(50),other=id(51),race=await Promise.allSettled([a.claim(id(1),[shared]),b.claim(id(2),[shared,other])]);const first=race[0].status==='fulfilled',winner=first?id(1):id(2),free=first?!(await a.inspect(other)).locked:true;await a.begin(winner);a.close();b.close();a=await V.open(opts);const interrupted=await a.inspect(shared);let blocked=false;try{await a.claim(id(3),[shared]);}catch(e){blocked=e.message==='visitLockUnresolved';}await a.finish(winner,'uncertain');const uncertain=await a.inspect(shared);const independent=id(52);await a.claim(id(4),[independent]);await a.finish(id(4),'notSent');const released=!(await a.inspect(independent)).locked;await a.claim(id(5),[independent]);await a.begin(id(5));await a.finish(id(5),'complete');const finished=!(await a.inspect(independent)).locked;let replay=false;try{await a.claim(id(5),[independent]);}catch(e){replay=e.message==='visitLockReplay';}a.close();return {wins:race.filter(x=>x.status==='fulfilled').length,free,interrupted:interrupted.state,blocked,uncertain:uncertain.state,released,finished,replay};})()");
 assert.deepEqual(locks,{wins:1,free:true,interrupted:'uncertain',blocked:true,uncertain:'uncertain',released:true,finished:true,replay:true});
 console.log('PASS real IndexedDB stable visit lock: concurrent multi-visit atomic claim, reopen, fresh request refusal, known unsent release and replay protection');
 const linked=await ev("(async()=>{const id=n=>n.toString(16).padStart(32,'0'),v=await FentonFixture.visitLock.open({indexedDB,testOnly:true}),input=n=>({version:1,mode:'growth',requestId:id(n),infants:[{infantId:id(20),sex:'F',observations:[{observationId:id(21),ageDays:213,measures:{weightG:'1350'}}]}]});let sends=0,late;const args={testOnly:true,locks:v,resolveVisits:()=>[id(60)],schedule:(f,ms)=>{const t=setTimeout(f,ms);return()=>clearTimeout(t);},timeoutMs:30,send:()=>{sends++;return new Promise(r=>late=r);},validate:(_,r)=>r};const first=await FentonFixture.visitDispatch.create(args).run(input(6),{explicit:true});let blocked=false;try{await FentonFixture.visitDispatch.create(args).run(input(7),{explicit:true});}catch(e){blocked=e.message==='visitLockUnresolved';}late(42);const state=await v.inspect(id(60));v.close();return {first:first.state,blocked,sends,state:state.state};})()");
 assert.deepEqual(linked,{first:'uncertain',blocked:true,sends:1,state:'uncertain'});
 console.log('PASS real IndexedDB guarded dispatch: fresh request refused after timeout on same visit');
 const trust=await ev("(async()=>{const f=fixtureTrust,W=FentonFixture.receiptWeb,R=FentonFixture.registry,K=FentonFixture.bindingKey,B=FentonFixture.binding,scope='a'.repeat(32),opt={indexedDB,testOnly:true};let registry=await R.open(opt);const make=(manifest)=>W.createVerifier({manifest,rootKey:f.rootKey,registry,now:()=>5000,testOnly:true});let v=await make(f.first);const verified=!!await v(f.packet.envelope,f.packet.receipt);const [k1,k2]=await Promise.all([K.get({...opt,scope}),K.get({...opt,scope})]);const b=B.create({key:k1,scope,verifyReceipt:v,authorizeBinding:body=>JSON.stringify(body.binding)===JSON.stringify(f.packet.binding),testOnly:true}),s=await b.seal(f.packet,f.visits,{explicit:true});const c=B.create({key:k2,scope,verifyReceipt:v,testOnly:true}),race=!!await c.verify(f.packet,f.visits,s);registry.close();registry=await R.open(opt);v=await make(f.first);const key=await K.get({...opt,scope}),reopen=!!await B.create({key,scope,verifyReceipt:v,testOnly:true}).verify(f.packet,f.visits,s);let nonextractable=false;try{await crypto.subtle.exportKey('raw',key);}catch(_){nonextractable=true;}const retired=await make(f.rotate),old=!!await retired(f.packet.envelope,f.packet.receipt),newKey=!!await retired(f.packet.envelope,f.receiptB),revoked=await make(f.revoke),denied=!(await revoked(f.packet.envelope,f.packet.receipt));let rollback=false;try{await make(f.first);}catch(e){rollback=e.message==='manifestRollback';}const altered=structuredClone(f.packet.envelope);altered.result.rows[0].metrics.weightG.z='-0.415';const tamper=!(await revoked(altered,f.receiptB));registry.close();return {verified,race,reopen,nonextractable,old,newKey,denied,rollback,tamper};})()");
 assert.deepEqual(trust,{verified:true,race:true,reopen:true,nonextractable:true,old:true,newKey:true,denied:true,rollback:true,tamper:true});
 console.log('PASS real Chrome WebCrypto: Node Ed25519 interoperability, signed key rotation, revocation, persistent monotonic registry and nonextractable binding key');
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
}catch(error){console.error('Chrome fixture failed: '+error.message);if(stderr)console.error(stderr);throw error;}finally{if(browser){const closed=new Promise(r=>browser.once('close',r));browser.kill();await Promise.race([closed,sleep(2000)]);}if(server)await new Promise(r=>server.close(r));if(profile)try{rmSync(profile,{recursive:true,force:true});}catch{}}
