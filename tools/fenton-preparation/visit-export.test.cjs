'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{generateKeyPairSync}=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {selected,exportCSV,exportPDF}=require('./visit-export.cjs'),{prepareLot}=require('./workspace-bridge.cjs'),{historyCandidate}=require('./results.cjs'),{bind}=require('./visit-binding.cjs'),R=require('./receipt.cjs');
const {CSVManager}=require('../../src/js/services/csv-manager.js');
const {fixture}=require('./visit-export-fixture.cjs');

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
