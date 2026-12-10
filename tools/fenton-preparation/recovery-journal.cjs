'use strict';
// Isolated synthetic journal. No patient data, measurements, request bodies, receipts,
// or results are persisted here. No automatic resubmission, no production DB changes.
const DB='ZScoreNiger-fenton-recovery-fixture-v1',MAX=10000;
const fail=c=>{throw Error(c);};
function id(v){if(typeof v!=='string'||!/^[a-f0-9]{32}$/.test(v))fail('journalId');return v;}
const read=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('journalUnavailable'));});
const complete=t=>new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onabort=t.onerror=()=>reject(Error('journalTransaction'));});
async function open({indexedDB,testOnly=false}={}){
 if(testOnly!==true)fail('journalDisabled');
 if(!indexedDB||typeof indexedDB.open!=='function')fail('journalUnavailable');
 const r=indexedDB.open(DB,1);
 const db=await new Promise((resolve,reject)=>{
  let rejected=false;
  r.onupgradeneeded=()=>r.result.createObjectStore('attempts',{keyPath:'id'});
  r.onblocked=r.onerror=()=>{rejected=true;reject(Error('journalUnavailable'));};
  r.onsuccess=()=>{if(rejected){r.result.close();return;}resolve(r.result);};
 });
 db.onversionchange=()=>db.close();
 async function transaction(mode,fn){
  const tx=db.transaction('attempts',mode),done=complete(tx);done.catch(()=>{});
  try{const result=await fn(tx.objectStore('attempts'));await done;return result;}
  catch(e){try{tx.abort();}catch{}await done.catch(()=>{});throw e;}
 }
 async function reserve(requestId){
  id(requestId);
  return transaction('readwrite',async s=>{
   if(await read(s.get(requestId)))fail('journalReplay');
   if(await read(s.count())>=MAX)fail('journalCapacity');
   await read(s.add({id:requestId,state:'reserved'}));return true;
  });
 }
 async function begin(requestId){
  id(requestId);return transaction('readwrite',async s=>{
   const r=await read(s.get(requestId));if(r?.state!=='reserved')fail('journalTransition');
   await read(s.put({id:requestId,state:'sending'}));return true;
  });
 }
 async function settle(requestId,outcome){
  id(requestId);if(!['complete','uncertain','failed'].includes(outcome))fail('journalTransition');
  return transaction('readwrite',async s=>{
   const r=await read(s.get(requestId));if(r?.state!=='sending')fail('journalTransition');
   await read(s.put({id:requestId,state:outcome}));return true;
  });
 }
 // Do NOT mutate a live attempt in a different tab. Recovery is a read-only view:
 // sending means unknown outcome, not permission to retry. Reserved never auto-starts.
 async function inspect(requestId){
  id(requestId);const r=await transaction('readonly',s=>read(s.get(requestId)));
  return r?{id:r.id,state:r.state==='sending'?'uncertain':r.state,mayResubmit:false}:null;
 }
 async function list(){
  const rows=await transaction('readonly',s=>read(s.getAll()));
  return rows.map(r=>({id:r.id,state:r.state==='sending'?'uncertain':r.state,mayResubmit:false}));
 }
 return Object.freeze({reserve,begin,settle,inspect,list,close:()=>db.close()});
}
module.exports={open,DB};
