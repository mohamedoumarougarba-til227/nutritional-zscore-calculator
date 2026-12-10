import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{serve}=require('./browser-fixture.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let browser,ws,server,profile;const errors=[],external=[];let seq=0;const pending=new Map();
try{
 server=serve();await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 profile=mkdtempSync(join(tmpdir(),'zscore-fenton-chrome-'));
 browser=spawn(existsSync('/opt/google/chrome/chrome')?'/opt/google/chrome/chrome':'google-chrome',['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--disable-sync','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
 let pages;
 for(let i=0;i<100&&!pages;i++){try{const port=readFileSync(join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];const p=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(p.some(x=>x.type==='page'))pages=p;}catch{}await sleep(100);}
 assert.ok(pages,'Chrome CDP unavailable');ws=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}
 if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);
 if(m.method==='Network.requestWillBeSent'&&/^https?:/.test(m.params.request.url)&&!m.params.request.url.startsWith(origin+'/'))external.push('nonlocal request');
 };
 function send(method,params={}){return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},15000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});}
 async function ev(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
 const invoke=(fn,arg)=>ev('('+fn.toString()+')('+JSON.stringify(arg)+')');
 async function wait(expr){for(let i=0;i<100;i++){try{if(await ev(expr))return;}catch{}await sleep(100);}throw Error('Timeout '+expr);}
 const change=(name,value)=>invoke(({name,value})=>{const e=document.querySelector('form [name="'+name+'"]:not(:disabled)');if(!e)throw Error('missing '+name);e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}));return e.value;},{name,value});
 const click=s=>invoke(s=>{const e=document.querySelector(s);if(!e||e.disabled)throw Error('unavailable '+s);e.click();return true;},s);
 await send('Network.enable');await send('Runtime.enable');await send('Page.enable');
 for(const width of [320,390,1440])for(const lang of ['fr','en','ar'])for(const panel of ['single','batch']){
  await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:origin+'/?lang='+lang+'&panel='+panel});await wait('!!window.fixture&&!!document.querySelector("[name=growthProfile] option[value=fenton]")');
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
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log('PASS 18 real Chrome synthetic form combinations; no external network, storage or provider calls.');
}finally{ws?.close();browser?.kill();if(server)await new Promise(r=>server.close(r));if(profile)try{rmSync(profile,{recursive:true,force:true});}catch{}}
