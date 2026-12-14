'use strict';
// Isolated fixture-only IndexedDB, no existing database or remote settings changed.
const DB='ZScoreNiger-fenton-key-registry-fixture-v1';
const read=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(Error('registryUnavailable'));});
async function open({indexedDB,testOnly=false}={}){
 if(testOnly!==true)throw Error('receiptDisabled');
 const r=indexedDB.open(DB,1);
 const db=await new Promise((ok,no)=>{let rejected=false;r.onupgradeneeded=()=>r.result.createObjectStore('trust');r.onerror=r.onblocked=()=>{rejected=true;no(Error('registryUnavailable'));};r.onsuccess=()=>{if(rejected)r.result.close();else ok(r.result);};});
 db.onversionchange=()=>db.close();
 async function tx(mode,fn){
  const t=db.transaction('trust',mode),done=new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=t.onerror=()=>no(Error('registryTransaction'));});done.catch(()=>{});
  try{const value=await fn(t.objectStore('trust'));await done;return value;}catch(e){try{t.abort();}catch{}await done.catch(()=>{});throw e;}
 }
 async function accept(v){
  if(!Number.isSafeInteger(v?.epoch)||v.epoch<1||!/^[a-f0-9]{64}$/.test(v.fingerprint))throw Error('registryShape');
  const value={epoch:v.epoch,fingerprint:v.fingerprint};
  return tx('readwrite',async s=>{
   const old=await read(s.get('manifest'));
   if(old&&(old.epoch>value.epoch||old.epoch===value.epoch&&old.fingerprint!==value.fingerprint))return false;
   await read(s.put(value,'manifest'));return true;
  });
 }
 return Object.freeze({accept,current:()=>tx('readonly',s=>read(s.get('manifest'))),close:()=>db.close()});
}
module.exports={open,DB};
