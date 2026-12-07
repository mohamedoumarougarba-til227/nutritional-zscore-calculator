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
 await send('Network.enable');
 await send('Network.setBlockedURLs',{urls:['*supabase.co*','https://*']});
 await send('Page.addScriptToEvaluateOnNewDocument',{source:"if(location.origin==='http://127.0.0.1:8543'){localStorage.setItem('zscore-context-tour-v1','1');if(!localStorage.getItem('zscore-ui-v2'))localStorage.setItem('zscore-ui-v2',JSON.stringify({language:'en',theme:'light'}));}"});

 stage='signed full shell';
 await send('Page.navigate',{url:'http://127.0.0.1:8543/'});
 await wait('!!document.querySelector("#single-form")&&!ReleaseGuard.failed','full release opens');
 if(process.env.QUAL_SCOPE==='volume-5000000'){
   stage='volume preflight';
   const n=5000000, id=randomUUID(), file=join(process.env.RUNNER_TEMP,'synthetic-five-million.csv'), fd=openSync(file,'w'), sourceHash=createHash('sha256');
   let buf='name,caseId,ageDays,weight,height,gender,position,oedema\n';
   const flush=()=>{const bytes=Buffer.from(buf);writeSync(fd,bytes);sourceHash.update(bytes);buf='';};
   for(let k=1;k<=n;k++){buf+='Synthetic '+k+',CI-'+String(k).padStart(8,'0')+',365,8500,75,'+(k%2?'M':'F')+',L,n\n';if(k%10000===0)flush();}if(buf)flush();closeSync(fd);
   const fs=statfsSync(process.env.RUNNER_TEMP);console.log('INPUT rows='+n+' bytes='+statSync(file).size+' sha256='+sourceHash.digest('hex')+' free='+fs.bavail*fs.bsize);
   assert(fs.bavail*fs.bsize>12*1024**3,'runner disk preflight below 12 GiB');
   const attach=async()=>{await ev('(()=>{const i=document.createElement("input");i.id="ci-volume-file";i.type="file";document.body.appendChild(i);return true;})()');const {root}=await send('DOM.getDocument');const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#ci-volume-file'});assert(nodeId);await send('DOM.setFileInputFiles',{nodeId,files:[file]});assert.equal(await ev('document.querySelector("#ci-volume-file").files[0].size'),statSync(file).size);};
   const run=async(label,code,limit)=>{stage=label;await ev('(()=>{window.ciTask={state:"running",rows:0};(async()=>{'+code+'})().then(v=>{window.ciTask={...window.ciTask,state:"done",value:v};},e=>{window.ciTask={...window.ciTask,state:"error",message:e.message,name:e.name,checkpoint:e.csvCheckpoint??null};});return true;})()');let prior=-1;const start=Date.now();for(;;){const t=await ev('window.ciTask');if(t.state==='error')throw Error(JSON.stringify(t));if(t.state==='done'){console.log('PASS '+label+' '+JSON.stringify(t.value)+' seconds='+((Date.now()-start)/1000).toFixed(1));return t.value;}if(t.rows!==prior&&t.rows%50000===0){prior=t.rows;console.log('PROGRESS '+label+' rows='+t.rows+' elapsed_s='+Math.floor((Date.now()-start)/1000));}if(Date.now()-start>limit)throw Error('phase deadline at '+t.rows);await pause(1500);}};
   await attach();
   const q=await ev('navigator.storage.estimate()');console.log('BROWSER QUOTA '+JSON.stringify(q));assert(q.quota-q.usage>9*1024**3,'browser quota preflight below 9 GiB');
   const idq=JSON.stringify(id);
   let prefix=await run('stage verified prefix', 'const s=await PersonalCSVStage.open();try{let stop=false;try{await CSVManager.stageFile(document.querySelector("#ci-volume-file").files[0],'+idq+',s,{extended:true,cancelled:()=>stop,progress:n=>{ciTask.rows=n;if(n>=2500000)stop=true;}});throw Error("cancel not observed");}catch(e){if(e.message!=="csvCancelled")throw e;}const j=await s.resumeCheckpoint('+idq+');if(j.rows!==2500000)throw Error("prefix count");return {rows:j.rows,blocks:j.blocks,lastDigest:j.lastDigest};}finally{s.close();}',55*60*1000);
   await send('Page.reload');await wait('!!document.querySelector("#single-form")&&!ReleaseGuard.failed','reload isolated profile');await attach();
   const after=await ev('(async()=>{const s=await PersonalCSVStage.open();try{const j=await s.resumeCheckpoint('+idq+');return {rows:j.rows,blocks:j.blocks,lastDigest:j.lastDigest};}finally{s.close();}})()');assert.deepEqual(after,prefix);
   const finished=await run('resume same physical file', 'const s=await PersonalCSVStage.open();try{const j=await CSVManager.stageFile(document.querySelector("#ci-volume-file").files[0],'+idq+',s,{extended:true,requireExisting:true,progress:n=>ciTask.rows=n});return {rows:j.rows,blocks:j.blocks,status:j.status,fingerprint:j.fingerprint};}finally{s.close();}',55*60*1000);assert.equal(finished.rows,n);assert.equal(finished.blocks,10000);assert.equal(finished.status,'verified');
   await run('real scientific engine calculation', 'const s=await PersonalCSVStage.open();try{const d=await Promise.all(["who-official","who-2007","who-additional","cdc-growth"].map(x=>fetch("/data/"+x+".json").then(r=>r.json())));const engine=new GrowthEngine(...d);const j=await CSVManager.calculateStage(s,'+idq+',"R0.60 synthetic qualification 4.7.0",o=>engine.calculate(o),{progress:n=>ciTask.rows=n});const f=await s.readBlock('+idq+',0),l=await s.readBlock('+idq+',j.blocks-1);if(f.entries[0].caseId!=="CI-00000001"||l.entries.at(-1).caseId!=="CI-05000000"||!Number.isFinite(f.results[0].weightForAge.zscore)||!Number.isFinite(l.results.at(-1).weightForAge.zscore)||f.results[0].childId!==f.entries[0].id||l.results.at(-1).childId!==l.entries.at(-1).id)throw Error("boundary integrity");return {rows:j.calculatedRows,blocks:j.calculatedBlocks,quota:await navigator.storage.estimate()};}finally{s.close();}',35*60*1000);
   const index=await ev('(async()=>{const s=await PersonalCSVStage.open();try{const last=await s.search('+idq+',"caseId","CI-05000000"),first=await s.search('+idq+',"name","Synthetic 1"),second=await s.search('+idq+',"name","Synthetic 1",first.next);if(last.entries.length!==1||last.entries[0].ordinal!==5000000||!last.entries[0].result||!first.next||first.entries.length!==8||second.entries.some(x=>first.entries.some(y=>y.ordinal===x.ordinal)))throw Error("index boundary or paging");return {lastOrdinal:last.entries[0].ordinal,firstPage:first.entries.length,secondPage:second.entries.length};}finally{s.close();}})()');console.log('PASS persisted lookup and pagination '+JSON.stringify(index));
   const out=await run('real streaming export to OPFS', 'const s=await PersonalCSVStage.open();try{const root=await navigator.storage.getDirectory(),h=await root.getFileHandle("ci-export.csv",{create:true}),sink=await h.createWritable();let rows;try{rows=await CSVManager.writeStageCSV(s,'+idq+',sink,{progress:n=>ciTask.rows=n});await sink.close();}catch(e){await sink.abort();throw e;}const f=await h.getFile(),reader=f.stream().getReader();let lines=0,bytes=0;for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.length;for(const c of value)if(c===10)lines++;}return {rows,lines,bytes,quota:await navigator.storage.estimate()};}finally{s.close();}',25*60*1000);assert.equal(out.rows,n);assert.equal(out.lines,n+1);
   console.log('RESULT Q2 five million end-to-end service path PASS (not native file picker or full UI)');
 }else{
   stage='UI matrix';
   let failures=0,checks=0;
   const click=async(selector)=>ev('(()=>{const b=document.querySelector('+JSON.stringify(selector)+');if(!b)throw Error("button missing");b.click();return true;})()');
   for(const lang of ['en','fr','ar']){
     for(const theme of ['light','dark','system']){
       await ev('localStorage.setItem("zscore-ui-v2",JSON.stringify({language:'+JSON.stringify(lang)+',theme:'+JSON.stringify(theme)+'}));true');
       await send('Page.reload');await wait('!!document.querySelector("#single-form")&&!ReleaseGuard.failed','preferences reload');
       for(const width of [320,360,390,768,1024,1366,1440,1920]){
         const height=width<=390?640:900;await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await pause(120);
         const m=await ev('({lang:document.documentElement.lang,dir:document.documentElement.dir,w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,theme:document.documentElement.dataset.theme,form:!!document.querySelector("#single-form")})');
         const ok=m.lang===lang&&m.dir===(lang==='ar'?'rtl':'ltr')&&m.scroll<=m.w+2&&m.form&&(theme==='system'||m.theme===theme);checks++;if(!ok){failures++;console.log('FAIL layout '+JSON.stringify({lang,theme,width,m}));}
       }
     }
   }
   await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
   for(const page of ['batch','history','references','settings','single']){await click('#main-nav [data-page='+page+']');await pause(150);const ok=await ev('document.querySelector("#main-nav [data-page='+page+']")?.getAttribute("aria-current")==="page"');checks++;if(!ok){failures++;console.log('FAIL navigation '+page);}}
   console.log('RESULT Q4 initial layout/navigation checks='+checks+' failures='+failures+' (not exhaustive interaction qualification)');if(failures)process.exitCode=1;
 }
 assert.deepEqual(external,[],'no external request should occur');
}catch(e){console.error('PWA stage failed: '+stage+' — '+e.message);process.exitCode=1;}
finally{ws?.close();chrome.kill();await new Promise(r=>server.close(r));}
