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
 return project(e,a.row.infantId,a.observationId,a.row.metrics);
}
function project(e,sourceInfant,sourceObservation,metrics){
 const infant=e.input.infants.find(i=>i.infantId===sourceInfant);
 const observation=infant?.observations.find(o=>o.observationId===sourceObservation);
 if(!observation)fail('visitExportCorrelation');
 // Fresh fixed synthetic projection IDs, deliberately not the upstream correlation IDs.
 // Do NOT sign this subset or mark it as an official archive. Preserve exact decimals,
 // including provider longitudinal delta; never recalculate a delta on the subset.
 const requestId='1'.repeat(32),infantId='2'.repeat(32),observationId='3'.repeat(32);
 const input={version:1,mode:e.input.mode,requestId,infants:[{...infant,infantId,observations:[{...observation,observationId}]}]};
 const result=validate(input,{version:1,requestId,rows:[{infantId,observationId,metrics}]},{...e.result.provenance,source:'simulated'});
 return {kind:'fenton',input,result};
}
function exportCSV(packet,visitId,options){return csv([selected(packet,visitId,options)],{testOnly:true});}
function exportPDF(packet,visitId,options,dependencies){return pdf([selected(packet,visitId,options)],{language:options.language,layout:options.layout,translations:options.translations,testOnly:true},dependencies);}
// Readback boundary for the retained/restored encrypted record. The caller must
// provide the trusted local binding instance, current visit snapshot and context guard.
// This remains a synthetic-only adapter, not an application history integration.
async function selectedAuthenticated(record,visitId,{binding,currentVisits,authorize,isCurrent,explicit=false,testOnly=false}={}){
 if(testOnly!==true)fail('visitExportDisabled');
 if(explicit!==true||typeof visitId!=='string'||!visitId||typeof authorize!=='function'||typeof isCurrent!=='function'||isCurrent()!==true)fail('visitExportForbidden');
 const r=structuredClone(record),visits=structuredClone(currentVisits);
 if(!r||!['fenton-retained-packet-fixture','fenton-restored-packet-fixture'].includes(r.kind)||typeof binding?.verify!=='function')fail('visitExportBindingUnverified');
 if(await authorize(visitId)!==true)fail('visitExportForbidden');
 const p=await binding.verify(r.packet,visits,r.seal);
 if(!p)fail('visitExportBindingUnverified');
 if(isCurrent()!==true)fail('staleVisit');
 const l=p.binding.mapping.find(x=>x.visitId===visitId);
 if(!l)fail('visitExportMissing');
 const row=p.envelope.result.rows.find(x=>x.infantId===l.infantId&&x.observationId===l.observationId);
 if(!row)fail('visitExportCorrelation');
 return project(p.envelope,l.infantId,l.observationId,row.metrics);
}
async function exportAuthenticatedCSV(record,visitId,options){return csv([await selectedAuthenticated(record,visitId,options)],{testOnly:true});}
async function exportAuthenticatedPDF(record,visitId,options,dependencies){return pdf([await selectedAuthenticated(record,visitId,options)],{language:options.language,layout:options.layout,translations:options.translations,testOnly:true},dependencies);}
module.exports={selected,exportCSV,exportPDF,selectedAuthenticated,exportAuthenticatedCSV,exportAuthenticatedPDF};
