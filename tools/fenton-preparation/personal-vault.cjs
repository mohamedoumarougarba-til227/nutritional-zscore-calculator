'use strict';
// Personal-only, independent database. No collaboration, no existing DB upgrade.
// Stores encrypted packets only; local IDs and receipt are inside ciphertext.
// Test-only storage until the trusted receipt and shared history contracts are approved.
const DB='ZScoreNiger-fenton-fixture-v1';
const MAX=18*1024*1024,MAX_RECORDS=2000,MAX_TOTAL=128*1024*1024;
const fail=code=>{throw Error(code);};
function token(v){if(typeof v!=='string'||!/^[a-f0-9]{32}$/.test(v))fail('vaultId');return v;}
function rev(v){if(!Number.isSafeInteger(v)||v<1)fail('vaultRevision');return v;}
function request(r){return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('vaultUnavailable'));});}
function complete(tx){return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(Error('vaultTransaction'));});}
async function open({indexedDB,testOnly=false,scope='personal',verifyEncrypted}={}){
 if(testOnly!==true||scope!=='personal')fail('vaultDisabled');
 if(typeof verifyEncrypted!=='function')fail('vaultVerifierRequired');
 if(!indexedDB||typeof indexedDB.open!=='function')fail('vaultUnavailable');
 const r=indexedDB.open(DB,1);
 const db=await new Promise((resolve,reject)=>{
  r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('packets',{keyPath:'id'});const meta=d.createObjectStore('meta',{keyPath:'key'});meta.add({key:'budget',count:0,bytes:0});};
  r.onerror=r.onblocked=()=>reject(Error('vaultUnavailable'));r.onsuccess=()=>resolve(r.result);
 });
 db.onversionchange=()=>db.close();
 return create(db,verifyEncrypted);
}
function create(db,verifyEncrypted){
 function start(mode){const tx=db.transaction(['packets','meta'],mode),done=complete(tx);done.catch(()=>{});return {tx,done,packets:tx.objectStore('packets'),meta:tx.objectStore('meta')};}
 async function put({id,expectedRevision,blob}){
  token(id);if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0||expectedRevision>=Number.MAX_SAFE_INTEGER)fail('vaultRevision');
  if(!(blob instanceof Blob)||blob.size<1||blob.size>MAX)fail('vaultSize');
  // Refuse accidental plaintext before starting transaction. Full decryption/authentication
  // is a separate required ingress check, not established by this magic alone.
  if(await blob.slice(0,11).text()!=='ZSCOREENC1\n')fail('vaultEncryptedRequired');
  if(await verifyEncrypted(blob,id)!==true)fail('vaultUnverified');
  const {tx,done,packets,meta}=start('readwrite');
  try{
   const old=await request(packets.get(id)),budget=await request(meta.get('budget'));
   if(!budget||!Number.isSafeInteger(budget.bytes)||!Number.isSafeInteger(budget.count)||budget.bytes<0||budget.count<0)fail('vaultBudget');
   if((old?.revision??0)!==expectedRevision)fail('vaultConflict');
   const bytes=budget.bytes-(old?.blob.size??0)+blob.size,count=budget.count+(old?0:1);
   if(bytes<0||bytes>MAX_TOTAL||count>MAX_RECORDS)fail('vaultBudget');
   const next={id,revision:expectedRevision+1,blob};
   await request(packets.put(next));await request(meta.put({key:'budget',bytes,count}));await done;return {id,revision:next.revision};
  }catch(e){try{tx.abort();}catch{}await done.catch(()=>{});throw e;}
 }
 async function get(id){
  token(id);const {done,packets}=start('readonly');const row=await request(packets.get(id));await done;return row??null;
 }
 async function remove(id,expectedRevision){
  token(id);rev(expectedRevision);const {tx,done,packets,meta}=start('readwrite');
  try{const old=await request(packets.get(id)),b=await request(meta.get('budget'));
   if(!old||old.revision!==expectedRevision)fail('vaultConflict');
   if(!b||!Number.isSafeInteger(b.bytes)||!Number.isSafeInteger(b.count)||b.bytes<old.blob.size||b.count<1)fail('vaultBudget');
   await request(packets.delete(id));await request(meta.put({key:'budget',bytes:b.bytes-old.blob.size,count:b.count-1}));await done;
  }catch(e){try{tx.abort();}catch{}await done.catch(()=>{});throw e;}
 }
 async function list(){const {done,packets}=start('readonly');const rows=[];await new Promise((resolve,reject)=>{const r=packets.openCursor();r.onerror=()=>reject(Error('vaultUnavailable'));r.onsuccess=()=>{const c=r.result;if(!c){resolve();return;}const {id,revision,blob}=c.value;rows.push({id,revision,bytes:blob.size});c.continue();};});await done;return rows;}
 return Object.freeze({put,get,remove,list,close:()=>db.close()});
}
module.exports={open,DB};
