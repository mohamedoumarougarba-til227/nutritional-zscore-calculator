import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdtempSync} from 'node:fs';
import {randomUUID,randomBytes,createHmac} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {join} from 'node:path';
const status=JSON.parse(readFileSync(process.env.RUNNER_TEMP+'/zscore-status.json','utf8'));
const api=new URL(status.API_URL);
assert(['localhost','127.0.0.1'].includes(api.hostname)&&api.port==='54321'&&api.protocol==='http:');
const key=status.PUBLISHABLE_KEY;
assert(typeof key==='string'&&/^sb_publishable_[A-Za-z0-9_-]{16,256}$/.test(key),'local publishable key missing');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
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
const server=createServer((req,res)=>{
 const body=files.get(req.url);if(body===undefined){res.writeHead(404);return res.end();}
 res.writeHead(200,{'Content-Type':req.url==='/'?'text/html; charset=utf-8':'text/javascript; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'self'; connect-src "+api.origin+"; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'",'Cache-Control':'no-store'});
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
 const ctr=Buffer.alloc(8);ctr.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
 const h=createHmac('sha1',Buffer.from(bytes)).update(ctr).digest(),o=h[19]&15,code=String((h.readUInt32BE(o)&0x7fffffff)%1000000).padStart(6,'0');
 await submit({totp:code});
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
}catch(e){console.error('Browser stage failed: '+stage+' — '+e.message);console.error('Browser response paths/status only: '+JSON.stringify(responses.slice(-30)));console.error('Browser transport failures: '+JSON.stringify(failures.slice(-12)));try{console.error('Browser form diagnostic: '+JSON.stringify(await readDiagnostic()));}catch{}process.exitCode=1;}
finally{ws?.close();chrome.kill();await new Promise(r=>server.close(r));}
