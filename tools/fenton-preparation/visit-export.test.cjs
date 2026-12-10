'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{generateKeyPairSync}=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {selected,exportCSV,exportPDF}=require('./visit-export.cjs'),{prepareLot}=require('./workspace-bridge.cjs'),{historyCandidate}=require('./results.cjs'),{bind}=require('./visit-binding.cjs'),R=require('./receipt.cjs');
const {CSVManager}=require('../../src/js/services/csv-manager.js');
function fixture(){
 let n=100;const tokenFactory=()=> (++n).toString(16).padStart(32,'0');
 const d={growthProfile:'fenton',fentonConfirmed:true,fentonMode:'growth',ageMode:'pma',postmenstrualDays:'213',gender:'F',weight:'1350.00',height:'39',headCircumference:'27'};
 const visits=[{visitId:'SELECTED-VISIT',revision:1,draft:d},{visitId:'OTHER-PRIVATE',revision:1,draft:{...d,weight:'1876.543',gender:'M'}}];
 const lot=prepareLot(visits.map(v=>({child:v.draft})),{tokenFactory}),input=lot.requests[0];
 const rows=input.infants.flatMap((i,k)=>i.observations.map(o=>({infantId:i.infantId,observationId:o.observationId,metrics:Object.fromEntries(Object.keys(o.measures).map(m=>[m,{z:k?'9.87654':'-0.4150',percentile:k?'99.999':'34',delta:k?'1.23456':'-0.190'}]))})));
 const envelope=historyCandidate(input,{version:1,requestId:input.requestId,rows},{source:'official',referenceVersion:'2025',apiVersion:null,appVersion:'5.15.0'});
 const binding=bind(input,lot.links.map(l=>({visitId:visits[l.index].visitId,revision:1,infantId:l.infantId,observationId:l.observationId})),visits);
 const {privateKey,publicKey}=generateKeyPairSync('ed25519'),sign=R.createSigner({privateKey,kid:'synthetic-only',testOnly:true}),verify=R.createVerifier({publicKeys:new Map([['synthetic-only',publicKey]]),testOnly:true});
 const receipt=sign(envelope),packet={envelope,binding,receipt};
 const original=R.canonical(binding);
 const options={testOnly:true,verify,currentVisits:visits,authorize:v=>v==='SELECTED-VISIT',verifyBinding:b=>R.canonical(b)===original};
 return {packet,options};
}
test('single visit export validates full packet then emits only selected exact metrics',()=>{
 const {packet,options}=fixture(),p=selected(packet,'SELECTED-VISIT',options);
 assert.equal(p.input.infants.length,1);assert.equal(p.input.infants[0].observations.length,1);
 assert.equal(p.result.rows.length,1);assert.equal(p.result.rows[0].metrics.weightG.delta,'-0.190');
 assert.equal(p.result.provenance.source,'simulated');
 const s=JSON.stringify(p);
 for(const v of ['OTHER-PRIVATE','1876.543','9.87654','1.23456',packet.receipt.signature,packet.envelope.input.requestId])assert.equal(s.includes(v),false);
 const text=exportCSV(packet,'SELECTED-VISIT',options),rows=[...CSVManager.rows(text,',')];
 assert.equal(rows.length,2);assert.match(text,/-0\.4150/);assert.match(text,/-0\.190/);assert.match(text,/SIMULATION_NOT_CLINICAL/);assert.doesNotMatch(text,/1876\.543|9\.87654|OTHER-PRIVATE/);
});
test('cannot select other visit, stale mapping, forged receipt or production export',()=>{
 const {packet,options}=fixture();
 assert.throws(()=>selected(packet,'OTHER-PRIVATE',options),/visitExportForbidden/);
 assert.throws(()=>selected(packet,'SELECTED-VISIT',{...options,testOnly:false}),/visitExportDisabled/);
 assert.throws(()=>selected(packet,'SELECTED-VISIT',{...options,verify:()=>false}),/receiptUnverified/);
 assert.throws(()=>selected(packet,'SELECTED-VISIT',{...options,verifyBinding:()=>false}),/visitExportBindingUnverified/);
 const changed=structuredClone(options.currentVisits);changed[0].revision++;
 assert.throws(()=>selected(packet,'SELECTED-VISIT',{...options,currentVisits:changed}),/visitBinding/);
});
test('single visit PDF uses native renderer in three languages without batch attachments',()=>{
 const {packet,options}=fixture(),{jsPDF}=require('../../src/vendor/pdf/jspdf-4.2.1-til1.umd.min.js'),{autoTable}=require('../../src/vendor/pdf/autotable-5.0.8.min.js');
 const root=path.resolve(__dirname,'../..'),fonts=['Regular','Bold'].map(s=>fs.readFileSync(path.join(root,'src/vendor/pdf/Amiri-'+s+'.ttf')).toString('base64')),translations=JSON.parse(fs.readFileSync(path.join(root,'src/data/interface-translations.json'),'utf8'));
 for(const language of ['fr','en','ar']){
  const b=exportPDF(packet,'SELECTED-VISIT',{...options,language,layout:'detailed',translations},{jsPDF,autoTable,fonts});
  assert.equal(b.simulation,true);assert.equal(b.pages,1);assert.equal(Buffer.from(b.bytes).subarray(0,5).toString(),'%PDF-');
 }
});
