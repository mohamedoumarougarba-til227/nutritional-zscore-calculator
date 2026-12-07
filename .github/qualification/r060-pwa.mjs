import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdtempSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {join,resolve,extname} from 'node:path';
const manifest=JSON.parse(readFileSync('src/release-manifest.json','utf8'));
const hash=b=>createHash('sha256').update(b).digest('hex');
for(const [path,expected] of Object.entries(manifest.assets))assert.equal(hash(readFileSync(join('src',path==='./'?'index.html':path))),expected,'signed asset '+path);
console.log('PASS '+Object.keys(manifest.assets).length+' exact pinned resources');
const root=resolve('src'),types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ttf':'font/ttf','.txt':'text/plain','.xml':'application/xml','.zip':'application/zip'};
let networkDisabled=false,networkRequests=0;
const server=createServer((req,res)=>{
 if(networkDisabled){networkRequests++;res.destroy();return;}
 const pathname=new URL(req.url,'http://127.0.0.1').pathname;
 const file=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
 if(!file.startsWith(root+'/')){res.writeHead(403);return res.end();}
 try{const bytes=readFileSync(file);res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(bytes);}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(8543,'127.0.0.1',r));
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const profile=mkdtempSync(join(process.env.RUNNER_TEMP,'zscore-pwa-'));
const executable=existsSync('/opt/google/chrome/chrome')?'/opt/google/chrome/chrome':'google-chrome';
const chrome=spawn(executable,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync','--remote-debugging-address=127.0.0.1','--remote-debugging-port=9222','--user-data-dir='+profile,'--window-size=1440,1000','about:blank'],{stdio:['ignore','ignore','pipe']});
let ws,stage='launch',launchLog='';chrome.stderr.on('data',b=>{launchLog=(launchLog+b.toString()).slice(-3000);});
try{
 let pages;for(let i=0;i<150;i++){if(chrome.exitCode!==null)break;try{const a=await(await fetch('http://127.0.0.1:9222/json/list',{signal:AbortSignal.timeout(1000)})).json();if(a.some(x=>x.type==='page')){pages=a;break;}}catch{}await pause(200);}
 if(!pages)throw Error('Chrome startup failed '+launchLog.split('\n').filter(x=>/ERROR|FATAL/.test(x)).slice(-4).join('\n'));
 ws=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 let serial=0;const pending=new Map(),external=[];
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error('CDP error '+m.error.message)):p.resolve(m.result);}if(m.method==='Network.requestWillBeSent'){const u=new URL(m.params.request.url);if(u.protocol.startsWith('http')&&u.origin!=='http://127.0.0.1:8543')external.push(u.origin);}};
 function send(method,params={}){return new Promise((resolve,reject)=>{const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},20000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});}
 const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('browser evaluation failed');return r.result.value;};
 const wait=async(expression,label)=>{for(let i=0;i<225;i++){try{const v=await ev(expression);if(v)return v;}catch{}await pause(200);}throw Error('timeout: '+label);};
 const form=values=>ev('(()=>{for(const [k,v] of Object.entries('+JSON.stringify(values)+')){const e=document.getElementById("single-"+k);if(!e)throw Error("field");e.value=v;}document.getElementById("single-height").dispatchEvent(new Event("input",{bubbles:true}));return true;})()');
 await send('Network.enable');
 await send('Network.setBlockedURLs',{urls:['*supabase.co*','https://*']});
 await send('Page.addScriptToEvaluateOnNewDocument',{source:"if(location.origin==='http://127.0.0.1:8543'){localStorage.setItem('zscore-context-tour-v1','1');if(!localStorage.getItem('zscore-ui-v2'))localStorage.setItem('zscore-ui-v2',JSON.stringify({language:'en',theme:'light'}));}"});
 stage='signed full shell';
 await send('Page.navigate',{url:'http://127.0.0.1:8543/'});
 await wait('!!document.querySelector("#single-form")&&!ReleaseGuard.failed','full release opens');
 await wait('(async()=>!!(await navigator.serviceWorker.getRegistration())?.active)()','normal service worker active');
 await send('Page.reload');
 await wait('!!document.querySelector("#single-form")&&!ReleaseGuard.failed&&!!navigator.serviceWorker.controller','full release controlled');
 const cache=await ev("(async()=>{const keys=await caches.keys(),name=keys.find(x=>x.startsWith('zscore-release-"+manifest.id+"-'));if(!name)return null;return (await (await caches.open(name)).keys()).map(x=>new URL(x.url).pathname);})()");
 assert.equal(cache.length,Object.keys(manifest.assets).length-2);
 assert(cache.includes('/js/services/collaboration-client.js')&&cache.includes('/js/components/collaboration-account.js'));
 console.log('PASS exact normal service worker controls full shell; '+cache.length+' cached assets');
 stage='signed panel and personal draft isolation';
 await form({caseId:'SYNTHETIC-PWA',name:'Synthetic only',ageMode:'months',ageYears:'2',ageMonths:'3',gender:'F',position:'H',weight:'12000',height:'88',muac:'130',oedema:'n'});
 const draft=await ev("Object.entries(localStorage).filter(([k,v])=>k.startsWith('zscore-work-v5-')&&v.includes('SYNTHETIC-PWA')).map(([k,v])=>({k,v}))");
 assert(draft.length>0,'local checkpoint missing');
 await ev("Array.from(document.querySelectorAll('[data-action=collaboration-account]')).find(b=>b.getClientRects().length).click()");
 await wait('document.querySelector("#collaboration-dialog").open&&!!document.querySelector("#collaboration-dialog input[name=email]")','real panel opens from shell');
 await ev('document.querySelector("#collaboration-dialog .collab-close").click()');
 assert.equal(await ev('document.querySelector("#single-caseId").value'),'SYNTHETIC-PWA');
 assert.deepEqual(await ev("Object.entries(localStorage).filter(([k,v])=>k.startsWith('zscore-work-v5-')&&v.includes('SYNTHETIC-PWA')).map(([k,v])=>({k,v}))"),draft);
 console.log('PASS real shell collaboration panel opens and closes without altering personal checkpoint');
 stage='offline scientific calculation';
 networkDisabled=true;
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 await wait('navigator.onLine===false','browser offline');
 await ev('document.querySelector("#single-form").requestSubmit()');
 await wait('!!document.querySelector("#single-results .indicator .score")&&!document.querySelector("#single-error:not([hidden])")','offline result');
 const scores=await ev('Array.from(document.querySelectorAll("#single-results .indicator .score")).map(x=>x.textContent.trim())');
 assert(scores.length>=3&&scores.some(s=>/\d/.test(s)));
 const beforeReload=await ev("Object.entries(localStorage).filter(([k,v])=>k.startsWith('zscore-work-v5-')&&v.includes('SYNTHETIC-PWA')).map(([k,v])=>({k,v}))");
 assert(beforeReload.length>=1);
 await send('Page.reload');
 await wait('!!document.querySelector("#single-form")&&!ReleaseGuard.failed&&!!navigator.serviceWorker.controller','offline reload from verified cache');
 const afterReload=await ev("Object.entries(localStorage).filter(([k,v])=>k.startsWith('zscore-work-v5-')&&v.includes('SYNTHETIC-PWA')).map(([k,v])=>({k,v}))");
 assert(beforeReload.every(x=>afterReload.some(y=>x.k===y.k&&x.v===y.v)));
 console.log('PASS offline calculation and reload with personal checkpoint preserved');
 assert.deepEqual(external,[],'no external request should occur during personal/offline test');
 console.log('PASS no hosted API or external requests');
 console.log('RESULT 5 signed full PWA groups PASS');
}catch(e){console.error('PWA stage failed: '+stage+' — '+e.message);process.exitCode=1;}
finally{ws?.close();chrome.kill();await new Promise(r=>server.close(r));}
