import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdtempSync,openSync,writeSync,closeSync,statSync,statfsSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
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
 await send('Page.enable');await send('Network.enable');
 await send('Network.setBlockedURLs',{urls:['*supabase.co*','https://*']});
 await send('Page.addScriptToEvaluateOnNewDocument',{source:"if(location.origin==='http://127.0.0.1:8543'){localStorage.setItem('zscore-context-tour-v1','1');if(!localStorage.getItem('zscore-ui-v2'))localStorage.setItem('zscore-ui-v2',JSON.stringify({language:'en',theme:'light'}));}"});

 stage='signed full shell';
 await send('Page.navigate',{url:'http://127.0.0.1:8543/'});
 await wait('!!document.querySelector("#single-form")&&!ReleaseGuard.failed','full release opens');
 await send('Page.bringToFront');
 await ev('(()=>{window.ciFocusEvents=[];document.addEventListener("focusin",e=>{ciFocusEvents.push({tag:e.target.tagName,id:e.target.id,action:e.target.dataset?.action??null,dialog:!!document.querySelector(".context-tour-host[open]")});if(ciFocusEvents.length>80)ciFocusEvents.shift();},true);return true;})()');

 let failures=0,checks=0;
 const click=async selector=>ev('(()=>{const b=document.querySelector('+JSON.stringify(selector)+');if(!b)throw Error("button missing");b.click();return true;})()');
 const change=async(selector,value)=>ev('(()=>{const b=document.querySelector('+JSON.stringify(selector)+');if(!b)throw Error("field missing");b.value='+JSON.stringify(value)+';b.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
 const key=async(k,code)=>{await send('Input.dispatchKeyEvent',{type:'keyDown',key:k,code:k,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code});await send('Input.dispatchKeyEvent',{type:'keyUp',key:k,code:k,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code});};
 const nav=async page=>{assert.equal(await ev('!!document.querySelector("dialog[open]")'),false,'cannot navigate behind a modal');await click('#main-nav [data-page='+page+']');await wait('document.querySelector("#main-nav [data-page='+page+']")?.getAttribute("aria-current")==="page"','navigate '+page);};
 async function test(label,fn){stage=label;checks++;try{await fn();console.log('PASS '+label);}catch(e){failures++;console.log('FAIL '+label+' '+e.message.slice(0,150));}}
 for(const lang of ['fr','en','ar']){
  await ev('localStorage.setItem("zscore-ui-v2",JSON.stringify({language:'+JSON.stringify(lang)+',theme:"light"}));true');
  await send('Page.reload');await wait('!!document.querySelector("#single-form")&&!ReleaseGuard.failed','language reload');
  await ev('(()=>{window.ciFocusEvents=[];window.ciGuideTrace=[];document.addEventListener("focusin",e=>{ciFocusEvents.push({tag:e.target.tagName,id:e.target.id,action:e.target.dataset?.action??null,dialog:!!document.querySelector(".context-tour-host[open]")});if(ciFocusEvents.length>100)ciFocusEvents.shift();},true);return true;})()');
  // Initial first-use guide may already be open before the manual guide test.
  // Never click navigation behind a modal using DOM automation.
  await pause(600);
  if(await ev('!!document.querySelector(".context-tour-host[open]")')){
    await key('Escape',27);
    await wait('!document.querySelector(".context-tour-host")','dismiss startup guide before navigation');
    console.log('PASS explicitly dismissed startup guide before '+lang+' manual navigation');
  }
  assert.equal(await ev('!!document.querySelector("dialog[open]")'),false);
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await test('A16 date settings and canonical date roundtrip '+lang,async()=>{
   for(const [fmt,value] of [['dmy','05/12/2024'],['mdy','12/05/2024'],['iso','2024-12-05']]){
    await nav('settings');await change('#dateFormat-button',fmt);await nav('single');await change('#single-ageMode','dates');
    const valid=await ev('(()=>{const e=document.querySelector("#single-birthDate");e.value='+JSON.stringify(value)+';e.dispatchEvent(new Event("change",{bubbles:true}));return {format:e.dataset.calendarDate,canonical:WorkspaceApp.readCalendarInput(e)};})()');assert.equal(valid.format,fmt);assert.equal(valid.canonical,'2024-12-05');
   }
   const arab=await ev('WorkspaceApp.parseCalendarInput("٠٥/١٢/٢٠٢٤","dmy")');assert.equal(arab,'2024-12-05');
  });
  await test('personal calculation and result navigation '+lang,async()=>{
   await nav('single');await change('#single-ageMode','months');
   await form({caseId:'SYNTHETIC-UI-'+lang,name:'Synthetic UI',ageMode:'months',ageYears:'2',ageMonths:'3',gender:'F',position:'H',weight:'12000',height:'88',muac:'130',oedema:'n'});
   await ev('document.querySelector("#single-form").requestSubmit()');await wait('!!document.querySelector("#single-results .indicator .score")&&!document.querySelector("#single-error:not([hidden])")','result');
   for(const view of ['charts','details','summary']){
    await click('[data-action=workspace-view][data-scope=single][data-view='+view+']');
    assert.equal(await ev('document.querySelector("#single-view-'+view+'")?.hidden'),false);
   }
  });
  await test('guide sandbox and keyboard closure '+lang,async()=>{
   await nav('references');assert.equal(await ev('!!document.querySelector("dialog[open]")'),false);await wait('document.querySelectorAll(".quick-guide-grid details").length===5','references rendered');await pause(500);assert.equal(await ev('document.querySelectorAll(".quick-guide-grid details").length'),5);
   const draft=await ev('JSON.stringify(Object.entries(localStorage).filter(([k])=>k.startsWith("zscore-work-v5-")))');
   const point=await ev('(()=>{const b=document.querySelector("[data-action=start-context-tour]");b.scrollIntoView({block:"center",behavior:"instant"});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,visible:r.width>0&&r.height>0,focused:document.hasFocus()};})()');assert(point.visible);
   await send('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',clickCount:1});
   await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.x,y:point.y,button:'left',clickCount:1});
   await wait('!!document.querySelector(".context-tour-host[open] [data-tour=next]")','tour ready');
   assert.equal(await ev('document.querySelector(".context-tour-host iframe").getAttribute("sandbox")'),'allow-same-origin');
   assert.equal(await ev('document.querySelector(".context-tour-host iframe").contentDocument.querySelectorAll("script").length'),0);
   await click('.context-tour-host [data-tour=next]');await wait('!!document.querySelector(".context-tour-host [data-tour=prev]")','tour step');
   await click('.context-tour-host [data-tour=prev]');await pause(250);
   await ev('document.querySelector(".context-tour-host [data-tour=next]")?.focus();true');
   await key('Escape',27);
   await wait('!document.querySelector(".context-tour-host")','guide closure');
   assert.equal(await ev('JSON.stringify(Object.entries(localStorage).filter(([k])=>k.startsWith("zscore-work-v5-")))'),draft);
   try{await wait('document.activeElement?.dataset.action==="start-context-tour"','guide restores opener focus');}
   catch(e){console.log('GUIDE FOCUS DIAGNOSTIC '+JSON.stringify(await ev('(()=>{const a=document.activeElement,b=document.querySelector("[data-action=start-context-tour]");return {focused:document.hasFocus(),active:{tag:a?.tagName,id:a?.id,action:a?.dataset?.action},launcher:{id:b?.id,connected:b?.isConnected,visible:!!b?.getClientRects().length},events:window.ciFocusEvents?.slice(-30),trace:window.ciGuideTrace?.slice(-30)};})()')));throw e;}
   for(const [width,height] of [[390,844],[844,390],[320,480]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await pause(300);
    await ev('(()=>{const b=document.querySelector("[data-action=start-context-tour]");b.focus();b.click();return true;})()');
    await wait('!!document.querySelector(".context-tour-host[open] [data-tour=next]")','tour at responsive viewport');
    const m=await ev('(()=>{const t=document.querySelector("#tour-tip").getBoundingClientRect();return {left:t.left,right:t.right,top:t.top,bottom:t.bottom,w:innerWidth,h:innerHeight};})()');
    assert(m.left>=-2&&m.right<=m.w+2&&m.top>=-2&&m.bottom<=m.h+2,'guide tooltip viewport overflow');
    await key('Escape',27);await wait('!document.querySelector(".context-tour-host")','responsive guide closure');
   }
   await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  });
  await test('history tabs and portrait/landscape reflow '+lang,async()=>{
   await nav('history');
   for(const view of ['versions','backup']){await click('[data-action=workspace-view][data-scope=history][data-view='+view+']');assert.equal(await ev('document.querySelector("#history-view-'+view+'").hidden'),false);}
   for(const [width,height] of [[390,844],[844,390],[320,480]]){await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await pause(200);const m=await ev('({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth})');assert(m.s<=m.w+2,'horizontal overflow '+width+'x'+height);}
  });
 }
 console.log('RESULT Q4 functional groups='+checks+' failures='+failures+' (synthetic desktop Chrome, not physical mobile/native picker)');if(failures)process.exitCode=1;
 assert.deepEqual(external,[],'no external request should occur');
}catch(e){console.error('PWA stage failed: '+stage+' — '+e.message);process.exitCode=1;}
finally{ws?.close();chrome.kill();await new Promise(r=>server.close(r));}
