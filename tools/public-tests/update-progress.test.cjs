'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {WorkspaceApp}=require('../../src/js/workspace-app.js');
const app=()=>{const a=Object.create(WorkspaceApp.prototype);a.prefs={language:'en'};a.translations=require('../../src/data/interface-translations.json');return a;};
test('update download has real verified asset counts, rejects other workers and backwards messages',()=>{
 const a=app(),worker={state:'installing'},rev='a'.repeat(64);a.offlineRegistration={active:{},installing:worker};a.paintUpdateProgress=()=>{};
 const message=(done,phase='downloading',source=worker)=>({source,data:{type:'RELEASE_INSTALL_PROGRESS',revision:rev,phase,done,total:10}});
 assert.equal(a.acceptReleaseProgress(message(2,'downloading',{})),false);assert.equal(a.acceptReleaseProgress(message(4)),true);assert.equal(a.acceptReleaseProgress(message(2)),false);assert.equal(a.acceptReleaseProgress(message(11)),false);assert.match(a.updateProgressHTML(),/max="10" value="4"/);assert.match(a.updateProgressHTML(),/4 \/ 10/);assert.equal(a.acceptReleaseProgress(message(10,'committing')),true);assert.doesNotMatch(a.updateProgressHTML(),/value="/);assert.match(a.updateProgressHTML(),/Finalizing/);assert.equal(a.acceptReleaseProgress(message(10)),false);
 a.offlineRegistration.installing=null;assert.match(a.updateProgressHTML(),/Preparing download/);
});
test('detected update retries automatically, with bounded retries and no automatic activation',()=>{
 const a=app(),original=Object.getOwnPropertyDescriptor(globalThis,'navigator'),set=globalThis.setTimeout,clear=globalThis.clearTimeout;let timer,checks=0;
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{onLine:true,serviceWorker:{}}});
 globalThis.setTimeout=(fn,delay)=>{timer={fn,delay};return 1;};globalThis.clearTimeout=()=>{};
 try{a.pendingUpdate={target:'a'.repeat(64)};a.offlineRegistration={active:{}};a.checkUpdate=manual=>{assert.equal(manual,false);checks++;};a.scheduleDetectedUpdate();assert.equal(timer.delay,4000);assert.equal(a.updateNoticeState().stage,'downloading');assert.match(a.updateHTML(),/release-progress/);timer.fn();assert.equal(checks,1);a.scheduleDetectedUpdate();assert.equal(timer.delay,12000);timer.fn();a.scheduleDetectedUpdate();assert.equal(checks,2);assert.equal(a.updateNoticeState().stage,'failed');a.offlineRegistration.waiting={};a.updateError=null;assert.equal(a.updateNoticeState().stage,'ready');assert.doesNotMatch(a.updateHTML(),/release-progress/);}finally{globalThis.setTimeout=set;globalThis.clearTimeout=clear;if(original)Object.defineProperty(globalThis,'navigator',original);else delete globalThis.navigator;}
});
test('worker reports only verified application file counts, finalizes after verification and keeps manual activation',async()=>{
 const template=fs.readFileSync(path.join(__dirname,'../scripts/service-worker.template.js'),'utf8'),handlers={},messages=[],cached=[],release={id:'x',revision:'a'.repeat(64),assets:{'a.js':'00','b.js':'00','data/zscore-sources.zip':'00'}};
 const client={id:'one',url:'https://example.test/app/',postMessage:m=>messages.push({...m})};let activation=0;
 const ctx={RELEASE:release,URL,Request,Response,Uint8Array,Date,crypto:{subtle:{digest:async()=>new Uint8Array([0]).buffer}},fetch:async()=>new Response('asset'),caches:{open:async()=>({put:async url=>cached.push(url)})},self:{registration:{scope:client.url},location:{origin:'https://example.test'},clients:{matchAll:async()=>[client]},addEventListener:(name,fn)=>handlers[name]=fn,skipWaiting:async()=>activation++}};
 vm.runInNewContext(template,ctx);let installing;handlers.install({waitUntil:p=>installing=p});await installing;
 assert.deepEqual(messages.map(m=>[m.phase,m.done,m.total]),[['downloading',0,2],['downloading',2,2],['committing',2,2]]);assert.equal(cached.length,2);assert.equal(activation,0);handlers.message({data:{type:'RELEASE_PROGRESS_REQUEST'},source:client});assert.equal(messages.at(-1).phase,'committing');
});
