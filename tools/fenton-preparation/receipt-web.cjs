'use strict';
const {validateEnvelope}=require('./archive-contract.cjs'),{keys,fail}=require('./contract.cjs');
const canonical=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canonical).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
const enc=s=>new TextEncoder().encode(s);
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const validTime=v=>Number.isSafeInteger(v)&&v>=0;
const kid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v);
function unbase(s,n){
 if(typeof s!=='string'||!/^[A-Za-z0-9_-]+$/.test(s)||s.length!==Math.ceil(n*8/6))fail('receiptEncoding');
 const raw=atob(s.replace(/-/g,'+').replace(/_/g,'/')),b=Uint8Array.from(raw,c=>c.charCodeAt(0));
 if(b.length!==n||btoa(raw).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')!==s)fail('receiptEncoding');
 return b;
}
async function digest(e,subtle){return hex(await subtle.digest('SHA-256',enc(canonical(validateEnvelope(e)))));}
const message=(prefix,value)=>enc(prefix+'\0'+canonical(value));
async function verifySignature(subtle,raw,signature,prefix,body){
 const k=await subtle.importKey('raw',unbase(raw,32),{name:'Ed25519'},false,['verify']);
 return subtle.verify({name:'Ed25519'},k,unbase(signature,64),message(prefix,body));
}
// Root is supplied by trusted application configuration, never an archive or remote
// payload. Monotonic acceptance is delegated to the durable registry. No real key yet.
async function verifyManifest(manifest,{rootKey,subtle,now=Date.now(),testOnly=false}={}){
 if(testOnly!==true)fail('receiptDisabled');
 keys(manifest,['version','epoch','issuedAt','expiresAt','keys','signature']);
 const m=structuredClone(manifest);
 if(m.version!==1||!Number.isSafeInteger(m.epoch)||m.epoch<1||!validTime(now)||!validTime(m.issuedAt)||!validTime(m.expiresAt)||m.issuedAt>now||m.expiresAt<=now||m.expiresAt<=m.issuedAt||!Array.isArray(m.keys)||!m.keys.length||m.keys.length>32)fail('manifestInvalid');
 const seen=new Set();
 for(const k of m.keys){
  keys(k,['kid','raw','notBefore','notAfter','status']);
  if(!kid(k.kid)||seen.has(k.kid)||!validTime(k.notBefore)||!validTime(k.notAfter)||k.notAfter<=k.notBefore||!['active','retired','revoked'].includes(k.status))fail('manifestInvalid');
  seen.add(k.kid);unbase(k.raw,32);
 }
 const {signature,...body}=m;
 if(!await verifySignature(subtle,rootKey,signature,'ZSCORE-FENTON-KEYSET-V1',body))fail('manifestSignature');
 return m;
}
async function createVerifier({manifest,rootKey,subtle=globalThis.crypto?.subtle,registry,now=Date.now,testOnly=false}={}){
 if(testOnly!==true)fail('receiptDisabled');
 if(!subtle||typeof registry?.accept!=='function'||typeof registry?.current!=='function'||typeof now!=='function')fail('manifestConfiguration');
 const m=await verifyManifest(manifest,{rootKey,subtle,now:now(),testOnly:true});
 const fingerprint=hex(await subtle.digest('SHA-256',enc(canonical(m))));
 if(await registry.accept({epoch:m.epoch,fingerprint})!==true)fail('manifestRollback');
 const trusted=new Map(m.keys.map(k=>[k.kid,k]));
 // Detailed states are for the isolated trust UI. Unknown is not revoked.
 const state=s=>({state:s});
 async function inspect(envelope,receipt){
  let e,r;
  try{
   e=validateEnvelope(structuredClone(envelope));r=structuredClone(receipt);
   keys(r,['version','kid','issuedAt','digest','signature']);
   if(r.version!==1||!kid(r.kid)||!validTime(r.issuedAt)||!/^[a-f0-9]{64}$/.test(r.digest))return state('integrity-compromised');
   unbase(r.signature,64);
  }catch(_){return state('integrity-compromised');}
  try{
   const t=now();
   if(!validTime(t)||t<m.issuedAt)return state('verification-unavailable');
   if(t>=m.expiresAt)return state('trust-expired');
   const cur=await registry.current();
   if(cur?.epoch!==m.epoch||cur.fingerprint!==fingerprint)return state('verification-unavailable');
   if(r.issuedAt>t)return state('integrity-compromised');
   if(await digest(e,subtle)!==r.digest)return state('integrity-compromised');
   const k=trusted.get(r.kid);
   if(!k)return state('verification-unavailable');
   if(r.issuedAt<k.notBefore||r.issuedAt>=k.notAfter)return state('integrity-compromised');
   const {signature,...body}=r;
   if(!await verifySignature(subtle,k.raw,signature,'ZSCORE-FENTON-RECEIPT-V1',body))return state('integrity-compromised');
   const latest=await registry.current(),finalTime=now();
   if(!validTime(finalTime)||finalTime<m.issuedAt||finalTime<r.issuedAt||latest?.epoch!==m.epoch||latest.fingerprint!==fingerprint)return state('verification-unavailable');
   if(finalTime>=m.expiresAt)return state('trust-expired');
   if(k.status==='revoked')return state('key-revoked');
   return {state:'verified',value:{envelope:e,receipt:r,manifestEpoch:m.epoch}};
  }catch(_){return state('verification-unavailable');}
 }
 const verify=async (envelope,receipt)=>(await inspect(envelope,receipt)).value??null;
 return Object.freeze(Object.assign(verify,{inspect}));
}
module.exports={canonical,digest,createVerifier,verifyManifest,message,unbase,hex};
