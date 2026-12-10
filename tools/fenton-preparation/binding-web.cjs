'use strict';
const {canonical,digest,hex,unbase}=require('./receipt-web.cjs'),{keys,token,fail}=require('./contract.cjs'),{prepareVisit}=require('./workspace-bridge.cjs');
const enc=s=>new TextEncoder().encode(s);
const localId=v=>{if(typeof v!=='string'||!v.length||v.length>128||/[\u0000-\u001f\u007f]/.test(v))fail('visitIdentity');return v;};
function rev(v){if(!Number.isSafeInteger(v)||v<0)fail('visitRevision');return v;}
const fp=(req,i,o)=>({mode:req.mode,sex:i.sex,birth:i.birthGestationalDays??null,age:o.ageDays,elapsed:o.chronologicalDays??null,measures:o.measures});
function fields(draft){let n=0;const r=prepareVisit(draft,{tokenFactory:()=> (++n).toString(16).padStart(32,'0')});return fp(r,r.infants[0],r.infants[0].observations[0]);}
function validateMapping(e,b,visits){
 keys(b,['version','requestId','mapping']);
 if(b.version!==1||b.requestId!==e.input.requestId||!Array.isArray(b.mapping)||!Array.isArray(visits)||b.mapping.length!==visits.length||visits.length>50000)fail('visitBinding');
 const expected=new Map(),byVisit=new Map();
 for(const i of e.input.infants)for(const o of i.observations)expected.set(o.observationId,{i,o});
 for(const v of visits){keys(v,['visitId','revision','draft']);const id=localId(v.visitId);if(byVisit.has(id))fail('duplicateVisit');byVisit.set(id,v);}
 if(expected.size!==b.mapping.length)fail('visitBinding');
 for(const l of b.mapping){
  keys(l,['visitId','revision','infantId','observationId','fingerprint']);
  const v=byVisit.get(localId(l.visitId)),o=expected.get(token(l.observationId));
  if(!v||!o||o.i.infantId!==token(l.infantId)||rev(v.revision)!==rev(l.revision)||!/^[a-f0-9]{64}$/.test(l.fingerprint)||canonical(fields(v.draft))!==canonical(fp(e.input,o.i,o.o)))fail('visitBinding');
  byVisit.delete(l.visitId);expected.delete(l.observationId);
 }
}
function create({key,scope,verifyReceipt,authorizeBinding,subtle=globalThis.crypto?.subtle,testOnly=false}={}){
 if(testOnly!==true)fail('bindingDisabled');
 token(scope);
 if(!subtle||key?.type!=='secret'||key.extractable!==false||key.algorithm?.name!=='HMAC'||key.algorithm.hash?.name!=='SHA-256'||!key.usages.includes('sign')||!key.usages.includes('verify')||typeof verifyReceipt!=='function')fail('bindingKey');
 async function prepare(packet,visits){
  const p=structuredClone(packet),v=structuredClone(visits);
  keys(p,['envelope','receipt','binding']);
  const verified=await verifyReceipt(p.envelope,p.receipt);
  if(!verified)fail('receiptUnverified');
  validateMapping(verified.envelope,p.binding,v);
  // Check the same fingerprint used by the server binding, once per observation.
  const lookup=new Map(verified.envelope.input.infants.flatMap(i=>i.observations.map(o=>[o.observationId,fp(verified.envelope.input,i,o)])));
  for(const l of p.binding.mapping)if(hex(await subtle.digest('SHA-256',enc(canonical(lookup.get(l.observationId)))))!==l.fingerprint)fail('visitBinding');
  const body={version:1,scope,packetDigest:await digest(verified.envelope,subtle),binding:p.binding};
  return {body,verified,binding:p.binding};
 }
 async function seal(packet,visits,{explicit=false}={}){
  if(explicit!==true)fail('bindingConfirmation');
  const p=await prepare(packet,visits);
  // Initial identity correlation cannot be inferred from equal scientific fields.
  // Only the trusted pre-dispatch local mapping may authorize a new seal.
  if(typeof authorizeBinding!=='function'||await authorizeBinding(structuredClone(p.body))!==true)fail('bindingAuthorization');
  const bytes=new Uint8Array(await subtle.sign('HMAC',key,enc('ZSCORE-FENTON-BINDING-V1\0'+canonical(p.body))));
  return {version:1,tag:btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
 }
 async function verify(packet,visits,seal){
  try{
   keys(seal,['version','tag']);const s=structuredClone(seal);if(s.version!==1)return null;
   const p=await prepare(packet,visits);
   if(!await subtle.verify('HMAC',key,unbase(s.tag,32),enc('ZSCORE-FENTON-BINDING-V1\0'+canonical(p.body))))return null;
   return {envelope:p.verified.envelope,receipt:p.verified.receipt,binding:p.binding};
  }catch(_){return null;}
 }
 return Object.freeze({seal,verify});
}
module.exports={create};
