'use strict';
const {createHmac,randomBytes,timingSafeEqual}=require('node:crypto'),{fail,token}=require('./contract.cjs');
const PUBLIC_ENABLED=false;
const mac=(key,data)=>createHmac('sha256',key).update(data).digest('hex');
// Source-only candidate. No cookie issuance route or challenge provider selected.
// A trusted edge must supply the network bucket; client-controlled forwarding is ignored.
function create({secret,origin,challenge,admitIssue,now=Date.now,random=()=>randomBytes(16).toString('hex'),ttlMs=3600000,testOnly=false}={}){
 if(testOnly!==true)fail('anonymousDisabled');
 if(!(secret instanceof Uint8Array)||secret.length!==32||typeof challenge!=='function'||typeof admitIssue!=='function'||typeof now!=='function'||typeof random!=='function'||!Number.isSafeInteger(ttlMs)||ttlMs<60000||ttlMs>86400000)fail('anonymousConfig');
 let u;try{u=new URL(origin);}catch(_){fail('anonymousConfig');}if(u.protocol!=='https:'||u.origin!==origin)fail('anonymousConfig');
 const key=Buffer.from(secret);
 const clock=()=>{const n=now();if(!Number.isSafeInteger(n)||n<0||n>Number.MAX_SAFE_INTEGER-ttlMs)fail('anonymousClock');return n;};
 function ingress(meta){
  if(!meta||meta.method!=='POST'||meta.origin!==origin||meta.fetchSite!=='same-origin'||meta.contentType!=='application/json'||meta.trustedEdge!==true||typeof meta.network!=='string'||!meta.network||meta.network.length>256)fail('anonymousOrigin');
  return meta.network;
 }
 async function issue(meta,proof){
  const network=ingress(meta);
  if(typeof proof!=='string'||!proof||proof.length>4096)fail('anonymousChallenge');
  // Rate limit before external challenge validation, including failed challenge requests.
  let allowed;try{allowed=await admitIssue({network:mac(key,'issue-network:'+network)});}catch(_){fail('anonymousQuota');}
  if(allowed!==true)fail('anonymousQuota');
  let ok;try{ok=await challenge(proof,{origin});}catch(_){fail('anonymousChallenge');}
  if(ok!==true)fail('anonymousChallenge');
  const id=token(random()),expiry=clock()+ttlMs,body=id+'.'+expiry;
  const value=body+'.'+mac(key,'anonymous:'+body+':'+network);
  return {cookie:'__Host-zscore-fenton='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+Math.floor(ttlMs/1000),expiresAt:expiry};
 }
 function verify(meta,value){
  const network=ingress(meta);
  if(typeof value!=='string'||value.length>120)fail('anonymousSession');
  const [id,expiry,sig,...rest]=value.split('.');
  if(rest.length||!/^\d{1,16}$/.test(expiry||'')||!/^[a-f0-9]{64}$/.test(sig||''))fail('anonymousSession');
  token(id);const n=clock(),end=Number(expiry);
  if(!Number.isSafeInteger(end)||end<=n||end-n>ttlMs)fail('anonymousSession');
  const expect=mac(key,'anonymous:'+id+'.'+expiry+':'+network);
  if(!timingSafeEqual(Buffer.from(expect,'hex'),Buffer.from(sig,'hex')))fail('anonymousSession');
  return {actor:'anonymous:'+id,network,verified:true};
 }
 return Object.freeze({issue,verify});
}
module.exports={PUBLIC_ENABLED,create};
