'use strict';
const {validateEnvelope}=require('./archive-contract.cjs'),{resolve}=require('./visit-binding.cjs'),{validate}=require('./results.cjs'),{fail}=require('./contract.cjs');
const {build:csv}=require('./mixed-csv.cjs'),{build:pdf}=require('./mixed-pdf.cjs');
// Never deliver the full signed packet, signature, raw correlation IDs, another visit,
// or a provider batch PDF/JPG in an individual export. This is a projection only.
// The synthetic signing fixture is not an official provider verification service.
function selected(packet,visitId,{verify,currentVisits,authorize,verifyBinding,testOnly=false}={}){
 if(testOnly!==true)fail('visitExportDisabled');
 if(typeof visitId!=='string'||!visitId||typeof authorize!=='function'||authorize(visitId)!==true)fail('visitExportForbidden');
 if(typeof verifyBinding!=='function'||verifyBinding(packet.binding)!==true)fail('visitExportBindingUnverified');
 const e=validateEnvelope(packet.envelope);
 const all=resolve(e,packet.receipt,packet.binding,currentVisits,{verify});
 const a=all.find(r=>r.visitId===visitId);if(!a)fail('visitExportMissing');
 const infant=e.input.infants.find(i=>i.infantId===a.row.infantId);
 const observation=infant?.observations.find(o=>o.observationId===a.observationId);
 if(!observation)fail('visitExportCorrelation');
 // Fresh fixed synthetic projection IDs, deliberately not the upstream correlation IDs.
 // Do NOT sign this subset or mark it as an official archive. Preserve exact decimals,
 // including provider longitudinal delta; never recalculate a delta on the subset.
 const requestId='1'.repeat(32),infantId='2'.repeat(32),observationId='3'.repeat(32);
 const input={version:1,mode:e.input.mode,requestId,infants:[{...infant,infantId,observations:[{...observation,observationId}]}]};
 const result=validate(input,{version:1,requestId,rows:[{infantId,observationId,metrics:a.row.metrics}]},{...e.result.provenance,source:'simulated'});
 return {kind:'fenton',input,result};
}
function exportCSV(packet,visitId,options){return csv([selected(packet,visitId,options)],{testOnly:true});}
function exportPDF(packet,visitId,options,dependencies){return pdf([selected(packet,visitId,options)],{language:options.language,layout:options.layout,translations:options.translations,testOnly:true},dependencies);}
module.exports={selected,exportCSV,exportPDF};
