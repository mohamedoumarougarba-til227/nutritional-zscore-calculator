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
 // Additive restore: authenticate every ciphertext before any write, then compare all
 // IDs and budgets in one readwrite transaction. A collision rolls back the entire import.
 async function restoreAll(records,{explicit=false}={}){
  if(explicit!==true)fail('vaultConfirmation');
  if(!Array.isArray(records)||!records.length||records.length>MAX_RECORDS)fail('vaultSize');
  const ids=new Set(),prepared=[];let total=0;
  for(const r of records){
   if(!r||Object.keys(r).length!==2||!Object.hasOwn(r,'id')||!Object.hasOwn(r,'blob'))fail('vaultRestoreShape');
   const id=token(r.id),blob=r.blob;
   if(ids.has(id))fail('vaultConflict');ids.add(id);
   if(!(blob instanceof Blob)||blob.size<1||blob.size>MAX||(total+=blob.size)>MAX_TOTAL)fail('vaultSize');
   if(await blob.slice(0,11).text()!=='ZSCOREENC1\n')fail('vaultEncryptedRequired');
   if(await verifyEncrypted(blob,id)!==true)fail('vaultUnverified');
   prepared.push({id,revision:1,blob});
  }
  const {tx,done,packets,meta}=start('readwrite');
  try{
   const b=await request(meta.get('budget'));
   if(!b||!Number.isSafeInteger(b.count)||!Number.isSafeInteger(b.bytes)||b.count<0||b.bytes<0||b.count+prepared.length>MAX_RECORDS||b.bytes+total>MAX_TOTAL)fail('vaultBudget');
   for(const r of prepared)if(await request(packets.getKey(r.id))!==undefined)fail('vaultConflict');
   for(const r of prepared)await request(packets.add(r));
   await request(meta.put({key:'budget',count:b.count+prepared.length,bytes:b.bytes+total}));await done;
   return prepared.map(({id,revision})=>({id,revision}));
  }catch(e){try{tx.abort();}catch{}await done.catch(()=>{});throw e;}
 }
 return Object.freeze({put,get,remove,list,restoreAll,close:()=>db.close()});
}
module.exports={open,DB};
