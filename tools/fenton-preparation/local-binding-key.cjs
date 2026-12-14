'use strict';
// Fixture-only nonextractable HMAC key persisted by structured clone.
// Not a defence against same-origin script compromise, storage deletion or malicious device owner.
const DB='ZScoreNiger-fenton-binding-key-fixture-v1';
const read=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(Error('bindingKeyUnavailable'));});
async function get({indexedDB,scope,subtle=globalThis.crypto?.subtle,testOnly=false}={}){
 if(testOnly!==true)throw Error('bindingDisabled');
 if(typeof scope!=='string'||!/^[a-f0-9]{32}$/.test(scope)||!subtle)throw Error('bindingKey');
 // Generate outside the transaction; transaction chooses existing key or atomic first creation.
 const candidate=await subtle.generateKey({name:'HMAC',hash:'SHA-256',length:256},false,['sign','verify']);
 const r=indexedDB.open(DB,1);
 const db=await new Promise((ok,no)=>{let rejected=false;r.onupgradeneeded=()=>r.result.createObjectStore('keys');r.onerror=r.onblocked=()=>{rejected=true;no(Error('bindingKeyUnavailable'));};r.onsuccess=()=>{if(rejected)r.result.close();else ok(r.result);};});
 const t=db.transaction('keys','readwrite'),done=new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=t.onerror=()=>no(Error('bindingKeyTransaction'));});done.catch(()=>{});
 try{
  const s=t.objectStore('keys'),old=await read(s.get(scope)),key=old??candidate;
  if(key.type!=='secret'||key.extractable!==false||key.algorithm?.name!=='HMAC'||key.algorithm.hash?.name!=='SHA-256'||!key.usages.includes('sign')||!key.usages.includes('verify'))throw Error('bindingKey');
  if(!old)await read(s.add(candidate,scope));
  await done;return key;
 }catch(e){try{t.abort();}catch{}await done.catch(()=>{});throw e;}finally{db.close();}
}
module.exports={get,DB};
