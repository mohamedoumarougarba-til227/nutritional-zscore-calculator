'use strict';
const {createHash,sign,verify,createPublicKey}=require('node:crypto');
const {validateEnvelope}=require('./archive-contract.cjs'),{keys,fail}=require('./contract.cjs');
const canonical=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canonical).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
const digest=e=>createHash('sha256').update(canonical(validateEnvelope(e)),'utf8').digest('hex');
const keyId=v=>{if(typeof v!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(v))fail('receiptKey');return v;};
const time=v=>{if(!Number.isSafeInteger(v)||v<0)fail('receiptTime');return v;};
const message=r=>Buffer.from('ZSCORE-FENTON-RECEIPT-V1\0'+canonical(r),'utf8');
// Only a synthetic harness can construct a signer at present. The future trusted adapter
// must attest the actual response and completed request before signing; no browser signer.
function createSigner({privateKey,kid,now=Date.now,testOnly=false}={}){
 if(testOnly!==true)fail('receiptDisabled');
 keyId(kid);if(privateKey?.type!=='private'||privateKey.asymmetricKeyType!=='ed25519')fail('receiptKey');
 return e=>{
  const body={version:1,kid,issuedAt:time(now()),digest:digest(e)};
  return {...body,signature:sign(null,message(body),privateKey).toString('base64url')};
 };
}
function createVerifier({publicKeys,now=Date.now,maxFutureMs=60000,testOnly=false}={}){
 if(testOnly!==true)fail('receiptDisabled');
 if(!(publicKeys instanceof Map)||!Number.isSafeInteger(maxFutureMs)||maxFutureMs<0||maxFutureMs>300000)fail('receiptKey');
 const trusted=new Map(publicKeys);
 return (e,r)=>{
  try{
   keys(r,['version','kid','issuedAt','digest','signature']);
   if(r.version!==1||!/^[a-f0-9]{64}$/.test(r.digest)||typeof r.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(r.signature)||time(r.issuedAt)>time(now())+maxFutureMs||digest(e)!==r.digest)return false;
   const pub=trusted.get(keyId(r.kid));if(!pub||pub.type!=='public'||pub.asymmetricKeyType!=='ed25519')return false;
   const {signature,...body}=r,bytes=Buffer.from(signature,'base64url');
   return bytes.length===64&&bytes.toString('base64url')===signature&&verify(null,message(body),pub,bytes);
  }catch(_){return false;}
 };
}
module.exports={canonical,digest,createSigner,createVerifier};
