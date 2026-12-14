'use strict';
// Synthetic-only independent IndexedDB. Keys must be stable opaque personal visit
// tokens from trusted local mapping, not raw names, measurements or fresh request IDs.
// No automatic unlock of an uncertain operation, no clinical data or public schema.
const DB='ZScoreNiger-fenton-visit-lock-fixture-v1',MAX=10000;
const fail=c=>{throw Error(c);};
const id=v=>{if(typeof v!=='string'||!/^[a-f0-9]{32}$/.test(v))fail('visitLockId');return v;};
const read=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(Error('visitLockUnavailable'));});
const complete=t=>new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=t.onerror=()=>no(Error('visitLockTransaction'));});
async function open({indexedDB,testOnly=false}={}){
 if(testOnly!==true)fail('visitLockDisabled');
 if(!indexedDB||typeof indexedDB.open!=='function')fail('visitLockUnavailable');
 const r=indexedDB.open(DB,1);
 const db=await new Promise((ok,no)=>{
  let rejected=false;
  r.onupgradeneeded=()=>{r.result.createObjectStore('attempts',{keyPath:'id'});r.result.createObjectStore('locks',{keyPath:'visit'});};
  r.onblocked=r.onerror=()=>{rejected=true;no(Error('visitLockUnavailable'));};
  r.onsuccess=()=>{if(rejected)r.result.close();else ok(r.result);};
 });
 db.onversionchange=()=>db.close();
 async function tx(mode,fn){
  const t=db.transaction(['attempts','locks'],mode),done=complete(t);done.catch(()=>{});
  try{const v=await fn(t.objectStore('attempts'),t.objectStore('locks'));await done;return v;}
  catch(e){try{t.abort();}catch{}await done.catch(()=>{});throw e;}
 }
 async function claim(requestId,visits){
  id(requestId);
  if(!Array.isArray(visits)||!visits.length||visits.length>MAX)fail('visitLockShape');
  const ids=visits.map(id);
  if(new Set(ids).size!==ids.length)fail('visitLockDuplicate');
  return tx('readwrite',async(a,l)=>{
   if(await read(a.get(requestId)))fail('visitLockReplay');
   if(await read(a.count())>=MAX||(await read(l.count()))+ids.length>MAX)fail('visitLockCapacity');
   for(const visit of ids)if(await read(l.get(visit)))fail('visitLockUnresolved');
   await read(a.add({id:requestId,visits:ids,state:'reserved'}));
   for(const visit of ids)await read(l.add({visit,requestId}));
   return true;
  });
 }
 async function begin(requestId){
  id(requestId);return tx('readwrite',async(a,l)=>{
   const row=await read(a.get(requestId));if(row?.state!=='reserved')fail('visitLockTransition');
   for(const visit of row.visits)if((await read(l.get(visit)))?.requestId!==requestId)fail('visitLockIntegrity');
   await read(a.put({...row,state:'sending'}));return true;
  });
 }
 async function finish(requestId,outcome){
  id(requestId);
  if(!['complete','uncertain','notSent'].includes(outcome))fail('visitLockTransition');
  return tx('readwrite',async(a,l)=>{
   const row=await read(a.get(requestId));
   if(!row||(outcome==='notSent'?row.state!=='reserved':row.state!=='sending'))fail('visitLockTransition');
   for(const visit of row.visits)if((await read(l.get(visit)))?.requestId!==requestId)fail('visitLockIntegrity');
   await read(a.put({...row,state:outcome}));
   // Only a confirmed validated completion or a pre-dispatch cancellation can
   // release a visit. Failed/invalid upstream response remains uncertain.
   if(outcome!=='uncertain')for(const visit of row.visits)await read(l.delete(visit));
   return true;
  });
 }
 async function inspect(visit){
  id(visit);return tx('readonly',async(a,l)=>{
   const lock=await read(l.get(visit));if(!lock)return {locked:false};
   const row=await read(a.get(lock.requestId));
   if(!row||!row.visits.includes(visit)||!['reserved','sending','uncertain'].includes(row.state))fail('visitLockIntegrity');
   return {locked:true,state:row.state==='sending'?'uncertain':row.state,mayResubmit:false};
  });
 }
 return Object.freeze({claim,begin,finish,inspect,close:()=>db.close()});
}
module.exports={open,DB};
