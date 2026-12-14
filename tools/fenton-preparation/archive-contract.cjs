'use strict';
const {keys,normalize,fail}=require('./contract.cjs');
const {validate}=require('./results.cjs');
// Shape only; not proof of provenance. No persistence, import or shared schema change.
function validateEnvelope(envelope){
  keys(envelope,['version','kind','input','result']);
  if(envelope.version!==1||envelope.kind!=='fenton-external-candidate')fail('archiveVersion');
  const input=normalize(envelope.input),r=envelope.result;
  keys(r,['version','mode','requestId','provenance','rows']);
  keys(r.provenance,['family','source','referenceVersion','apiVersion','appVersion']);
  if(r.provenance.family!=='FENTON2025'||r.provenance.source!=='official')fail('simulationNotArchivable');
  if(r.mode!==input.mode)fail('archiveMode');
  const {source,referenceVersion,apiVersion,appVersion}=r.provenance;
  return {version:1,kind:'fenton-external-candidate',input,result:validate(input,{version:r.version,requestId:r.requestId,rows:r.rows},{source,referenceVersion,apiVersion,appVersion})};
}
module.exports={validateEnvelope};
