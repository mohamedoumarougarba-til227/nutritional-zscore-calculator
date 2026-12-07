import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
const profile=await mkdtemp(join(tmpdir(),'zscore-toast-'));
const server=http.createServer(async(req,res)=>{
 try{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/'){
 res.setHeader('content-type','text/html; charset=utf-8');
 res.end('<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/css/workspace.css"></head><body><button id="open">Open</button><dialog id="collaboration-dialog" aria-labelledby="collaboration-dialog-title"></dialog><script>window.CollaborationClient=class {state={phase:"signed_out",accountId:null};async signIn(){await new Promise(r=>setTimeout(r,200));throw Object.assign(new Error("synthetic failure"),{code:"request_failed"})} async requestRecovery(){await new Promise(r=>setTimeout(r,100));}}; window.supabase={};</script><script src="/src/js/components/collaboration-account.js"></script><script>window.panel=new CollaborationAccountPanel(document.querySelector("dialog"));window.panel.open(new URLSearchParams(location.search).get("lang")||"fr",document.getElementById("open"));</script></body></html>');
 }else if(path==='/src/css/workspace.css'||path==='/src/js/components/collaboration-account.js'){res.setHeader('content-type',path.endsWith('.css')?'text/css':'application/javascript');res.end(await readFile(resolve('.'+path)));}else{res.statusCode=404;res.end();}
 }catch(e){res.statusCode=500;res.end(String(e));}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const chrome=spawn('/opt/google/chrome/chrome',['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync','--remote-debugging-address=127.0.0.1','--remote-debugging-port=9222','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
let launchLog='',launchError='';chrome.on('error',e=>{launchError=e.code||String(e)});chrome.stderr.on('data',b=>{launchLog=(launchLog+b.toString()).slice(-5000)});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let ws;
try{
 let page;for(let i=0;i<100;i++){if(launchError||chrome.exitCode!==null)break;try{page=(await (await fetch('http://127.0.0.1:9222/json/list',{signal:AbortSignal.timeout(1000)})).json()).find(t=>t.type==='page');if(page)break}catch{}await delay(200)}if(!page)throw Error('Chrome CDP unavailable '+launchError+' '+launchLog);
 ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 let id=0;const pending=new Map();
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(pending.has(m.id)){const [r,j]=pending.get(m.id);pending.delete(m.id);m.error?j(Error(JSON.stringify(m.error))):r(m.result)}});
 const call=(method,params={})=>new Promise((r,j)=>{const n=++id;pending.set(n,[r,j]);ws.send(JSON.stringify({id:n,method,params}))});
 const ev=async expression=>{const x=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(x.exceptionDetails)throw Error(JSON.stringify(x.exceptionDetails));return x.result.value};
 const wait=async expr=>{for(let i=0;i<100;i++){if(await ev(expr))return;await delay(50)}throw Error('timeout '+expr)};
 await call('Page.enable');
 for(const lang of ['fr','en','ar'])for(const [width,height] of [[1280,900],[390,844],[320,568]]){
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/?lang='+lang});
  await wait('document.querySelector("dialog")?.open && document.querySelector(".collab-submit")!==null && document.documentElement.clientWidth==='+width+' && new URLSearchParams(location.search).get("lang")==="'+lang+'"');
  const snapshot='(()=>{const d=document.querySelector("dialog"),b=d.querySelector(".collab-submit"),s=d.querySelector("[data-collab-status]"),r=x=>{let q=x.getBoundingClientRect();return {top:q.top,bottom:q.bottom,left:q.left,right:q.right,height:q.height,width:q.width}};return {dialog:r(d),button:r(b),toast:r(s),message:s.textContent,position:getComputedStyle(s).position,display:getComputedStyle(s).display,error:s.classList.contains("is-error"),warning:!!d.querySelector(".collab-pilot"),direction:d.dir,scroll:d.querySelector(".collab-body").scrollTop}})()';
  const before=await ev(snapshot);assert.equal(before.warning,false);assert.equal(before.display,'none');assert.equal(before.direction,lang==='ar'?'rtl':'ltr');
  await ev('(()=>{const f=document.querySelector("form");f.elements.email.value="demo@example.invalid";f.elements.password.value="synthetic-only";f.requestSubmit();return true})()');
  await wait('document.querySelector("[data-collab-status]").textContent.length>0');
  const busy=await ev(snapshot);
  assert.equal(busy.position,'absolute');
  assert(Math.abs(busy.dialog.height-before.dialog.height)<1.1,'busy modal height shifted');
  await wait('document.querySelector("[data-collab-status]").classList.contains("is-error")');
  const error=await ev(snapshot);assert(error.message);assert.equal(error.position,'absolute');assert.equal(error.warning,false);
  for(const k of ['top','height']){assert(Math.abs(error.dialog[k]-before.dialog[k])<1.1,'dialog '+k+' changed');assert(Math.abs(error.button[k]-before.button[k])<1.1,'button '+k+' changed')}
  assert(error.toast.bottom<=error.button.top-4&&error.toast.left>=error.dialog.left&&error.toast.right<=error.dialog.right,'toast outside target');
  await ev('(()=>{const p=document.querySelector("input[name=password]");p.value="another-demo";p.dispatchEvent(new Event("input",{bubbles:true}));return true})()');
  assert.equal((await ev(snapshot)).display,'none');
  console.log('PASS '+lang+' '+width+'x'+height+' stable modal and submit coordinates, error overlay and input dismissal');
 }
 console.log('RESULT 9 browser layout/error scenarios PASS');
}finally{ws?.close();chrome.kill();server.close();await delay(300);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
