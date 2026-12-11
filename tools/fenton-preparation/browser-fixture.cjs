'use strict';
// Serve real WorkspaceApp formHTML output and real stylesheet in an isolated synthetic
// harness. Not full application startup, history, release runtime or a production route.
const fs=require('node:fs'),path=require('node:path'),{createServer}=require('node:http');
const {ClinicalEngine}=require('../../src/js/services/clinical-engine.js');global.ClinicalEngine=ClinicalEngine;
const {WorkspaceApp}=require('../../src/js/workspace-app.js');
const root=path.resolve(__dirname,'../..');
const translations=JSON.parse(fs.readFileSync(path.join(root,'src/data/interface-translations.json'),'utf8'));
const bundleNames=['contract.cjs','visit-selection.cjs','workspace-dom.cjs','workspace-progress.cjs','individual.cjs','workspace-bridge.cjs','batch.cjs','batch-client.cjs','results.cjs','request-control.cjs','workspace-controller.cjs','personal-vault.cjs','recovery-journal.cjs','journal-dispatch.cjs','result-view.cjs','result-pagination.cjs','visit-lock.cjs','visit-lock-dispatch.cjs','archive-contract.cjs','receipt-web.cjs','key-registry.cjs','binding-web.cjs','local-binding-key.cjs','packet-backup.cjs'];
function bundle(){
 const entries=bundleNames.map(n=>JSON.stringify(n)+':function(require,module,exports){\n'+fs.readFileSync(path.join(__dirname,n),'utf8')+'\n}');
 return '(()=>{const mods={'+entries.join(',')+'},cache={};function require(n){if(n==="../../src/js/services/encrypted-backup.js")return {EncryptedBackup:window.EncryptedBackup};n=n.startsWith("./")?n.slice(2):n;if(!Object.hasOwn(mods,n))throw Error("module");if(!cache[n]){const m=cache[n]={exports:{}};mods[n](require,m,m.exports);}return cache[n].exports;}window.FentonFixture={dom:require("workspace-dom.cjs"),progress:require("workspace-progress.cjs"),controller:require("workspace-controller.cjs"),vault:require("personal-vault.cjs"),journal:require("recovery-journal.cjs"),dispatch:require("journal-dispatch.cjs"),pagination:require("result-pagination.cjs"),results:require("results.cjs"),visitLock:require("visit-lock.cjs"),visitDispatch:require("visit-lock-dispatch.cjs"),receiptWeb:require("receipt-web.cjs"),registry:require("key-registry.cjs"),binding:require("binding-web.cjs"),bindingKey:require("local-binding-key.cjs"),packetBackup:require("packet-backup.cjs")};})();';
}
function page(lang,prefix){
 const app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{language:lang,growthProfile:'who',dateFormat:'iso',timeZone:'system',theme:'light'},translations});
 const form=app.formHTML(prefix,app.emptyDraft(),prefix==='batch');
 return '<!doctype html><html lang="'+lang+'" dir="'+(lang==='ar'?'rtl':'ltr')+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><main id="main"><div class="workspace-grid clinical-workspace"><section class="card"><div class="card-top"><button id="fixture-calculate" class="btn primary" type="submit" form="'+prefix+'-form">'+app.t('calculate')+'</button></div>'+form+'</section><section class="card" id="fixture-results"></section></div></main><dialog id="fixture-consent"><h2></h2><p></p><form method="dialog"><button class="btn" value="no"></button><button class="btn primary" value="yes"></button></form></dialog><script src="/theme.js"></script><script src="/trust.js"></script><script src="/encrypted-backup.js"></script><script src="/bundle.js"></script><script src="/harness.js"></script></body></html>';
}
function serve(){
 const trust=JSON.stringify(require('./trust-fixture.cjs').make());
 const js=bundle(),css=fs.readFileSync(path.join(root,'src/css/workspace.css'),'utf8'),harness=fs.readFileSync(path.join(__dirname,'browser-harness.js'),'utf8');
 return createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');let body,type;
  if(u.pathname==='/bundle.js'){body=js;type='text/javascript';}
  else if(u.pathname==='/trust.js'){body='window.fixtureTrust='+trust+';';type='text/javascript';}
  else if(u.pathname==='/theme.js'){body='window.fixtureTheme=(theme)=>{const app={prefs:{language:document.documentElement.lang,theme},t:()=>"Z-Score Niger fixture"};('+WorkspaceApp.prototype.applyPreferences.toString().replace(/^applyPreferences\(/,'function(')+').call(app);};';type='text/javascript';}
  else if(u.pathname==='/encrypted-backup.js'){body=fs.readFileSync(path.join(root,'src/js/services/encrypted-backup.js'),'utf8');type='text/javascript';}
  else if(u.pathname==='/harness.js'){body=harness;type='text/javascript';}
  else if(u.pathname==='/style.css'){body=css;type='text/css';}
  else if(u.pathname==='/'&&['fr','en','ar'].includes(u.searchParams.get('lang'))&&['single','batch'].includes(u.searchParams.get('panel'))){body=page(u.searchParams.get('lang'),u.searchParams.get('panel'));type='text/html';}
  else{res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; form-action 'self'; object-src 'none'; base-uri 'none'"});res.end(body);
 });
}
module.exports={serve,page};
