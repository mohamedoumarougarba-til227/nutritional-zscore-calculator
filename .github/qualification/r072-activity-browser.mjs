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
 ['/','<!doctype html><html lang="en"><meta charset="utf-8"><title>Synthetic collaboration panel</title><body><button id="open">Account</button><dialog id="panel"></dialog><script src="/sdk.js"></script><script src="/client.js"></script><script src="/storage.js"></script><script src="/panel.js"></script><script src="/harness.js"></script></body></html>'],
 ['/storage.js',readFileSync('src/js/services/storage-manager.js','utf8')],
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

 stage='synthetic real API contribution for filter panel';
 const lot=await invoke(async(scope)=>{
   const c=realClient,sc={target_org:scope.organizationId,target_service:scope.serviceId};
   const lot=await c.rpc('collab_create_shared_lot',{...sc,lot_name:'Synthetic filter lot',request_key:crypto.randomUUID()});
   const loc={...sc,target_lot:lot},observation={schemaVersion:1,growthProfile:'who',ageMode:'months',measurementDate:'2026-11-01',ageYears:2,ageMonths:3,gender:'F',position:'H',oedema:'n',weight:12000,height:88,muac:130,careProtocol:'niger2025',maternalRisk:'n'};
   const entry=await c.rpc('collab_create_shared_contribution',{...loc,subject_key:crypto.randomUUID(),visit_key:crypto.randomUUID(),observation,request_key:crypto.randomUUID()});
   await c.rpc('collab_change_shared_contribution_in_lot',{...loc,target_contribution:entry.id,operation:'submit',expected_revision:1,new_observation:null,reason:null,request_key:crypto.randomUUID()});
   return lot;
 },scope);
 stage='real panel filtered daily trends';
 await send('Page.navigate',{url:'http://127.0.0.1:8542/'});
 await wait('!!document.querySelector("input[name=password]")','panel sign in');
 await submit({email,password});await wait('!!document.querySelector("input[name=totp]")','MFA');
 while(Math.floor(Date.now()/30000)===lastStep||Date.now()%30000>25000)await pause(500);
 lastStep=Math.floor(Date.now()/30000);await submit({totp:currentCode()});await wait('!!document.querySelector("input[name=profile]")','AAL2');
 const clickText=async value=>evaluate('Array.from(document.querySelectorAll("dialog button")).find(b=>b.textContent==='+JSON.stringify(value)+').click()');
 await clickText('Browser synthetic organization');await wait('Array.from(document.querySelectorAll("dialog button")).some(b=>b.textContent==="Open service workspace")','workspace available');
 await clickText('Open service workspace');await wait('Array.from(document.querySelectorAll("dialog button")).some(b=>b.textContent==="Activity dashboard")','activity visible');
 await clickText('Activity dashboard');await wait('!!document.querySelector("#collab-detail-target_lot")','filter form');
 async function apply(filters){
  await evaluate('(()=>{const values='+JSON.stringify(filters)+',f=document.querySelector("#collab-detail-target_lot").form;for(const [k,v] of Object.entries(values)){const i=f.elements.namedItem(k);if(!Array.from(i.options).some(o=>o.value===v))throw Error("missing filter "+k);i.value=v;}f.requestSubmit();return true;})()');
  await wait('(()=>{const f=document.querySelector("#collab-detail-target_lot");return f&&f.form.nextElementSibling?.tagName==="DL"&&!f.form.querySelector("button[type=submit]").disabled;})()','filtered report');
  return evaluate('Array.from(document.querySelector("#collab-detail-target_lot").form.nextElementSibling.querySelectorAll("dd")).map(d=>d.textContent)');
 }
 const filtered=await apply({target_lot:lot,target_member:scope.accountId,current_status:'submitted',event_action:'submit'});
 assert.deepEqual(filtered,['1','1','0','0','0']);
 const zero=await apply({target_lot:lot,target_member:scope.accountId,current_status:'validated',event_action:'submit'});
 assert.deepEqual(zero,['0','0','0','0','0']);
 for(const lang of ['fr','ar','en']){
  await evaluate('window.panel.open('+JSON.stringify(lang)+',document.querySelector("#open"))');
  assert.equal(await evaluate('document.querySelector("dialog").lang'),lang);
  assert.equal(await evaluate('document.querySelector("dialog").dir'),lang==='ar'?'rtl':'ltr');
  assert.equal(await evaluate('document.querySelectorAll("[id^=collab-detail-]").length'),4);
  assert.equal(await evaluate('document.querySelector("#collab-detail-target_lot").value'),lot);
 }
 console.log('PASS H25 actual panel four filters, exact positive/zero counts and FR EN AR RTL');
 console.log('RESULT real activity filter UI PASS');
}catch(e){console.error('Browser stage failed: '+stage+' — '+e.message);console.error('Browser response paths/status only: '+JSON.stringify(responses.slice(-30)));console.error('Browser transport failures: '+JSON.stringify(failures.slice(-12)));try{console.error('Browser form diagnostic: '+JSON.stringify(await readDiagnostic()));}catch{}process.exitCode=1;}
finally{try{pg('update zscore_private.clinical_gate set synthetic_enabled=false where singleton');assert.equal(pg('select synthetic_enabled from zscore_private.clinical_gate'),'f');}catch{process.exitCode=1;console.error('Synthetic gate close verification failed');}ws?.close();chrome.kill();await new Promise(r=>server.close(r));}
