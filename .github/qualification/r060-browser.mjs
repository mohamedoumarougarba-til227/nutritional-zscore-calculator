import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdtempSync} from 'node:fs';
import {randomUUID,randomBytes,createHmac} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {join} from 'node:path';
const status=JSON.parse(readFileSync(process.env.RUNNER_TEMP+'/zscore-status.json','utf8'));
const api=new URL(status.API_URL);
assert(['localhost','127.0.0.1'].includes(api.hostname)&&api.port==='54321'&&api.protocol==='http:');
const key=status.PUBLISHABLE_KEY;
assert(typeof key==='string'&&/^sb_publishable_[A-Za-z0-9_-]{16,256}$/.test(key),'local publishable key missing');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const pg=sql=>execFileSync('psql',['-XqAt','-v','ON_ERROR_STOP=1','-c',sql],{encoding:'utf8',env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'54322',PGDATABASE:'postgres',PGUSER:'postgres',PGPASSWORD:'postgres'}}).trim();
const legacySha='972d7bc4e91ae20907f575d4310366c91491586b';
const legacySource=execFileSync('git',['show',legacySha+':src/js/services/collaboration-client.js'],{encoding:'utf8'}).replace(/const ZSCORE_COLLAB_URL='[^']+';/,"const ZSCORE_COLLAB_URL='"+api.origin+"';");
assert(!legacySource.includes('.supabase.co')&&legacySource.includes("const ZSCORE_COLLAB_URL='"+api.origin+"';"));
const profile=mkdtempSync(join(process.env.RUNNER_TEMP,'zscore-browser-'));
const files=new Map([
 ['/','<!doctype html><html lang="en"><meta charset="utf-8"><title>Synthetic collaboration panel</title><body><button id="open">Account</button><dialog id="panel"></dialog><script src="/sdk.js"></script><script src="/client.js"></script><script src="/panel.js"></script><script src="/harness.js"></script></body></html>'],
 ['/sdk.js',readFileSync('src/vendor/supabase/supabase-2.120.0.umd.js','utf8')],
 ['/client.js',readFileSync('src/js/services/collaboration-client.js','utf8').replace(/const ZSCORE_COLLAB_URL='[^']+';/,"const ZSCORE_COLLAB_URL='"+api.origin+"';")],
 ['/panel.js',readFileSync('src/js/components/collaboration-account.js','utf8').replace(/const PUBLISHABLE_KEY="[^"]+";/,'const PUBLISHABLE_KEY="'+key+'";').replace(/const ORIGIN='[^']+';/,"const ORIGIN='"+api.origin+"';")],
 ['/harness.js',"window.panel=new CollaborationAccountPanel(document.querySelector('#panel'));window.panel.open('en',document.querySelector('#open'));"]
]);
assert(files.get('/client.js').includes("const ZSCORE_COLLAB_URL='"+api.origin+"';"));
assert(files.get('/panel.js').includes('const PUBLISHABLE_KEY="'+key+'";'));
assert(files.get('/panel.js').includes("const ORIGIN='"+api.origin+"';"));
assert(!files.get('/panel.js').includes('.supabase.co')&&!files.get('/client.js').includes('.supabase.co'),'hosted API must not appear in served client/panel');
files.set('/legacy-client.js',legacySource);
files.set('/legacy.html','<!doctype html><html lang="en"><meta charset="utf-8"><title>Legacy R0.58 client fixture</title><script src="/sdk.js"></script><script src="/legacy-client.js"></script></html>');
files.set('/encrypted-backup.js',readFileSync('src/js/services/encrypted-backup.js','utf8'));
files.set('/current.html','<!doctype html><html lang="en"><meta charset="utf-8"><title>Current R0.60 client fixture</title><script src="/sdk.js"></script><script src="/encrypted-backup.js"></script><script src="/client.js"></script></html>');
const server=createServer((req,res)=>{
 const body=files.get(req.url);if(body===undefined){res.writeHead(404);return res.end();}
 res.writeHead(200,{'Content-Type':(req.url==='/'||req.url.endsWith('.html'))?'text/html; charset=utf-8':'text/javascript; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'self'; connect-src "+api.origin+"; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'",'Cache-Control':'no-store'});
 res.end(body);
});
await new Promise(r=>server.listen(8542,'127.0.0.1',r));
const executable=existsSync('/opt/google/chrome/chrome')?'/opt/google/chrome/chrome':'google-chrome';
const chrome=spawn(executable,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync','--remote-debugging-address=127.0.0.1','--remote-debugging-port=9222','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
let launchError='',launchLog='';
chrome.on('error',e=>{launchError=e.code??'spawn error';});
chrome.stderr.on('data',b=>{launchLog=(launchLog+b.toString()).slice(-5000);});
let ws;let stage='Chrome launch';const responses=[],failures=[];let readDiagnostic=async()=>null;
try{
 let pages;
 for(let i=0;i<150;i++){
   if(launchError||chrome.exitCode!==null)break;
   try{const r=await fetch('http://127.0.0.1:9222/json/list',{signal:AbortSignal.timeout(1000)});const data=await r.json();if(data.some(x=>x.type==='page')){pages=data;break;}}catch{}
   await pause(200);
 }
 if(!pages){console.error('Chrome startup diagnostic: '+(launchError||String(chrome.exitCode))+' '+launchLog.split('\n').filter(x=>/ERROR|FATAL|DevTools listening|error|failed/i.test(x)).slice(-8).join('\n'));throw Error('Chrome CDP unavailable');}
 ws=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=()=>j(Error('CDP open'));});
 let serial=0;const pending=new Map();
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error('CDP command failed')):p.resolve(m.result);}
 if(m.method==='Network.responseReceived'){const u=new URL(m.params.response.url);if(u.origin===api.origin)responses.push([u.pathname.replace(/\/[0-9a-f-]{36}(?=\/|$)/gi,'/:id'),m.params.response.status]);}
 if(m.method==='Network.loadingFailed')failures.push([m.params.errorText,m.params.blockedReason??null]);
 };
 function send(method,params={}){return new Promise((resolve,reject)=>{const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout'));},15000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});}
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('browser evaluation failed');return r.result.value;};
 const wait=async(expression,label)=>{for(let i=0;i<150;i++){try{const v=await evaluate(expression);if(v)return v;}catch{}await pause(200);}throw Error('browser assertion timeout: '+label);};
 const submit=async values=>evaluate('(()=>{const fields='+JSON.stringify(values)+';const f=document.querySelector("dialog form");for(const [k,v] of Object.entries(fields)){const input=f.elements.namedItem(k);if(!input)throw Error("missing field");input.value=v;}f.requestSubmit();return true;})()');
 const click=async selector=>evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
 readDiagnostic=()=>evaluate('({status:document.querySelector("[data-collab-status]")?.textContent||"",fields:Array.from(document.querySelectorAll("dialog input")).map(x=>x.name),invalid:Array.from(document.querySelectorAll("dialog input:invalid")).map(x=>x.name)})');
 await send('Network.enable');
 await send('Page.navigate',{url:'http://127.0.0.1:8542/'});
 await wait('document.querySelector("input[name=password]")!==null','login form');
 stage='browser signup';
 await click('dialog .collab-alternate button');
 await wait('document.querySelector("input[name=newPassword]")!==null','signup form');
 const email='browser-'+randomUUID()+'@example.com',password='T!'+randomBytes(24).toString('hex');
 await submit({email,newPassword:password,confirmPassword:password});
 await wait('document.querySelector("input[name=code]")!==null','OTP form');
 let otp;
 for(let i=0;i<30&&!otp;i++){
   const list=await (await fetch('http://127.0.0.1:54324/api/v1/messages')).json();
   const m=list.messages?.find(x=>x.To?.some(y=>y.Address===email));
   if(m){const d=await (await fetch('http://127.0.0.1:54324/api/v1/message/'+encodeURIComponent(m.ID))).json();otp=(String(d.Text??'')+' '+String(d.HTML??'')).match(/ZSCORE_CODE:\s*(\d{6})/)?.[1];}
   if(!otp)await pause(1000);
 }
 assert(otp,'OTP email missing');
 await submit({email,code:otp});
 await wait('document.querySelector("dialog .collab-body button.primary")!==null&&!document.querySelector("input[name=code]")','confirmed MFA view');
 console.log('PASS actual panel signup and six-digit Mailpit email OTP');
 stage='browser TOTP';
 await click('dialog .collab-body button.primary');
 const secret=await wait('document.querySelector(".collab-secret")?.textContent','manual TOTP secret');
 const bytes=[];let bits=0,acc=0;
 for(const ch of secret.toUpperCase().replace(/=+$/,'')){const n='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(ch);assert(n>=0);acc=(acc<<5)|n;bits+=5;if(bits>=8){bits-=8;bytes.push((acc>>bits)&255);}}
 if(Date.now()%30000>25000)await pause(6000);
 const currentCode=()=>{const ctr=Buffer.alloc(8);ctr.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=createHmac('sha1',Buffer.from(bytes)).update(ctr).digest(),o=h[19]&15;return String((h.readUInt32BE(o)&0x7fffffff)%1000000).padStart(6,'0');};
 let lastStep=Math.floor(Date.now()/30000);
 await submit({totp:currentCode()});
 await wait('document.querySelector("input[name=profile]")!==null','AAL2 organizations view');
 console.log('PASS real browser SDK TOTP enrollment and challenge');
 stage='browser organization and service';
 const name='Browser synthetic organization';
 await submit({name,profile:'Synthetic operator'});
 await wait('Array.from(document.querySelectorAll("dialog button")).some(b=>b.textContent==="Browser synthetic organization")','organization listed');
 await evaluate('Array.from(document.querySelectorAll("dialog button")).find(b=>b.textContent==="Browser synthetic organization").click()');
 await wait('document.querySelector("input[name=serviceName]")!==null','service creation form');
 await evaluate('(()=>{const i=document.querySelector("input[name=serviceName]");i.value="Browser synthetic service";i.form.requestSubmit();return true;})()');
 await wait('Array.from(document.querySelectorAll("dialog strong")).some(b=>b.textContent==="Browser synthetic service")','service listed');
 console.log('PASS actual UI organization and service creation via real SDK');
 await evaluate('window.panel.open("fr",document.querySelector("#open"))');
 assert.equal(await evaluate('document.querySelector("dialog").lang'),'fr');
 await evaluate('window.panel.open("ar",document.querySelector("#open"))');
 assert.equal(await evaluate('document.querySelector("dialog").dir'),'rtl');
 await evaluate('window.panel.open("en",document.querySelector("#open"))');
 assert.equal(await evaluate('Object.keys(localStorage).some(k=>k.startsWith("sb-")||k.includes("auth-token"))'),false);
 await click('dialog > .toolbar button:first-child');
 await wait('document.querySelector("input[name=password]")!==null','signout form');
 await send('Page.reload');
 await wait('document.querySelector("input[name=password]")!==null','reload signed out');
 console.log('PASS FR/AR RTL, no persistent Auth token and logout/reload');
 console.log('RESULT 4 actual browser panel groups PASS');

 stage='real browser journal and legacy client';
 const invoke=async(fn,arg)=>evaluate('('+fn.toString()+')('+JSON.stringify(arg)+')');
 const openClient=async(route)=>{
   await send('Page.navigate',{url:'http://127.0.0.1:8542/'+route});
   await wait('typeof CollaborationClient==="function"&&typeof CollaborationObservation==="object"','client scripts loaded');
   await invoke(async ({email,password,key})=>{
     window.dropTerminalResponse=false;window.dropQueueResponse=false;
     window.realClient=new CollaborationClient({publishableKey:key,createClient:(url,k,opts)=>supabase.createClient(url,k,{...opts,global:{fetch:async(input,init)=>{
       const u=new URL(typeof input==='string'?input:input.url);
       if(!['127.0.0.1','localhost'].includes(u.hostname)||u.port!=='54321'||u.protocol!=='http:')throw Error('nonlocal request');
       const res=await fetch(input,init);
       if(window.dropTerminalResponse&&u.pathname==='/rest/v1/rpc/collab_segmented_restore_terminal'&&res.ok){window.dropTerminalResponse=false;throw Error('synthetic lost response after successful real HTTP');}
       if(window.dropQueueResponse&&u.pathname==='/rest/v1/rpc/collab_change_shared_contribution_in_lot'&&res.ok){window.dropQueueResponse=false;throw Error('synthetic lost queued response after successful real HTTP');}
       return res;
     }}})});
     await realClient.signIn(email,password);
     return realClient.state.phase;
   },{email,password,key});
   const factors=await evaluate('realClient.listFactors()');assert.equal(factors.length,1);
   while(Math.floor(Date.now()/30000)===lastStep||Date.now()%30000>25000)await pause(500);
   lastStep=Math.floor(Date.now()/30000);
   const state=await invoke(async ({id,code})=>realClient.verifyTotp(id,code),{id:factors[0].id,code:currentCode()});
   assert.equal(state.phase,'ready');return state.accountId;
 };
 const accountId=await openClient('current.html');
 const accountState=await evaluate("(async()=>{const c=realClient,orgs=await c.rpc('collab_list_my_organizations',{after_id:null,page_size:100}),org=orgs.find(o=>o.name==='Browser synthetic organization').id,services=await c.rpc('collab_list_my_services',{target_org:org,after_id:null,page_size:100}),service=services.find(s=>s.name==='Browser synthetic service').id;return {org,service};})()");
 const scope={kind:'organization',accountId,organizationId:accountState.org,serviceId:accountState.service};
 await invoke(async(scope)=>{
   const c=realClient,sc={target_org:scope.organizationId,target_service:scope.serviceId};
   await c.rpc('collab_change_service_member',{...sc,target_user:scope.accountId,new_role:'manager',new_status:'active',expected_revision:0,reason:'Synthetic CI',request_key:crypto.randomUUID()});
   const ctx=await c.rpc('collab_clinical_authorization_context',{...sc,target_user:scope.accountId});
   await c.rpc('collab_set_clinical_authorization_checked',{...sc,target_user:scope.accountId,permissions:{read_own:true,read_all:true,contribute:true,review:true,export:true,restore:true},expected_revision:Number(ctx.authorization_revision),expected_org_revision:Number(ctx.org_revision),expected_service_revision:Number(ctx.service_revision),reason:'Synthetic CI',request_key:crypto.randomUUID()});
 },scope);
 assert.equal(pg('update zscore_private.clinical_gate set synthetic_enabled=true where singleton returning synthetic_enabled'),'t');
 const record=await invoke(async(scope)=>{
   const c=realClient,J=CollaborationObservation.SegmentedPublicationJournal,sc={target_org:scope.organizationId,target_service:scope.serviceId};
   await c.rpc('collab_create_shared_lot',{...sc,lot_name:'Journal synthetic lot',request_key:crypto.randomUUID()});
   async function plan(){
     let f=await c.rpc('collab_begin_segmented_service_export',{...sc,request_key:crypto.randomUUID()});const head=f,frames=[f];
     for(let i=1;i<=100;i++){f=await c.rpc('collab_next_segmented_service_export',{...sc,target_backup:head.backup_id,expected_sequence:i,previous_digest:f.digest});frames.push(f);if(f.kind==='manifest')break;}
     if(f.kind!=='manifest')throw Error('manifest missing');
     let stage=await c.rpc('collab_begin_segmented_service_restore',{...sc,request_key:crypto.randomUUID(),envelope:frames[0]});const sid=stage.session_id;
     for(const envelope of frames.slice(1))stage=await c.rpc('collab_append_segmented_service_restore',{...sc,target_session:sid,envelope});
     stage=await c.rpc('collab_confirm_segmented_service_restore',{...sc,target_session:sid,manifest_digest:stage.manifest_digest});
     let p=await c.rpc('collab_begin_segmented_restore_plan',{...sc,target_session:sid,request_key:crypto.randomUUID()});
     for(let i=0;p.phase!=='done'&&i<100;i++)p=await c.rpc('collab_next_segmented_restore_plan',{...sc,target_session:sid,target_plan:p.plan_id,expected_step:p.next_step,previous_digest:p.digest});
     if(p.phase!=='done')throw Error('plan incomplete');return p;
   }
   const a=await plan(),b=await plan();
   const record={refs:{target_session:a.session_id,target_plan:a.plan_id,expected_digest:a.digest,target_safety_session:b.session_id,target_safety_plan:b.plan_id,expected_safety_digest:b.digest,request_key:crypto.randomUUID()},manifest:a.manifest_digest,revision:a.target_revision,counts:Object.fromEntries(Object.entries(a.tables).map(([k,v])=>[k,v.missing]))};
   await J.run(scope,async(saved,reserve)=>{if(saved)throw Error('unexpected journal');reserve(record);});
   return record;
 },scope);
 const lost=await invoke(async({scope,record})=>{
   const J=CollaborationObservation.SegmentedPublicationJournal;
   window.dropTerminalResponse=true;
   try{await J.terminal(realClient,scope,record,{abandon:true,confirmed:true});return 'unexpected_success';}catch(e){return e.code??'error';}
 },{scope,record});
 assert.notEqual(lost,'unexpected_success');
 assert.equal(pg("select outcome from zscore_private.restore_terminal_outcomes where organization_id='"+scope.organizationId+"'::uuid and actor_id='"+scope.accountId+"'::uuid and request_id='"+record.refs.request_key+"'::uuid"),'abandoned');
 console.log('PASS real HTTP terminal abandonment committed despite deliberately lost browser response');
 const preserved=await invoke(async(scope)=>CollaborationObservation.SegmentedPublicationJournal.run(scope,async saved=>saved),scope);
 assert.deepEqual(preserved,record);
 await evaluate('realClient.signOut()');
 assert.equal(await openClient('legacy.html'),accountId);
 const legacy=await invoke(async(scope)=>{
   const J=CollaborationObservation.SegmentedPublicationJournal;
   return J.run(scope,async saved=>{
     const receipt=await J.request(realClient,scope,saved);
     let retry='unexpected_success';try{await J.request(realClient,scope,saved,{publish:true,confirmed:true});}catch(e){retry=e.code??'error';}
     return {receipt,retry,saved};
   });
 },scope);
 assert.equal(legacy.receipt,null);assert.equal(legacy.retry,'request_conflict');assert.deepEqual(legacy.saved,record);
 console.log('PASS exact R0.58 client rejects abandoned replay and preserves journal');
 await evaluate('realClient.signOut()');
 assert.equal(await openClient('current.html'),accountId);
 const recovered=await invoke(async(scope)=>{
   const J=CollaborationObservation.SegmentedPublicationJournal;
   return J.run(scope,async(saved,reserve,ack)=>{
     const proof=await J.terminal(realClient,scope,saved);
     let invalid=false;try{ack({...proof,account_id:crypto.randomUUID()});}catch{invalid=true;}
     if(!invalid)throw Error('wrong proof accepted');
     ack(proof);return {format:proof.format,request:proof.refs.request_key};
   });
 },scope);
 assert.equal(recovered.format,'zscore-service-restore-abandoned');assert.equal(recovered.request,record.refs.request_key);
 assert.equal(await invoke(async(scope)=>CollaborationObservation.SegmentedPublicationJournal.run(scope,async saved=>saved),scope),null);
 assert.equal(pg("select count(*) from zscore_private.segmented_restore_publications where organization_id='"+scope.organizationId+"'::uuid and request_id='"+record.refs.request_key+"'::uuid"),'0');
 console.log('PASS current client recovers exact proof after navigation, rejects altered proof, acknowledges and clears only journal');
 console.log('RESULT 3 real client compatibility and journal groups PASS');

 stage='real encrypted queue and lost HTTP reply';
 const queue=await invoke(async(scope)=>{
   const c=realClient,O=CollaborationObservation,Q=O.DurableClinicalQueue,sc={target_org:scope.organizationId,target_service:scope.serviceId};
   const lot=await c.rpc('collab_create_shared_lot',{...sc,lot_name:'Queue synthetic lot',request_key:crypto.randomUUID()});
   const observation={schemaVersion:1,growthProfile:'who',ageMode:'months',measurementDate:'2026-11-01',ageYears:2,ageMonths:3,gender:'F',position:'H',oedema:'n',weight:12000,height:88,muac:130,careProtocol:'niger2025',maternalRisk:'n'};
   const contribution=await c.rpc('collab_create_shared_contribution',{...sc,target_lot:lot,subject_key:crypto.randomUUID(),visit_key:crypto.randomUUID(),observation,request_key:crypto.randomUUID()});
   const item={account:scope.accountId,org:scope.organizationId,service:scope.serviceId,lot,name:'collab_change_shared_contribution',payload:{...sc,target_contribution:contribution.id,operation:'submit',expected_revision:1,new_observation:null,reason:null,request_key:crypto.randomUUID()}};
   const phrase='Synthetic queue phrase '+crypto.randomUUID();
   const out=await Q.using(async store=>{
     const entry=await Q.enqueue(store,scope,lot,item,phrase,{requireEmpty:true});
     const raw=await store.peek(await Q.slot(scope,lot));
     if(!(raw.blob instanceof Blob)|| (await raw.blob.text()).includes(item.payload.target_contribution))throw Error('queue plaintext');
     let denied=false;try{await Q.replayNext(store,c,scope,lot,phrase,{verify:()=>true});}catch(e){denied=e.code==='invalid_input';}
     if(!denied)throw Error('unconfirmed replay permitted');
     window.dropQueueResponse=true;
     let lost=false;try{await Q.replayNext(store,c,scope,lot,phrase,{confirmed:true,expectedToken:entry.token,verify:()=>true,dispatch:i=>O.scopedClinicalTransport(c,scope,lot,i)});}catch{lost=true;}
     if(!lost)throw Error('queue loss not injected');
     const preserved=await Q.peek(store,scope,lot,phrase);if(preserved.token!==entry.token)throw Error('head changed');
     return {token:entry.token,request:entry.item.payload.request_key};
   });
   return {...out,lot,phrase,contribution:contribution.id};
 },scope);
 const countSql="select count(*) from zscore_private.shared_contribution_events where organization_id='"+scope.organizationId+"'::uuid and contribution_id='"+queue.contribution+"'::uuid and request_id='"+queue.request+"'::uuid and action='submit'";
 assert.equal(pg(countSql),'1');
 console.log('PASS encrypted IndexedDB queue retained after genuine successful HTTP response loss');
 await evaluate('realClient.signOut()');
 assert.equal(await openClient('current.html'),accountId);
 const replay=await invoke(async({scope,queue})=>{
   const c=realClient,O=CollaborationObservation,Q=O.DurableClinicalQueue;
   return Q.using(async store=>{
     let bad=false;try{await Q.peek(store,scope,queue.lot,'Incorrect synthetic phrase');}catch(e){bad=e.code==='recovery_invalid';}if(!bad)throw Error('wrong passphrase accepted');
     const saved=await Q.peek(store,scope,queue.lot,queue.phrase);
     if(saved.token!==queue.token||saved.item.payload.request_key!==queue.request)throw Error('head changed across reload');
     const options={confirmed:true,expectedToken:saved.token,dispatch:i=>O.scopedClinicalTransport(c,scope,queue.lot,i)};
     let invalid=false;try{await Q.replayNext(store,c,scope,queue.lot,queue.phrase,{...options,verify:()=>false});}catch(e){invalid=e.code==='invalid_response';}
     if(!invalid||!await Q.status(store,scope,queue.lot))throw Error('invalid reply removed queue');
     const result=await Q.replayNext(store,c,scope,queue.lot,queue.phrase,{...options,verify:(r,i)=>r.id===i.payload.target_contribution&&r.status==='submitted'&&r.revision===i.payload.expected_revision+1});
     return {removed:result.removed,requestKey:result.requestKey,remaining:await Q.status(store,scope,queue.lot)};
   });
 },{scope,queue});
 assert.equal(replay.removed,true);assert.equal(replay.requestKey,queue.request);assert.equal(replay.remaining,false);assert.equal(pg(countSql),'1');
 console.log('PASS encrypted queue reload, wrong password refusal, invalid response retained, exact UUID replay and one server event');
 console.log('RESULT 2 real encrypted queue groups PASS');

 await evaluate('realClient.signOut()');

}catch(e){console.error('Browser stage failed: '+stage+' — '+e.message);console.error('Browser response paths/status only: '+JSON.stringify(responses.slice(-30)));console.error('Browser transport failures: '+JSON.stringify(failures.slice(-12)));try{console.error('Browser form diagnostic: '+JSON.stringify(await readDiagnostic()));}catch{}process.exitCode=1;}
finally{try{pg('update zscore_private.clinical_gate set synthetic_enabled=false where singleton');assert.equal(pg('select synthetic_enabled from zscore_private.clinical_gate'),'f');}catch{process.exitCode=1;console.error('Synthetic gate close verification failed');}ws?.close();chrome.kill();await new Promise(r=>server.close(r));}
