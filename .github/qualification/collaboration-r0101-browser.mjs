import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {randomUUID,randomBytes,createHash,createHmac} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {join} from 'node:path';

const status=JSON.parse(readFileSync(process.env.RUNNER_TEMP+'/zscore-r0101-status.json','utf8'));
const api=new URL(status.API_URL);
assert.equal(api.origin,'http://127.0.0.1:54321');
const key=status.PUBLISHABLE_KEY;
assert.match(key,/^sb_publishable_[A-Za-z0-9_-]{16,256}$/);
const serviceKey=status.SERVICE_ROLE_KEY||status.SECRET_KEY;
assert.ok(typeof serviceKey==='string'&&serviceKey.length>30);
const db='supabase_db_zscore-member-r0101';
const pg=sql=>execFileSync('docker',['exec',db,'psql','-XqAt','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-c',sql],{encoding:'utf8'}).trim();
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const uuid=v=>{assert.match(v,/^[0-9a-f-]{36}$/i);return v};
const none={read_own:false,read_all:false,contribute:false,review:false,export:false,restore:false};
async function post(path,body,token=null,admin=false){
 const res=await fetch(api.origin+path,{method:'POST',headers:{apikey:admin?serviceKey:key,Authorization:'Bearer '+(token||(admin?serviceKey:key)),'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 if(!res.ok)throw Error('Local HTTP '+path+' '+res.status+' '+(await res.json().catch(()=>({}))).code);
 return res.json();
}
const rpc=(token,name,args={})=>post('/rest/v1/rpc/'+name,args,token);
const makeUser=async name=>{
 const email=name+'-'+randomUUID()+'@example.invalid',password='T!'+randomBytes(24).toString('hex');
 const u=await post('/auth/v1/admin/users',{email,password,email_confirm:true},null,true);
 const session=await post('/auth/v1/token?grant_type=password',{email,password});
 assert.equal(session.user.id,u.id);return {id:uuid(u.id),email,password,token:session.access_token};
};
assert.equal(pg('select synthetic_enabled from zscore_private.clinical_gate'),'f');
assert.equal(pg('select count(*) from auth.users'),'0');
let browser,ws,server,profile,stage='fixture';
const responses=[],errors=[],requestMethods=new Map();
try{
 const owner=await makeUser('synthetic-owner'),member=await makeUser('synthetic-member');
 const org=uuid(await rpc(owner.token,'collab_create_organization',{org_name:'Synthetic organization',profile_name:'Synthetic owner',request_key:randomUUID()}));
 const service=uuid(await rpc(owner.token,'collab_create_service',{target_org:org,service_name:'Synthetic service',request_key:randomUUID()}));
 pg("insert into public.collab_org_memberships(organization_id,user_id,role) values ('"+org+"','"+member.id+"','member')");
 const sc={target_org:org,target_service:service};
 await rpc(owner.token,'collab_change_service_member',{...sc,target_user:owner.id,new_role:'manager',new_status:'active',expected_revision:0,reason:'Synthetic owner assignment',request_key:randomUUID()});
 await rpc(owner.token,'collab_set_clinical_authorization_checked',{...sc,target_user:owner.id,permissions:{...none,read_own:true,read_all:true,contribute:true,review:true,export:true,restore:true},expected_revision:0,expected_org_revision:1,expected_service_revision:1,reason:'Synthetic owner authorization',request_key:randomUUID()});
 const p=readFileSync('src/js/components/collaboration-account.js','utf8').replace(/const ORIGIN='[^']+';/,()=> "const ORIGIN='"+api.origin+"';").replace(/const PUBLISHABLE_KEY="[^"]+";/,()=> 'const PUBLISHABLE_KEY="'+key+'";');
 const c=readFileSync('src/js/services/collaboration-client.js','utf8').replace(/const ZSCORE_COLLAB_URL='[^']+';/,()=> "const ZSCORE_COLLAB_URL='"+api.origin+"';");
 assert.ok(p.includes("const ORIGIN='"+api.origin+"';")&&p.includes('const PUBLISHABLE_KEY="'+key+'";')&&c.includes("const ZSCORE_COLLAB_URL='"+api.origin+"';"));
 assert.ok(!p.includes('.supabase.co')&&!c.includes('.supabase.co'));
 const html='<!doctype html><html lang="en" dir="ltr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><title>Synthetic collaboration panel</title><body><header><div id="collaboration-header-context"></div><div id="collaboration-header-account"></div></header><button id="open">Account</button><main><section id="collaboration-page"></section></main><dialog id="collaboration-dialog"></dialog><script src="/bootstrap.js"></script><script src="/sdk.js"></script><script src="/client.js"></script><script src="/storage.js"></script><script src="/panel.js"></script><script src="/harness.js"></script></body></html>';
 const files=new Map([['/',html],['/style.css',readFileSync('src/css/workspace.css','utf8')],['/bootstrap.js',readFileSync('src/js/workspace-bootstrap.js','utf8')],['/sdk.js',readFileSync('src/vendor/supabase/supabase-2.120.0.umd.js','utf8')],['/client.js',c],['/storage.js',readFileSync('src/js/services/storage-manager.js','utf8')],['/panel.js',p],['/harness.js',"window.panel=new CollaborationAccountPanel(document.querySelector('#collaboration-dialog'));window.panel.open('en',document.querySelector('#open'),document.querySelector('#collaboration-page'));"]]);
 server=createServer((req,res)=>{const body=files.get(req.url);if(body===undefined){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':req.url==='/'?'text/html; charset=utf-8':req.url.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src "+api.origin+"; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'",'Cache-Control':'no-store'});res.end(body);});
 await new Promise(r=>server.listen(8542,'127.0.0.1',r));
 profile=mkdtempSync(join(process.env.RUNNER_TEMP,'zscore-r0101-chrome-'));
 browser=spawn(existsSync('/opt/google/chrome/chrome')?'/opt/google/chrome/chrome':'google-chrome',['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--disable-sync','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
 let pages;
 for(let i=0;i<100&&!pages;i++){try{const port=readFileSync(join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];assert.match(port,/^\d+$/);const a=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(a.some(x=>x.type==='page'))pages=a;}catch{}await pause(200);}
 assert.ok(pages,'Chrome CDP unavailable');
 ws=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 let seq=0;const pending=new Map();
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const q=pending.get(m.id);pending.delete(m.id);clearTimeout(q.timer);m.error?q.reject(Error('CDP '+m.error.message)):q.resolve(m.result);}
 if(m.method==='Network.requestWillBeSent')requestMethods.set(m.params.requestId,m.params.request.method);
 if(m.method==='Network.responseReceived'){const u=new URL(m.params.response.url);const method=requestMethods.get(m.params.requestId);if(u.origin===api.origin){if(method!=='OPTIONS'&&m.params.type!=='Preflight')responses.push({path:u.pathname,status:m.params.response.status,method});}else if(u.protocol==='http:'||u.protocol==='https:'){if(u.origin!=='http://127.0.0.1:8542')errors.push('nonlocal browser response');}}
 if(m.method==='Runtime.exceptionThrown')errors.push('browser runtime exception: '+(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text).split('\n')[0]);
 if(m.method==='Page.javascriptDialogOpening'){errors.push('Unexpected native confirmation');void send('Page.handleJavaScriptDialog',{accept:false}).catch(()=>{});}
 };
 function send(method,params={}){return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},20000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));});}
 const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser expression failed: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text).split('\n')[0]);return r.result.value;};
 const invoke=(fn,arg)=>ev('('+fn.toString()+')('+JSON.stringify(arg)+')');
 const wait=async(expr,label)=>{for(let i=0;i<150;i++){try{const v=await ev(expr);if(v)return v;}catch{}await pause(200);}throw Error('Timeout '+label);};
 const click=sel=>invoke(sel=>{const e=document.querySelector(sel);if(!e||e.disabled)throw Error('unavailable control '+sel);e.click();return true;},sel);
 const textClick=(scope,words)=>invoke(({scope,words})=>{const e=[...document.querySelectorAll(scope)].find(x=>words.some(w=>x.textContent.trim()===w));if(!e||e.disabled)throw Error('missing button '+words.join('/'));e.click();return true;},{scope,words});
 const input=(selector,value)=>invoke(({selector,value})=>{const e=document.querySelector(selector);if(!e||e.disabled)throw Error('missing input '+selector);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return e.value;},{selector,value});
 const acceptConfirm=async()=>{await wait('!!document.querySelector(".zscore-confirm-dialog[open]")','shared confirmation');await invoke(()=>{const input=document.querySelector(".zscore-confirm-dialog input");if(input){input.value=document.querySelector(".zscore-confirm-word").textContent;input.dispatchEvent(new Event("input",{bubbles:true}));}return true;},null);await wait('!!document.querySelector(".zscore-confirm-dialog [data-confirm-accept]:not(:disabled)")','confirm ready');await click('.zscore-confirm-dialog [data-confirm-accept]');await wait('!document.querySelector(".zscore-confirm-dialog[open]")','confirmation closed');};
 const cancelConfirm=async()=>{await wait('!!document.querySelector(".zscore-confirm-dialog[open]")','shared cancellation');await click('.zscore-confirm-dialog [data-confirm-cancel]');await wait('!document.querySelector(".zscore-confirm-dialog[open]")','confirmation cancelled');};
 const chooseHistory=async kind=>{await click('[data-org-pane=history]');await wait('document.querySelector("[data-org-pane=history]").getAttribute("aria-expanded")==="true"','history dropdown open');await click('[data-history-kind='+kind+']');await wait('document.querySelector("[data-org-pane=history]").getAttribute("aria-expanded")==="false"&&document.querySelector("[data-history-kind='+kind+']").getAttribute("aria-checked")==="true"&&!document.querySelector(".collab-org-pane .collab-local-loading")','history '+kind);};
 const chooseDirectory=async kind=>{await click('[data-org-pane=members]');await wait('document.querySelector("[data-org-pane=members]").getAttribute("aria-expanded")==="true"','directory open');await click('[data-directory-kind='+kind+']');await wait('document.querySelector("[data-directory-kind='+kind+']").getAttribute("aria-checked")==="true"&&!document.querySelector(".collab-org-pane .collab-local-loading")','directory '+kind);};
 const pane=async k=>{if(k==='history')await chooseHistory('invitations');else if(k==='members')await chooseDirectory('members');else await click('[data-org-pane="'+k+'"]');await wait('document.querySelector("[data-org-pane='+k+'][aria-pressed=true]")&&!document.querySelector(".collab-org-pane .collab-local-loading")','pane '+k);};
 const rpcCount=()=>responses.filter(r=>r.method==='POST'&&r.path.startsWith('/rest/v1/rpc/')).length;
 const countName=name=>responses.filter(r=>r.method==='POST'&&r.path==='/rest/v1/rpc/'+name&&r.status<400).length;
 const until=async fn=>{for(let i=0;i<150;i++){if(fn())return;await pause(200);}throw Error('network warm timeout');};
 await send('Network.enable');await send('Runtime.enable');await send('Page.enable');
 await send('Network.setBlockedURLs',{urls:['*supabase.co*','*brevo.com*']});
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:'http://127.0.0.1:8542/'});
 stage='real login';
 await wait('!!document.querySelector("input[name=password]")','login');
 await invoke(({email,password})=>{const f=document.querySelector('input[name=password]').form;f.elements.email.value=email;f.elements.password.value=password;f.requestSubmit();return true;},{email:owner.email,password:owner.password});
 await wait('!!document.querySelector(".collab-org-card")','authenticated organization list');
 await click('.collab-org-card');
 await wait('!!document.querySelector(".collab-service-card")','organization service');
 stage='warm navigation';
 await until(()=>countName('collab_organization_history_page')>=3&&countName('collab_organization_management_overview')>=1&&countName('collab_member_management_page')>=1&&countName('collab_my_display_name')>=1&&countName('collab_list_ownership_offers')>=1);
 await pause(350);
 const baseline=rpcCount(),latencies=[];
 for(let i=0;i<2;i++)for(const k of ['activity','members','ownership','history','services']){
  const ms=await invoke(k=>{const b=document.querySelector('[data-org-pane="'+k+'"]');const start=performance.now();b.click();if(k==='history')document.querySelector('[data-history-kind=invitations]').click();if(k==='members')document.querySelector('[data-directory-kind=members]').click();if(b.getAttribute('aria-pressed')!=='true'&&!document.querySelector('[data-org-pane="'+k+'"][aria-pressed=true]'))throw Error('tab not selected');return performance.now()-start;},k);
  latencies.push(ms);
 }
 await pause(400);
 assert.equal(rpcCount(),baseline,'cached navigation issued extra RPC');
 console.log('PASS real cached organization navigation, 10 switches, zero additional RPC; DOM milliseconds '+JSON.stringify(latencies.map(x=>Math.round(x*10)/10)));
 stage='R0.116 directory filters and full-width organization panel';
 await chooseDirectory('members');assert.ok(await ev('!!document.querySelector(".collab-members-area")&&!document.querySelector(".collab-invitations-area")'));
 const filterReads=countName('collab_member_management_page');
 await click('.collab-filter-trigger');await wait('document.querySelector(".collab-filter-trigger").getAttribute("aria-expanded")==="true"','filters open');
 await input('input[name=memberSearch]','does-not-exist-r0116');assert.equal(countName('collab_member_management_page'),filterReads);
 await invoke(()=>{document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));return true;},null);assert.equal(await ev('document.querySelector(".collab-filter-trigger").getAttribute("aria-expanded")'),'false');
 await click('.collab-filter-trigger');assert.equal(await ev('document.querySelector("input[name=memberSearch]").value'),'');
 await input('input[name=memberSearch]','does-not-exist-r0116');await click('.collab-filter-actions button[type=submit]');
 await wait('!document.querySelector(".collab-member-table-row")&&!document.querySelector(".collab-filter-trigger:disabled")','filtered empty');await until(()=>countName('collab_member_management_page')>=filterReads+1);assert.equal(countName('collab_member_management_page'),filterReads+1);
 await chooseDirectory('invitations');assert.ok(await ev('!!document.querySelector(".collab-invitations-area")&&!document.querySelector(".collab-members-area")'));
 await chooseDirectory('members');assert.ok(await ev('!!document.querySelector(".collab-filter-trigger .collab-count-pill")&&!document.querySelector(".collab-member-table-row")'));assert.equal(countName('collab_member_management_page'),filterReads+1);
 await click('.collab-filter-trigger');await click('.collab-filter-actions button:first-child');await click('.collab-filter-actions button[type=submit]');await wait('!!document.querySelector(".collab-member-table-row")&&!document.querySelector(".collab-filter-trigger:disabled")','filters reset');
 for(const width of [320,360,390,1440])for(const lang of ['fr','en','ar']){
  await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
  await invoke(lang=>{window.panel.open(lang,document.querySelector('#open'),document.querySelector('#collaboration-page'));return true;},lang);
  await wait('!!document.querySelector(".collab-filter-trigger")','filter locale');
  const geometry=await invoke(()=>{const head=document.querySelector('.collab-members-area .collab-section-heading'),title=head.querySelector('h3'),short=title.querySelector('.collab-directory-label-short'),wide=title.querySelector('.collab-directory-label-wide'),count=title.querySelector('.collab-count-pill'),filter=head.querySelector('.collab-filter-trigger'),refresh=head.querySelector('.collab-labeled-icon'),tab=document.querySelector('[data-org-pane=members]'),tabLabel=tab.querySelector(innerWidth<=760?'.collab-directory-label-short':'.collab-directory-label-wide'),arrow=tab.querySelector('.collab-history-chevron'),rect=e=>e.getBoundingClientRect(),cy=e=>(rect(e).top+rect(e).bottom)/2,visible=e=>getComputedStyle(e).display!=='none',inside=(e,p)=>rect(e).left>=rect(p).left-1&&rect(e).right<=rect(p).right+1,disjoint=(a,b)=>rect(a).right<=rect(b).left+1||rect(b).right<=rect(a).left+1;return {short:visible(short),wide:visible(wide),filterLabel:visible(filter.querySelector('.collab-filter-label')),oneLine:Math.abs(cy(count)-cy(filter))<3&&Math.abs(cy(filter)-cy(refresh))<3&&Math.abs(cy(innerWidth<=760?short:wide)-cy(count))<3,inside:[count,filter,refresh,innerWidth<=760?short:wide].every(e=>inside(e,head)),noOverlap:disjoint(count,filter)&&disjoint(filter,refresh),arrowAligned:Math.abs(cy(tabLabel)-cy(arrow))<3&&disjoint(tabLabel,arrow),titleText:(innerWidth<=760?short:wide).textContent,filterName:filter.getAttribute('aria-label')};},null);
  assert.equal(geometry.short,width<=760);assert.equal(geometry.wide,width>760);assert.equal(geometry.filterLabel,width>760);assert.ok(geometry.oneLine&&geometry.inside&&geometry.noOverlap&&geometry.arrowAligned&&geometry.filterName,JSON.stringify({width,lang,geometry}));if(width<=760&&lang==='fr')assert.equal(geometry.titleText,'Membres');
  await click('.collab-filter-trigger');await wait('document.querySelector(".collab-filter-trigger").getAttribute("aria-expanded")==="true"','responsive filters');
  const fits=await ev('(()=>{const r=document.querySelector(".collab-directory-filter-popover").getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1;})()');assert.ok(fits,'filter bounds '+width+' '+lang);
  assert.equal(await ev('document.querySelectorAll(".collab-filter-actions>button").length'),2);assert.ok(await ev('!!document.querySelector(".collab-filter-head button")'));
  await click('.collab-filter-head button');assert.equal(await ev('document.querySelector(".collab-filter-trigger").getAttribute("aria-expanded")'),'false');
  await click('.collab-filter-trigger');
  await invoke(()=>{document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));return true;},null);
 }
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});await invoke(()=>{window.panel.open('en',document.querySelector('#open'),document.querySelector('#collaboration-page'));return true;},null);
 await click('.collab-org-card[aria-pressed=true]');await wait('!!document.querySelector(".collab-select-empty")&&!document.querySelector(".collab-org-tabs")','organization deselected');assert.ok(await ev('!document.querySelector(".collab-list-panel").hidden'));
 await click('.collab-org-card');await wait('!!document.querySelector(".collab-service-card")','organization reopened');
 await until(()=>countName('collab_organization_history_page')>=6);await pause(350);
 console.log('PASS R0.116 separate directory views, cancel/apply/reset filters, FR/EN/AR bounds, cached navigation and organization deselection');
 console.log('PASS R0.117 two footer controls, accessible icon-only filter, short member title and count in one row, aligned directory chevron at 320/360/390/1440 in FR/EN/AR');
 stage='shared confirmation typed gate and responsive layout';
 for(const width of [360,1440]){await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});for(const language of ['fr','en','ar']){await invoke(language=>{window.confirmationResult=null;window.ZScoreConfirm.ask({language,message:'Synthetic protected operation',severity:'danger',keyword:'delete',countdown:1}).then(v=>window.confirmationResult=v);return true;},language);await wait('!!document.querySelector(".zscore-confirm-dialog[open]")','shared dialog');assert.ok(await ev('document.querySelector(".zscore-confirm-dialog [data-confirm-accept]").disabled'));assert.equal(await ev('document.querySelector(".zscore-confirm-dialog").dir'),language==='ar'?'rtl':'ltr');assert.ok(await ev('document.querySelector(".zscore-confirm-dialog").getBoundingClientRect().width<=innerWidth'));await invoke(()=>{const f=document.querySelector(".zscore-confirm-dialog form");f.dispatchEvent(new Event("submit",{cancelable:true}));return true;},null);assert.ok(await ev('!!document.querySelector(".zscore-confirm-dialog[open]")'));await acceptConfirm();await wait('window.confirmationResult===true','typed confirmation resolved');}}
 await invoke(()=>{window.confirmationResult=null;window.ZScoreConfirm.ask({language:'en',message:'Synthetic cancellation'}).then(v=>window.confirmationResult=v);return true;},null);await cancelConfirm();await wait('window.confirmationResult===false','cancel resolves false');console.log('PASS shared confirmation: FR/EN/AR, mobile/desktop, typed word, countdown, cancellation');
 stage='unified account navigation and responsive layout';
 for(const width of [320,360,390,1440]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
  for(const lang of ['fr','ar','en']){
   await invoke(lang=>window.panel.open(lang,document.querySelector('#open'),document.querySelector('#collaboration-page')),lang);
   if(width<=760){const collapsed=await ev('document.querySelector(".collab-split-layout").classList.contains("is-list-collapsed")');await click('.collab-mobile-org-menu');assert.equal(await ev('document.querySelector(".collab-split-layout").classList.contains("is-list-collapsed")'),!collapsed);await click('.collab-mobile-org-menu');}
   await click('.collab-account-open');
   await wait('!!document.querySelector("#collaboration-action-dialog[open] input[name=profile]")','account profile');
   const bounds=await ev('(()=>{const d=document.querySelector("#collaboration-action-dialog"),r=d.getBoundingClientRect();return [r.width,r.height,r.x,r.y]})()');
   for(const tab of ['emailChange','password','accountSecurity','editProfileName']){
    await click('[data-account-tab="'+tab+'"]');
    await wait('!!document.querySelector("[data-account-tab='+tab+'][aria-pressed=true]")&&!document.querySelector("#collaboration-action-dialog .collab-local-loading")&&!document.querySelector("#collaboration-action-dialog [data-account-tab]:disabled")','account tab '+tab);
    const layout=await ev('(()=>{const d=document.querySelector("#collaboration-action-dialog"),tabs=d.querySelector(".collab-account-tabs");return {lang:d.lang,dir:d.dir,modal:d.open,width:d.getBoundingClientRect().width,inner:innerWidth,overflow:tabs.scrollWidth>tabs.clientWidth+1,count:tabs.children.length};})()');
    assert.equal(layout.lang,lang);assert.equal(layout.dir,lang==='ar'?'rtl':'ltr');assert.equal(layout.modal,true);assert.equal(layout.count,4);assert.ok(layout.width<=layout.inner);assert.equal(layout.overflow,false);
    assert.deepEqual(await ev('(()=>{const r=document.querySelector("#collaboration-action-dialog").getBoundingClientRect();return [r.width,r.height,r.x,r.y]})()'),bounds,'stable account bounds '+lang+' '+width+' '+tab);
   }
   await click('#collaboration-action-dialog .collab-close');await wait('!document.querySelector("#collaboration-action-dialog").open&&!!document.querySelector("[data-org-pane=services][aria-pressed=true]")','account close retains organization');
  }
 }
 await click('.collab-list-toggle');assert.ok(await ev('document.querySelector(".collab-split-layout").classList.contains("is-list-collapsed")'));
 assert.ok(await ev('document.querySelector(".collab-list-panel").hidden&&getComputedStyle(document.querySelector(".collab-list-panel")).display==="none"'));await click('.collab-header-org-toggle');assert.ok(await ev('!document.querySelector(".collab-split-layout").classList.contains("is-list-collapsed")'));
 stage='R0.118 compact metadata and default expanded organization list';
 await pane('services');
 for(const width of [360,1440]){await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});await invoke(()=>{document.documentElement.dataset.theme='dark';return true;},null);const card=await ev('(()=>{const r=document.querySelector(".collab-service-card"),meta=r.querySelector(".collab-service-meta-line"),open=r.querySelector(".collab-service-open"),edit=r.querySelector(".collab-service-edit"),name=r.querySelector(".collab-service-identity>strong"),desc=r.querySelector(".collab-service-description");return {role:!!meta.querySelector(".collab-service-role-label"),count:!!meta.querySelector(".collab-service-member-count"),order:!desc||!!(desc.compareDocumentPosition(meta)&4),open:!!open,edit:!!edit,fit:r.scrollWidth<=r.clientWidth+1,editTop:Math.abs(edit.getBoundingClientRect().top-name.getBoundingClientRect().top)<12};})()');assert.ok(card.role&&card.count&&card.order&&card.open&&card.edit&&card.fit,JSON.stringify(card));if(width===360)assert.ok(card.editTop);await invoke(()=>{document.documentElement.dataset.theme='light';return true;},null);}
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await click('.collab-service-edit');await wait('!!document.querySelector("#collaboration-action-dialog textarea[name=serviceDescription]")','service metadata');
 assert.ok(await ev('document.querySelector("#collaboration-action-dialog .collab-submit").disabled&&!document.querySelector(".collab-service-advanced").open&&!!document.querySelector(".collab-service-advanced>button")&&!document.querySelector(".collab-header-actions>.collab-service-archive-action")'));
 const archiveReads=countName('collab_set_service_archive');await click('.collab-service-advanced>summary');await click('.collab-service-archive-action');await cancelConfirm();assert.equal(countName('collab_set_service_archive'),archiveReads);
 const serviceWrites=countName('collab_edit_service_metadata');const serviceName=await ev('document.querySelector("#collaboration-action-dialog input[name=serviceName]").value');await input('#collaboration-action-dialog input[name=serviceName]',serviceName+' changed');assert.ok(await ev('!document.querySelector("#collaboration-action-dialog .collab-submit").disabled'));await click('#collaboration-action-dialog .collab-metadata-form .collab-mfa-actions button[type=button]');assert.equal(countName('collab_edit_service_metadata'),serviceWrites);
 const renameWrites=countName('collab_rename_organization');await click('.collab-org-rename');await wait('!!document.querySelector("#collaboration-action-dialog .collab-metadata-form input[name=name]")','rename organization');
 assert.ok(await ev('document.querySelector("#collaboration-action-dialog .collab-submit").disabled'));const orgName=await ev('document.querySelector("#collaboration-action-dialog input[name=name]").value');await input('#collaboration-action-dialog input[name=name]',orgName+' changed');assert.ok(await ev('!document.querySelector("#collaboration-action-dialog .collab-submit").disabled'));await click('#collaboration-action-dialog .collab-metadata-form .collab-mfa-actions button[type=button]');assert.equal(countName('collab_rename_organization'),renameWrites);
 await click('.collab-list-toggle');await invoke(async()=>{if(!await window.panel.leavePage())throw Error('leave rejected');await window.panel.open('en',document.querySelector('#open'),document.querySelector('#collaboration-page'));return true;},null);
 await wait('!!document.querySelector(".collab-list-panel")&&!document.querySelector(".collab-list-panel").hidden','expanded on return');
 console.log('PASS R0.118 metadata no-op guards, advanced archive cancel, expanded organization panel after reentry');
 await click('.collab-account-open');await wait('!!document.querySelector("#collaboration-action-dialog input[name=profile]:not(:disabled)")','account profile edit');
 const oldName=await ev('document.querySelector("#collaboration-action-dialog input[name=profile]").value');
 await input('#collaboration-action-dialog input[name=profile]','Synthetic owner updated');
 await click('#collaboration-action-dialog .collab-submit');
 await wait('document.querySelector("#collaboration-action-dialog .collab-account-summary strong")?.textContent==="Synthetic owner updated"&&!document.querySelector("#collaboration-action-dialog .collab-submit:disabled")','profile persisted');
 assert.equal(await rpc(owner.token,'collab_my_display_name'),'Synthetic owner updated');
 assert.equal(await ev('document.querySelector(".collab-account-trigger-label").textContent'),'Synthetic owner updated');
 assert.equal(await ev('document.querySelector(".collab-account-trigger-avatar").textContent'),'SO');
 assert.ok(await ev('document.querySelector(".collab-account-trigger-chevron").getBoundingClientRect().width>0'));
 await input('#collaboration-action-dialog input[name=profile]',oldName);await click('#collaboration-action-dialog .collab-submit');
 await wait('document.querySelector("#collaboration-action-dialog .collab-account-summary strong")?.textContent==='+JSON.stringify(oldName)+'&&!document.querySelector("#collaboration-action-dialog .collab-submit:disabled")','profile restored');
 await click('[data-account-tab=accountSecurity]');
 await textClick('#collaboration-action-dialog .collab-account-sessions button',['Sign out all devices']);
 await cancelConfirm();
 assert.ok(await ev('document.querySelector("#collaboration-action-dialog").open'));
 await click('#collaboration-action-dialog .collab-close');
 console.log('PASS unified account four views, stable bounds in 12 locale/viewport combinations, profile mutation/readback and header initials, sign-out confirmation cancellation, same organization after close, mobile and desktop disclosure');
 stage='real isolated MFA enrollment layout and cancellation';
 await click('.collab-account-open');await wait('!!document.querySelector("#collaboration-action-dialog input[name=profile]:not(:disabled)")','account enrollment profile');
 await click('[data-account-tab=accountSecurity]');
 await textClick('#collaboration-action-dialog .collab-account-security-card button',['Enable two-factor authentication (2FA)']);
 await wait('!!document.querySelector("#collaboration-action-dialog .collab-account-mfa-grid input[name=totp]:not(:disabled)")','synthetic enrollment');
 for(const [width,height] of [[1440,900],[1366,650],[1024,600],[390,720],[360,800],[320,600]]){
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  for(const lang of ['fr','ar','en']){
   await invoke(lang=>window.panel.open(lang,document.querySelector('#open'),document.querySelector('#collaboration-page')),lang);
   const identity=await ev('(()=>{const d=document.querySelector("#collaboration-action-dialog"),s=d.querySelector(".collab-account-summary"),n=d.querySelector(".collab-account-tabs"),copy=s.querySelector("div"),r=s.getBoundingClientRect(),c=copy.getBoundingClientRect(),t=n.getBoundingClientRect();return {summary:r.height,content:c.height,inside:c.top>=r.top-1&&c.bottom<=r.bottom+1,separate:r.bottom<=t.top+1,tabHeight:t.height,overflow:s.scrollWidth>s.clientWidth+1}})()');
   assert.ok(identity.inside&&identity.separate&&!identity.overflow&&identity.summary>=identity.content&&identity.tabHeight>=42,'identity/tab geometry '+width+'x'+height+' '+lang+' '+JSON.stringify(identity));
   const info=await ev('(()=>{const d=document.querySelector("#collaboration-action-dialog"),body=d.querySelector(".collab-body"),g=d.querySelector(".collab-account-mfa-grid"),a=g.children[0].getBoundingClientRect(),b=g.children[1].getBoundingClientRect(),qr=g.querySelector("img"),copy=g.querySelector(".collab-secret-copy-action"),r=d.getBoundingClientRect();return {side:Math.abs(a.top-b.top)<2,stack:b.top>=a.bottom,qr:!!qr&&qr.complete&&qr.naturalWidth>0,copy:!!copy.querySelector("svg")&&!copy.textContent.trim(),steps:[...g.querySelectorAll(".collab-account-mfa-number")].map(x=>x.textContent),verify:!!g.querySelector(".collab-submit"),cancel:g.querySelectorAll(".collab-mfa-actions button").length===2,scroll:body.scrollHeight>body.clientHeight+2,overflow:g.scrollWidth>g.clientWidth+1,fit:r.width<=innerWidth&&r.height<=innerHeight};})()');
   assert.equal(info.side,width>760);if(width<=760)assert.equal(info.stack,true);assert.equal(info.qr,true);assert.equal(info.copy,true);assert.deepEqual(info.steps,['1','2']);assert.equal(info.verify,true);assert.equal(info.cancel,true);assert.equal(info.overflow,false);assert.equal(info.fit,true);if(width>760)assert.equal(info.scroll,false,'desktop enrollment scroll '+width+'x'+height+' '+lang);
  }
 }
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 const pendingFactorCount=()=>Number(pg("select count(*) from auth.mfa_factors where user_id='"+owner.id+"' and status::text='unverified'"));
 assert.equal(pendingFactorCount(),1);
 await click('[data-account-tab=editProfileName]');
 await wait('!!document.querySelector("#collaboration-action-dialog input[name=profile]:not(:disabled)")&&!document.querySelector("#collaboration-action-dialog .collab-qr")','automatic enrollment cancellation');
 assert.equal(pendingFactorCount(),0);
 assert.equal(countName('collab_cancel_unverified_totp'),1);
 assert.equal(responses.filter(r=>r.method==='DELETE'&&r.path.startsWith('/auth/v1/factors/')).length,0);
 await click('[data-account-tab=accountSecurity]');
 await textClick('#collaboration-action-dialog .collab-account-security-card button',['Enable two-factor authentication (2FA)']);
 await wait('!!document.querySelector("#collaboration-action-dialog .collab-account-mfa-grid input[name=totp]:not(:disabled)")','second enrollment');
 await textClick('#collaboration-action-dialog .collab-mfa-actions button',['Cancel']);
 await wait('!!document.querySelector("#collaboration-action-dialog .collab-account-sessions")&&!document.querySelector("#collaboration-action-dialog .collab-qr")','enrollment cancelled');
 assert.equal(pendingFactorCount(),0);
 assert.equal(countName('collab_cancel_unverified_totp'),2);
 assert.equal(responses.filter(r=>r.method==='DELETE'&&r.path.startsWith('/auth/v1/factors/')).length,0);
 assert.equal(Number(pg("select count(*) from zscore_private.totp_enrollment_cancellations where actor_id='"+owner.id+"'")),2);
 await click('[data-account-tab=accountSecurity]');
 await textClick('#collaboration-action-dialog .collab-account-security-card button',['Enable two-factor authentication (2FA)']);
 await wait('!!document.querySelector("#collaboration-action-dialog .collab-account-mfa-grid input[name=totp]:not(:disabled)")','third enrollment');
 const target=uuid(pg("select id from auth.mfa_factors where user_id='"+owner.id+"' and status::text='unverified'"));
 await assert.rejects(rpc(member.token,'collab_cancel_unverified_totp',{target_factor:target}));
 await assert.rejects(rpc(null,'collab_cancel_unverified_totp',{target_factor:target}));
 assert.equal(pendingFactorCount(),1);
 await click('#collaboration-action-dialog .collab-close');
 await wait('!document.querySelector("#collaboration-action-dialog").open','close cancels enrollment');
 assert.equal(pendingFactorCount(),0);
 assert.equal(countName('collab_cancel_unverified_totp'),3);
 assert.equal(responses.filter(r=>r.method==='DELETE'&&r.path.startsWith('/auth/v1/factors/')).length,0);
 assert.equal(Number(pg("select count(*) from zscore_private.totp_enrollment_cancellations where actor_id='"+owner.id+"'")),3);
 const mailbox=await fetch('http://127.0.0.1:54324/api/v1/messages',{signal:AbortSignal.timeout(5000)}).then(r=>{assert.equal(r.status,200);return r.json()});
 assert.ok(Array.isArray(mailbox.messages),'local Mailpit API');
 assert.equal(mailbox.messages.filter(m=>m.Subject==='R0112 synthetic MFA removal').length,0,'never-challenged cancellation must not send alert');
 console.log('PASS cancelled three real never-challenged enrollments; foreign/anonymous RPC denied; no native DELETE and zero local removal alerts');
 stage='positive and negative MFA notification controls';
 const control=await makeUser('synthetic-mfa-alert');
 const factor=await post('/auth/v1/factors',{factor_type:'totp',friendly_name:'Synthetic verified control'},control.token);
 const factorId=uuid(factor.id),challenge=await post('/auth/v1/factors/'+factorId+'/challenge',{},control.token);
 function syntheticTotp(secret){
  let acc=0,bits=0,bytes=[];for(const c of secret.toUpperCase().replace(/=+$/,'')){const n='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);assert.ok(n>=0);acc=(acc<<5)|n;bits+=5;if(bits>=8){bits-=8;bytes.push((acc>>>bits)&255);}}
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const digest=createHmac('sha1',Buffer.from(bytes)).update(counter).digest(),offset=digest[digest.length-1]&15;
  return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
 }
 assert.equal(await rpc(control.token,'collab_cancel_unverified_totp',{target_factor:factorId}),'challenged');
 assert.equal(pg("select status::text from auth.mfa_factors where id='"+factorId+"'"),'unverified');
 const verified=await post('/auth/v1/factors/'+factorId+'/verify',{challenge_id:uuid(challenge.id),code:syntheticTotp(factor.totp.secret)},control.token);
 assert.ok(verified.access_token);
 assert.equal(pg("select status::text from auth.mfa_factors where id='"+factorId+"'"),'verified');
 await assert.rejects(rpc(verified.access_token,'collab_cancel_unverified_totp',{target_factor:factorId}));
 assert.equal(pg("select status::text from auth.mfa_factors where id='"+factorId+"'"),'verified');
 const removed=await fetch(api.origin+'/auth/v1/factors/'+factorId,{method:'DELETE',headers:{apikey:key,Authorization:'Bearer '+verified.access_token},signal:AbortSignal.timeout(15000)});
 assert.equal(removed.status,200,'native verified removal');
 assert.equal(pg("select count(*) from auth.mfa_factors where id='"+factorId+"'"),'0');
 let subjects=[];
 for(let i=0;i<40;i++){const m=await fetch('http://127.0.0.1:54324/api/v1/messages',{signal:AbortSignal.timeout(5000)}).then(r=>r.json());subjects=m.messages.map(x=>x.Subject);if(subjects.includes('R0112 synthetic MFA removal')&&subjects.includes('R0112 synthetic MFA activation'))break;await pause(250);}
 assert.equal(subjects.filter(s=>s==='R0112 synthetic MFA activation').length,1,'real activation must send alert');
 assert.equal(subjects.filter(s=>s==='R0112 synthetic MFA removal').length,1,'real removal must send alert');
 console.log('PASS positive mail control: actual TOTP activation and verified native removal each send exactly one alert; direct cancellation RPC rejects verified factor and preserves challenged factor');
 console.log('PASS actual local TOTP enrollment: numbered two-column desktop without scroll, stacked mobile, FR/EN/AR, icon copy, verify/cancel retained, cancelled enrollment; no secret logged');
 stage='invitation creation and email confirmation';
 await chooseDirectory('invitations');await click('.collab-invite-open');
 const inviteAddress='synthetic-confirm-'+randomUUID()+'@example.invalid';
 const createBefore=countName('collab_create_invitation');
 const submitInvite=async()=>{await input('input[name=inviteRecipient]',inviteAddress);await invoke(()=>{document.querySelector('input[name=inviteRecipient]').form.requestSubmit();return true;},null);};
 await submitInvite();await cancelConfirm();await wait('!!document.querySelector("input[name=inviteRecipient]:not(:disabled)")','cancelled invitation retains form');assert.equal(countName('collab_create_invitation'),createBefore);
 await submitInvite();await acceptConfirm();await wait('!!document.querySelector(".collab-invite-delivery-head button:not(:disabled)")','invitation created');
 assert.equal(countName('collab_create_invitation'),createBefore+1);
 const mails=responses.filter(x=>x.path.includes('/functions/v1/collaboration-invitation-email')).length;
 await click('.collab-invite-delivery-head button');await cancelConfirm();
 await wait('!!document.querySelector(".collab-secret-finish:not(:disabled)")','invitation email cancellation');assert.equal(responses.filter(x=>x.path.includes('/functions/v1/collaboration-invitation-email')).length,mails);
 await click('.collab-secret-finish');if(await ev('!!document.querySelector(".zscore-confirm-dialog[open]")'))await acceptConfirm();
 await wait('!!document.querySelector(".collab-invite-open")','invitation delivery closed');
 const revokeBefore=countName('collab_revoke_invitation');
 await invoke(email=>{const row=[...document.querySelectorAll(".collab-invitation-row")].find(r=>r.textContent.includes(email));if(!row)throw Error("invitation row missing");row.querySelector("button").click();return true;},inviteAddress);await cancelConfirm();
 assert.equal(countName('collab_revoke_invitation'),revokeBefore);
 await invoke(email=>{const row=[...document.querySelectorAll(".collab-invitation-row")].find(r=>r.textContent.includes(email));row.querySelector("button").click();return true;},inviteAddress);await acceptConfirm();await wait('!Array.from(document.querySelectorAll(".collab-invitation-row")).some(r=>r.textContent.includes('+JSON.stringify(inviteAddress)+'))','revocation completed');
 assert.equal(countName('collab_revoke_invitation'),revokeBefore+1);
 console.log('PASS real invitation confirmation cancel/no write, create once, email cancellation/no send, revoke confirmation');
 stage='integrated member draft';
 await pane('members');
 await wait('Array.from(document.querySelectorAll(".collab-member-table-row")).some(r=>r.textContent.includes('+JSON.stringify(member.email)+'))','synthetic member');
 await invoke(email=>{const row=[...document.querySelectorAll('.collab-member-table-row')].find(r=>r.textContent.includes(email));row.querySelector('.collab-member-menu').click();return true;},member.email);
 await wait('!!document.querySelector("#collaboration-action-dialog[open] textarea[name=reason]")','member administrative editor');
 await textClick('#collaboration-action-dialog .collab-member-edit-tabs button',['Assignments','Service assignments']);
 await wait('!!document.querySelector("#collaboration-action-dialog .collab-batch-check input:not(:disabled)")','ordinary member assignment');
 const visible=()=>ev('Array.from(document.querySelectorAll("#collaboration-action-dialog .collab-clinical-check:not([hidden]) input")).map(x=>x.checked)');
 await click('#collaboration-action-dialog .collab-batch-row .collab-batch-check input');
 assert.deepEqual(await visible(),[true,true],'reader visible defaults');
 await input('#collaboration-action-dialog .collab-batch-row select','contributor');assert.deepEqual(await visible(),[true,true],'contributor visible defaults');
 await input('#collaboration-action-dialog .collab-batch-row select','manager');assert.deepEqual(await visible(),[true,true,true,true],'manager visible defaults');
 await click('#collaboration-action-dialog .collab-batch-row .collab-batch-check input');
 assert.deepEqual(await visible(),[],'inactive assignment cannot advertise permissions');
 await textClick('#collaboration-action-dialog .collab-member-edit-tabs button',['Edit membership','Membership','Modification','Edit']);
 console.log('PASS visible permission ceilings for three ordinary service roles, without mutation');
 await input('#collaboration-action-dialog textarea[name=reason]','Synthetic atomic organization reason');
 await input('#collaboration-action-dialog select[name=memberRole]','admin');
 await textClick('#collaboration-action-dialog .collab-member-edit-tabs button',['Assignments','Service assignments']);
 await wait('!!document.querySelector("#collaboration-action-dialog .collab-batch-row")&&!document.querySelector("#collaboration-action-dialog .collab-batch-row select:disabled")||!!document.querySelector("#collaboration-action-dialog .collab-batch-row .collab-batch-check input:not(:disabled)")','assignment page');
 await input('#collaboration-action-dialog textarea[name=assignmentReason]','Synthetic atomic service reason');
 await click('#collaboration-action-dialog .collab-batch-row .collab-batch-check input');
 const selectedPermissions=()=>ev('Array.from(document.querySelectorAll("#collaboration-action-dialog .collab-clinical-check input")).map(x=>x.checked)');
 assert.deepEqual(await selectedPermissions(),[true,true,false,false,false,false]);
 await input('#collaboration-action-dialog .collab-batch-row select','contributor');assert.deepEqual(await selectedPermissions(),[true,false,true,false,false,false]);
 await click('#collaboration-action-dialog .collab-clinical-check:nth-child(3) input');assert.deepEqual(await selectedPermissions(),[true,false,false,false,false,false]);
 await input('#collaboration-action-dialog .collab-batch-row select','manager');assert.deepEqual(await selectedPermissions(),[true,true,true,true,false,false]);
 assert.ok(await ev('!!document.querySelector(".collab-service-role-label .collab-info button")'));
 await click('#collaboration-action-dialog .collab-clinical-check:nth-child(3) input');
 await click('#collaboration-action-dialog .collab-clinical-check:nth-child(4) input');assert.deepEqual(await selectedPermissions(),[true,true,false,false,false,false]);
 await textClick('#collaboration-action-dialog .collab-member-edit-tabs button',['Edit membership','Membership','Modification','Edit']);
 assert.equal(await ev('document.querySelector("#collaboration-action-dialog textarea[name=reason]").value'),'Synthetic atomic organization reason');
 await textClick('#collaboration-action-dialog .collab-member-edit-tabs button',['Assignments','Service assignments']);
 await wait('!!document.querySelector("#collaboration-action-dialog textarea[name=assignmentReason]")','assignment return');
 assert.equal(await ev('document.querySelector("#collaboration-action-dialog textarea[name=assignmentReason]").value'),'Synthetic atomic service reason');
 assert.equal(await ev('document.querySelectorAll("#collaboration-action-dialog .collab-clinical-check input:checked").length'),2);
 assert.match(await ev('document.querySelector("#collaboration-action-dialog [data-member-pending]").textContent'),/3/);
 stage='responsive locales';
 for(const width of [360,390,1440]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
  for(const lang of ['fr','ar','en']){
   await invoke(lang=>window.panel.open(lang,document.querySelector('#open'),document.querySelector('#collaboration-page')),lang);
   const info=await ev('(()=>{const d=document.querySelector("#collaboration-action-dialog");return {lang:d.lang,dir:d.dir,width:d.getBoundingClientRect().width,inner:innerWidth,reason:d.querySelector("textarea[name=assignmentReason]").value,checked:d.querySelectorAll(".collab-clinical-check input:checked").length};})()');
   assert.equal(info.lang,lang);assert.equal(info.dir,lang==='ar'?'rtl':'ltr');assert.ok(info.width<=info.inner+1);assert.equal(info.reason,'Synthetic atomic service reason');assert.equal(info.checked,2);
   const layout=await ev('(()=>{const d=document.querySelector("#collaboration-action-dialog"),g=d.querySelector(".collab-clinical-checks"),labels=[...g.querySelectorAll("label")],rects=labels.map(x=>x.getBoundingClientRect()),a=d.querySelector(".collab-clinical-heading-actions"),summary=d.querySelector(".collab-clinical-disclosure"),info=a.querySelector(".collab-info"),reset=d.querySelector(".collab-clinical-footer-actions .collab-clinical-reset"),preset=d.querySelector(".collab-clinical-footer-actions .collab-clinical-preset"),r=reset.getBoundingClientRect(),p=preset.getBoundingClientRect(),h=summary.getBoundingClientRect(),i=info.getBoundingClientRect();return {count:labels.length,rows:new Set(rects.map(r=>Math.round(r.top))).size,overflow:g.scrollWidth>g.clientWidth+1,inlineHints:d.querySelectorAll(".collab-inline-clinical-content .hint:not([hidden])").length,fields:d.querySelectorAll(".collab-batch-field select").length,info:!!info,reset:!reset.hidden,sameHeader:Math.abs((i.top+i.bottom-h.top-h.bottom)/2)<6,adjacent:Math.min(Math.abs(i.left-h.right),Math.abs(h.left-i.right))<12,sideBySide:Math.abs(r.top-p.top)<3,checkbox:labels[0].querySelector("input").getBoundingClientRect().width};})()');
   assert.equal(layout.count,6);assert.equal(layout.inlineHints,0);assert.equal(layout.fields,2);assert.equal(layout.info,true);assert.equal(layout.reset,true);assert.equal(layout.sameHeader,true);assert.equal(layout.adjacent,true);if(width===1440)assert.equal(layout.sideBySide,true);assert.equal(layout.overflow,false);assert.ok(layout.checkbox>=16&&layout.checkbox<=20);
   assert.ok(layout.rows<=4,'compact clinical permissions: '+lang);
   const before=await ev('(()=>{const d=document.querySelector("#collaboration-action-dialog"),r=d.getBoundingClientRect(),f=d.querySelector(".collab-member-edit-actions").getBoundingClientRect();return {bounds:[r.x,r.y,r.width,r.height],footer:f.bottom<=r.bottom,identity:!!d.querySelector(".collab-top .collab-member-edit-identity"),noAvatar:!d.querySelector(".collab-top .collab-member-avatar"),noClose:!d.querySelector(".collab-top .collab-close")};})()');
   assert.ok(before.footer&&before.identity&&before.noAvatar&&before.noClose);
   await click('#collaboration-action-dialog .collab-member-tab-group:first-child>.btn');
   assert.deepEqual(await ev('(()=>{const r=document.querySelector("#collaboration-action-dialog").getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()'),before.bounds,'stable member editor '+width+' '+lang);
   await click('#collaboration-action-dialog .collab-member-tab-group:last-child>.btn');
   assert.deepEqual(await ev('(()=>{const r=document.querySelector("#collaboration-action-dialog").getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()'),before.bounds);
   await invoke(()=>{document.documentElement.dataset.theme='dark';return true;},null);
   assert.deepEqual(await ev('(()=>{const r=document.querySelector("#collaboration-action-dialog").getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()'),before.bounds);
   await invoke(()=>{document.documentElement.dataset.theme='light';return true;},null);
  }
 }
 console.log('PASS membership and permission drafts retained across tabs and nine locale/viewport combinations; compact clinical rows and controls verified');
 stage='atomic save and history';
 const writes=countName('collab_apply_member_edit_v2');
 await click('#collaboration-action-dialog [data-member-save]');await cancelConfirm();assert.equal(countName('collab_apply_member_edit_v2'),writes);assert.ok(await ev('document.querySelector("#collaboration-action-dialog").open'));
 await click('#collaboration-action-dialog [data-member-save]');await acceptConfirm();
 await wait('!document.querySelector("#collaboration-action-dialog").open&&!!document.querySelector(".collab-member-table-row")','save complete');
 await until(()=>countName('collab_apply_member_edit_v2')>=writes+1);
 assert.equal(countName('collab_apply_member_edit_v2'),writes+1,'exactly one POST (CORS preflight excluded)');
 const data=await rpc(owner.token,'collab_member_edit_assignment_page_v2',{target_org:org,target_user:member.id,requested_page:1});
 assert.equal(data.rows[0].role,'manager');assert.equal(data.rows[0].status,'active');assert.equal(data.rows[0].clinical_org_revision,2);assert.equal(data.rows[0].clinical_permissions.read_all,true);assert.equal(data.rows[0].clinical_permissions.read_own,true);assert.equal(data.rows[0].clinical_permissions.contribute,false);assert.equal(data.rows[0].clinical_permissions.review,false);
 await pane('history');
 await wait('document.querySelectorAll(".collab-history-section").length===1&&document.querySelectorAll("[data-history-kind]").length===3&&!document.querySelector(".collab-history-section .collab-local-loading")','three history categories');
 const historyReads=countName('collab_organization_history_page');
 await chooseHistory('members');assert.ok((await ev('document.querySelector(".collab-history-section").textContent')).includes('Synthetic atomic organization reason'));
 await chooseHistory('assignments');assert.ok((await ev('document.querySelector(".collab-history-section").textContent')).includes('Synthetic atomic service reason'));
 await chooseHistory('invitations');assert.equal(countName('collab_organization_history_page'),historyReads,'cached history tabs');
 stage='history dropdown responsive, dismissal and cached selection';
 for(const width of [360,1440])for(const language of ['fr','en','ar']){
    await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
    await invoke(lang=>{window.panel.open(lang,document.querySelector('#open'),document.querySelector('#collaboration-page'));return true;},language);
    await wait('!!document.querySelector("[data-org-pane=history]")','history trigger');
    await invoke(()=>{document.querySelector('[data-org-pane=history]').scrollIntoView({block:'nearest',inline:'nearest'});return true;},null);
    await pause(100);
    await click('[data-org-pane=history]');await wait('document.querySelector("[data-org-pane=history]").getAttribute("aria-expanded")==="true"','responsive menu');
    const geometry=await ev('(()=>{const m=document.querySelector(".collab-history-menu"),r=m.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:innerWidth,height:innerHeight,options:m.querySelectorAll("[data-history-kind]").length,selected:m.querySelectorAll("[aria-checked=true]").length,extra:document.querySelectorAll(".collab-history-tabs").length,section:document.querySelectorAll(".collab-history-section").length,counts:[...m.querySelectorAll(".collab-count-pill")].every(c=>!c.hidden&&c.textContent.length>0)};})()');
    assert.ok(geometry.left>=0&&geometry.right<=geometry.width+1&&geometry.top>=0&&geometry.bottom<=geometry.height+1,JSON.stringify(geometry));assert.equal(geometry.options,3);assert.equal(geometry.selected,1);assert.equal(geometry.extra,0);assert.equal(geometry.section,1);assert.ok(geometry.counts);
    await invoke(()=>{document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));return true;},null);
    assert.equal(await ev('document.activeElement.dataset.historyKind'),'members');
    await invoke(()=>{document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));return true;},null);
    assert.equal(await ev('document.querySelector("[data-org-pane=history]").getAttribute("aria-expanded")'),'false');assert.equal(await ev('document.activeElement.dataset.orgPane'),'history');
 }
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await invoke(()=>{window.panel.open('en',document.querySelector('#open'),document.querySelector('#collaboration-page'));return true;},null);
 await click('[data-org-pane=history]');await invoke(()=>{document.querySelector('.collab-history-section').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));return true;},null);assert.equal(await ev('document.querySelector("[data-org-pane=history]").getAttribute("aria-expanded")'),'false');
 assert.equal(countName('collab_organization_history_page'),historyReads,'dropdown layout and dismissal must not refetch cached histories');
 console.log('PASS exactly one atomic HTTP mutation, database readback and refreshed history; single-row history dropdown, FR/EN/AR mobile/desktop, keyboard and outside dismissal, cached counts');

 stage='synthetic activity and service workspace';
 assert.equal(pg('update zscore_private.clinical_gate set synthetic_enabled=true where singleton returning synthetic_enabled'),'t');
 const lot=uuid(await rpc(owner.token,'collab_create_shared_lot',{...sc,lot_name:'Synthetic activity lot',request_key:randomUUID()}));
 const observation={schemaVersion:1,growthProfile:'who',ageMode:'months',measurementDate:'2026-11-01',ageYears:2,ageMonths:3,gender:'F',position:'H',oedema:'n',weight:12000,height:88,muac:130,careProtocol:'niger2025',maternalRisk:'n'};
 const entry=await rpc(owner.token,'collab_create_shared_contribution',{...sc,target_lot:lot,subject_key:randomUUID(),visit_key:randomUUID(),observation,request_key:randomUUID()});
 await rpc(owner.token,'collab_change_shared_contribution_in_lot',{...sc,target_lot:lot,target_contribution:entry.id,operation:'submit',expected_revision:1,new_observation:null,reason:null,request_key:randomUUID()});
 await pane('activity');
 const actBefore=countName('collab_organization_management_overview');
 await click('.collab-org-activity-form button[type=submit]');
 await until(()=>countName('collab_organization_management_overview')>actBefore);
 await wait('!!document.querySelector(".collab-org-pane .collab-metric-grid")&&!document.querySelector(".collab-org-activity-form button[type=submit]:disabled")','activity metrics');
 assert.equal(await ev('document.querySelectorAll(".collab-org-activity-dashboard>.collab-metric-grid").length'),3);assert.ok(await ev('!!document.querySelector(".collab-org-activity-table table")&&!document.querySelector(".collab-org-activity-dashboard .collab-list-row")'));await click('.collab-org-activity-switch button:nth-child(2)');assert.equal(await ev('document.querySelectorAll(".collab-org-activity-table thead th").length'),10);await click('.collab-org-activity-switch button:first-child');
 await pane('services');
 await click('.collab-service-card .collab-service-actions button.primary');
 await wait('!!document.querySelector(".collab-workspace-heading")&&document.body.textContent.includes("Synthetic activity lot")','actual workspace and lot');
 await click('[data-workspace-pane=activity]');
 await wait('!!document.querySelector("#collab-detail-target_lot")','service activity filter');
 const apply=async state=>{
  await invoke(({lot,member,state})=>{const f=document.querySelector('#collab-detail-target_lot').form;for(const [k,v] of Object.entries({target_lot:lot,target_member:member,current_status:state,event_action:'submit'})){const x=f.elements.namedItem(k);if(![...x.options].some(o=>o.value===v))throw Error('missing option '+k);x.value=v;}f.requestSubmit();return true;},{lot,member:owner.id,state});
  await wait('(()=>{const f=document.querySelector("#collab-detail-target_lot");return f&&f.form.nextElementSibling?.tagName==="DL"&&!f.form.querySelector("button[type=submit]").disabled;})()','filtered report');
  return ev('Array.from(document.querySelector("#collab-detail-target_lot").form.nextElementSibling.querySelectorAll("dd")).map(d=>d.textContent)');
 };
 assert.deepEqual(await apply('submitted'),['1','1','0','0','0']);
 assert.deepEqual(await apply('validated'),['0','0','0','0','0']);
 assert.equal(errors.length,0,JSON.stringify(errors.slice(0,5)));
 const ui=await ev('(()=>{const f=document.querySelector(".collab-activity-filters"),r=[...f.querySelectorAll(".collab-field")].map(x=>x.getBoundingClientRect());return {rows:new Set(r.map(x=>Math.round(x.top))).size,fields:r.length,nav:document.querySelectorAll(".collab-service-tabs button").length,professional:document.querySelector("#collaboration-dialog").classList.contains("collab-professional"),date:document.querySelector("[data-collab-date]").dataset.collabDate};})()');
 assert.equal(ui.rows,1);assert.equal(ui.fields,4);assert.ok(ui.nav>=3);assert.equal(ui.professional,true);assert.equal(ui.date,'iso');assert.equal(await ev('document.querySelectorAll("#collaboration-dialog .collab-org-tabs").length'),1);assert.ok(await ev('!!document.querySelector(".collab-list-panel")&&!!document.querySelector(".collab-org-detail>.collab-service-tabs")'));
 console.log('PASS real service workspace, organization activity, exact positive and zero activity filters and compact filter row');
 stage='professional notification, backup and lot modal layout';
 await click('[data-workspace-pane=notifications]');await wait('!!document.querySelector("[data-workspace-pane=notifications][aria-pressed=true]")&&!document.querySelector("[data-workspace-pane=notifications]:disabled")&&!!document.querySelector(".collab-professional-panel .collab-workspace-table-wrap")','notifications table');
 await click('[data-workspace-pane=backup]');await wait('!!document.querySelector("[data-workspace-pane=backup][aria-pressed=true]")&&!document.querySelector("[data-workspace-pane=backup]:disabled")&&!!document.querySelector(".collab-backup-export")&&!!document.querySelector(".collab-backup-restore")','backup sections');
 await textClick('.collab-professional-panel button',['My restore receipts','Restore receipts']);await wait('!!document.querySelector(".collab-backup-receipts .collab-history-table")&&!document.querySelector("[data-workspace-pane=backup]:disabled")','receipt table');
 await click('[data-workspace-pane=lots]');await wait('!!document.querySelector(".collab-lot-modal")&&!!document.querySelector("[data-workspace-pane=lots][aria-pressed=true]")&&!document.querySelector("[data-workspace-pane=lots]:disabled")','lot creation dialog');
 await click('.collab-workspace-section-title button.primary');await wait('document.querySelector(".collab-lot-modal").open','lot modal opened');
 await textClick('.collab-lot-modal button',['Cancel']);assert.equal(await ev('document.querySelector(".collab-lot-modal").open'),false);
 console.log('PASS actual notifications, backup/receipt sections and lot creation modal without production writes');
 stage='ordinary member reader, contributor and manager';
 const viewer=await makeUser('synthetic-viewer');
 pg("insert into public.collab_org_memberships(organization_id,user_id,role) values ('"+org+"','"+viewer.id+"','member')");
 const bounds={from_date:'2026-12-01',to_date:'2026-12-31',page_offset:0,page_size:25};
 for(const [i,role] of ['reader','contributor','manager'].entries()){
  await rpc(owner.token,'collab_change_service_member',{...sc,target_user:viewer.id,new_role:role,new_status:'active',expected_revision:i,reason:'Synthetic role '+role,request_key:randomUUID()});
  const permissions={...none,read_own:true,read_all:role!=='contributor',contribute:role==='manager',review:role==='manager'};
  await rpc(owner.token,'collab_set_clinical_authorization_checked',{...sc,target_user:viewer.id,permissions,expected_revision:i,expected_org_revision:1,expected_service_revision:i+1,reason:'Synthetic explicit permission',request_key:randomUUID()});
  if(role==='contributor'){const ctx=await rpc(viewer.token,'collab_service_workspace_context',sc);assert.equal(ctx.permissions.contribute,false);await assert.rejects(rpc(viewer.token,'collab_create_shared_lot',{...sc,lot_name:'Denied contribution',request_key:randomUUID()}),/42501/);}
  const report=await rpc(viewer.token,'collab_service_activity',{...sc,...bounds});
  assert.equal(report.scope,role==='manager'?'service':'self');if(role!=='manager')assert.ok(report.rows.every(x=>x.user_id===viewer.id));
  for(const [name,args] of [
   ['collab_member_management_page',{target_org:org,requested_page:1,search_text:'',filter_role:null,filter_status:null,filter_service:null}],
   ['collab_organization_history_page',{target_org:org,history_kind:'members',requested_page:1}],
   ['collab_invitation_numbered_page',{target_org:org,requested_page:1,history:false}],
   ['collab_list_ownership_offers',{target_org:org,page_size:25}],
   ['collab_set_service_archive',{...sc,archived:true,expected_archived:false}]
  ])await assert.rejects(rpc(viewer.token,name,args),/42501/);
 }
 console.log('PASS direct API denial for administrative bypass across reader, contributor and manager; service scope self/self/service');
 stage='new invited contributor persisted permissions and visible member editor';
 const invitee=await makeUser('synthetic-invited-contributor'),inviteToken=randomBytes(32).toString('hex');
 const invitation=uuid(await rpc(owner.token,'collab_create_invitation',{...sc,recipient:invitee.email,requested_org_role:'member',requested_service_role:'contributor',digest_hex:createHash('sha256').update(Buffer.from(inviteToken,'hex')).digest('hex'),request_key:randomUUID()}));
 assert.equal(await rpc(invitee.token,'collab_accept_invitation',{invitation_id:invitation,token_hex:inviteToken,profile_name:'Synthetic invited contributor'}),org);
 const joined=await rpc(invitee.token,'collab_service_workspace_context',sc);assert.deepEqual(joined.permissions,{...none,read_own:true,contribute:true});
 const stored=await rpc(owner.token,'collab_member_edit_assignment_page_v2',{target_org:org,target_user:invitee.id,requested_page:1});
 assert.deepEqual(stored.rows[0].clinical_permissions,{...none,read_own:true,contribute:true});assert.equal(stored.rows[0].clinical_revision,1);
 await click('.collab-service-tabs .collab-workspace-return');await wait('!!document.querySelector("[data-org-pane=services][aria-pressed=true]")','return to organization shell');
 await pane('members');await click('.collab-members-area .collab-section-heading .collab-labeled-icon');
 await wait('Array.from(document.querySelectorAll(".collab-member-table-row")).some(r=>r.textContent.includes('+JSON.stringify(invitee.email)+'))','invited member directory readback');
 await invoke(email=>{const row=[...document.querySelectorAll('.collab-member-table-row')].find(r=>r.textContent.includes(email));row.querySelector('.collab-member-menu').click();return true;},invitee.email);
 await wait('!!document.querySelector("#collaboration-action-dialog[open] .collab-member-edit-tabs")','invited member editor');
 await textClick('#collaboration-action-dialog .collab-member-edit-tabs button',['Assignments','Service assignments']);
 await wait('!!document.querySelector("#collaboration-action-dialog .collab-clinical-disclosure")&&!document.querySelector("#collaboration-action-dialog .collab-batch-row select:disabled")','invited assignment');
 await click('#collaboration-action-dialog .collab-clinical-disclosure');assert.deepEqual(await visible(),[true,true]);assert.match(await ev('document.querySelector("#collaboration-action-dialog [data-member-pending]").textContent'),/: 0$/);
 const cancelWrites=countName('collab_apply_member_edit_v2');await input('#collaboration-action-dialog .collab-batch-row select','manager');assert.ok(await ev('!document.querySelector("#collaboration-action-dialog [data-member-save]").disabled'));await textClick('#collaboration-action-dialog .collab-member-edit-actions button',['Cancel']);
 await wait('!document.querySelector("#collaboration-action-dialog").open','discard local member draft');assert.ok(await ev('!document.querySelector(".zscore-confirm-dialog[open]")'));assert.equal(countName('collab_apply_member_edit_v2'),cancelWrites);
 console.log('PASS R0.118 stable member dialog, adjacent clinical help, direct draft cancellation without writes');
 console.log('PASS actual invitation acceptance, effective contributor grant, stored revision and exactly two checked visible permissions without additional mutation');
 await click('.collab-dashboard-logout');await acceptConfirm();
 await wait('!!document.querySelector("input[name=password]")','viewer login form');
 const readStart=responses.length;
 await invoke(({email,password})=>{localStorage.setItem('zscore-ui-v2',JSON.stringify({dateFormat:'dmy'}));const f=document.querySelector('input[name=password]').form;f.elements.email.value=email;f.elements.password.value=password;f.requestSubmit();return true;},{email:viewer.email,password:viewer.password});
 await wait('!!document.querySelector(".collab-org-card")','viewer organization list');
 assert.equal(await ev('document.querySelector(".collab-account-trigger-label").textContent'),viewer.email);
 assert.equal(await ev('document.querySelectorAll(".collab-account-open .collab-account-trigger-avatar").length'),0);
 assert.ok(await ev('!!document.querySelector(".collab-account-trigger-chevron")'));
 await click('.collab-org-card');
 await wait('!!document.querySelector(".collab-service-card")','viewer service list');
 assert.deepEqual(await ev('Array.from(document.querySelectorAll("[data-org-pane]")).map(x=>x.dataset.orgPane)'),['services','activity']);
 assert.equal(await ev('document.querySelectorAll(".collab-org-rename,.collab-org-actions .primary,.collab-service-heading .primary,.collab-service-actions .collab-icon-button").length'),0);
 assert.ok(await ev('!!document.querySelector(".collab-my-invitations")'));
 await pane('activity');
 await wait('!!document.querySelector(".collab-org-pane .collab-metric-grid")','viewer authorized activity');
 assert.equal(await ev('document.querySelector("[data-collab-date]").dataset.collabDate'),'dmy');
 assert.match(await ev('document.querySelector("[data-collab-date]").value'),/^\d{2}\/\d{2}\/\d{4}$/);
 await pause(350);
 const banned=['collab_member_management_page','collab_invitation_numbered_page','collab_list_ownership_offers','collab_organization_history_page','collab_organization_management_overview'];
 assert.equal(responses.slice(readStart).filter(r=>r.method==='POST'&&banned.some(k=>r.path.endsWith('/'+k))).length,0,'member triggered administrative reads');
 await pane('services');await click('.collab-service-card .collab-service-actions button.primary');
 await wait('!!document.querySelector("[data-workspace-pane=activity]")','manager workspace');
 assert.equal(await ev('document.querySelectorAll("[data-workspace-pane=backup]").length'),0);assert.equal(await ev('document.querySelectorAll("#collaboration-dialog .collab-org-tabs").length'),1);assert.ok(await ev('!!document.querySelector(".collab-my-invitations")'));
 stage='account overlay retains professional workspace and pending email flow';
 await click('.collab-account-open');await wait('!!document.querySelector("#collaboration-action-dialog input[name=profile]:not(:disabled)")','member account profile');
 await click('#collaboration-action-dialog .collab-close');await wait('!document.querySelector("#collaboration-action-dialog").open&&!!document.querySelector("[data-workspace-pane=activity]")','account close retains service workspace');
 await click('.collab-account-open');await wait('!!document.querySelector("#collaboration-action-dialog input[name=profile]:not(:disabled)")','member profile reopen');
 await click('[data-account-tab=emailChange]');await wait('!!document.querySelector("#collaboration-action-dialog input[name=newEmail]:not(:disabled)")','initial email step');
 const pendingEmail='synthetic-change-'+randomUUID()+'@example.invalid';
 await input('#collaboration-action-dialog input[name=newEmail]',pendingEmail);await click('#collaboration-action-dialog .collab-submit');
 await wait('document.querySelectorAll("#collaboration-action-dialog .collab-email-confirm-row input:not(:disabled)").length===2','two independent pending email codes');
 assert.equal(await ev('document.querySelectorAll("#collaboration-action-dialog .collab-account-step-track .is-done").length'),2);
 assert.ok(await ev('!!document.querySelector("#collaboration-action-dialog .collab-account-email-progress-header .collab-email-resend button")'));
 assert.equal(await ev('document.querySelectorAll("#collaboration-action-dialog .collab-alternate").length'),0);
 await click('[data-account-tab=editProfileName]');await wait('!!document.querySelector("#collaboration-action-dialog input[name=profile]:not(:disabled)")','profile tab after pending email');await click('[data-account-tab=emailChange]');
 await wait('document.querySelectorAll("#collaboration-action-dialog .collab-email-confirm-row input:not(:disabled)").length===2','pending email preserved on tab switch');
 const pendingOwner=pg("select id from auth.users where email_change='"+pendingEmail+"'");
 uuid(pendingOwner);
 assert.equal(pg("select count(*) from auth.one_time_tokens where user_id='"+pendingOwner+"' and token_type::text in ('email_change_token_current','email_change_token_new')"),'2');
 await assert.rejects(rpc(null,'collab_cancel_my_email_change',{expected_current:member.email,expected_pending:pendingEmail}),/Local HTTP/);
 await assert.rejects(rpc(owner.token,'collab_cancel_my_email_change',{expected_current:member.email,expected_pending:pendingEmail}),/40001/);
 await click('#collaboration-action-dialog .collab-email-cancel');
 await wait('!!document.querySelector("#collaboration-action-dialog input[name=newEmail]:not(:disabled)")','server-confirmed email cancellation');
 assert.equal(pg("select coalesce(email_change,'') from auth.users where id='"+pendingOwner+"'"),'');
 assert.equal(pg("select count(*) from auth.one_time_tokens where user_id='"+pendingOwner+"' and token_type::text in ('email_change_token_current','email_change_token_new')"),'0');
 assert.equal(pg("select email_change_confirm_status from auth.users where id='"+pendingOwner+"'"),'0');
 await click('#collaboration-action-dialog .collab-close');
 console.log('PASS service workspace retained, real local email request cancellation, exact account and anonymous denial, provider token invalidation, step-one form restored; no external mail');
 assert.equal(errors.length,0,JSON.stringify(errors.slice(-5)));
 console.log('PASS ordinary member actual browser: Services and Activity only, no administrative preload, date preference and scoped workspace');
 console.log('RESULT R0.106 browser qualification PASS');
}catch(e){console.error('R0.108 browser stage '+stage+': '+(e.stack||e.message));console.error('Local response paths/status: '+JSON.stringify(responses.slice(-35)));console.error('Browser errors: '+JSON.stringify(errors.slice(-8)));process.exitCode=1;}
finally{try{pg('update zscore_private.clinical_gate set synthetic_enabled=false where singleton');assert.equal(pg('select synthetic_enabled from zscore_private.clinical_gate'),'f');}catch{console.error('Local synthetic gate close failed');process.exitCode=1;}ws?.close();browser?.kill();if(server)await new Promise(r=>server.close(r));if(profile)try{rmSync(profile,{recursive:true,force:true});}catch{}}
