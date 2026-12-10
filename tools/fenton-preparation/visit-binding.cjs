'use strict';
const {createHash}=require('node:crypto'),{canonical}=require('./receipt.cjs'),{prepareVisit}=require('./workspace-bridge.cjs'),{normalize,token,keys,fail}=require('./contract.cjs'),{validateEnvelope}=require('./archive-contract.cjs');
const localId=v=>{if(typeof v!=='string'||!v.length||v.length>128||/[\u0000-\u001f\u007f]/.test(v))fail('visitIdentity');return v;};
const rev=v=>{if(!Number.isSafeInteger(v)||v<0)fail('visitRevision');return v;};
function signature(draft){
 let n=0;const req=prepareVisit(draft,{tokenFactory:()=> (++n).toString(16).padStart(32,'0')});
 const i=req.infants[0],o=i.observations[0];
 // Ignore identity, local display fields and temporary tokens; exact scientific fields only.
 return createHash('sha256').update(canonical({mode:req.mode,sex:i.sex,birth:i.birthGestationalDays??null,age:o.ageDays,elapsed:o.chronologicalDays??null,measures:o.measures})).digest('hex');
}
function scientificFingerprint(input,i,o){
 return createHash('sha256').update(canonical({mode:input.mode,sex:i.sex,birth:i.birthGestationalDays??null,age:o.ageDays,elapsed:o.chronologicalDays??null,measures:o.measures})).digest('hex');
}
// An immutable, local-only mapping between the packet and visit revisions. No identity sent upstream.
function bind(input,links,visits){
 const request=normalize(input);
 if(!Array.isArray(links)||!Array.isArray(visits)||links.length>50000||visits.length>50000)fail('visitBinding');
 const lookup=new Map();
 for(const v of visits){keys(v,['visitId','revision','draft']);const id=localId(v.visitId);if(lookup.has(id))fail('duplicateVisit');lookup.set(id,{revision:rev(v.revision),fingerprint:signature(v.draft)});}
 const expected=new Map();
 for(const i of request.infants)for(const o of i.observations)expected.set(o.observationId,{infantId:i.infantId,fingerprint:scientificFingerprint(request,i,o)});
 if(expected.size!==links.length||lookup.size!==links.length)fail('visitBinding');
 const used=new Set();
 const mapping=links.map(l=>{
  keys(l,['visitId','revision','infantId','observationId']);const v=lookup.get(localId(l.visitId)),o=expected.get(token(l.observationId));
  if(!v||!o||used.has(l.visitId)||o.infantId!==token(l.infantId)||v.revision!==rev(l.revision)||v.fingerprint!==o.fingerprint)fail('visitBinding');
  expected.delete(l.observationId);used.add(l.visitId);return {...l,fingerprint:v.fingerprint};
 });
 return {version:1,requestId:request.requestId,mapping};
}
function resolve(envelope,receipt,binding,currentVisits,{verify}={}){
 const e=validateEnvelope(envelope);if(typeof verify!=='function'||verify(e,receipt)!==true)fail('receiptUnverified');
 keys(binding,['version','requestId','mapping']);
 if(binding.version!==1||binding.requestId!==e.input.requestId||!Array.isArray(binding.mapping))fail('visitBinding');
 const clean=bind(e.input,binding.mapping.map(({fingerprint,...l})=>l),currentVisits);
 if(canonical(clean)!==canonical(binding))fail('staleVisit');
 const byId=new Map(e.result.rows.map(r=>[r.observationId,r]));
 // Keep full signed packet, never synthesize a new single-row official receipt.
 return clean.mapping.map(l=>({visitId:l.visitId,revision:l.revision,observationId:l.observationId,row:byId.get(l.observationId),mode:e.result.mode,provenance:e.result.provenance}));
}
module.exports={signature,bind,resolve};
