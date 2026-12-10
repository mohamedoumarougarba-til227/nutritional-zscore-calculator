'use strict';
const {randomBytes,createHash}=require('node:crypto');
const {fail,token,keys}=require('./contract.cjs'),{documentURL,checkEnvelope}=require('./documents.cjs');
// Ephemeral synthetic broker. No public endpoint, real provider URL, clinical storage or file write.
// Authoritative registration MUST be server-side after verified provider response, not user input.
function createBroker({testOnly=false,policy,authorize,retrieve,inspect,now=Date.now,random=()=>randomBytes(16).toString('hex'),ttlMs=60000,inspectionMs=10000,maxHandles=32,maxTotalBytes=16777216}={}){
 if(testOnly!==true)fail('documentDisabled');
 if(typeof authorize!=='function'||typeof retrieve!=='function'||typeof inspect!=='function'||typeof now!=='function'||typeof random!=='function'||!Number.isSafeInteger(ttlMs)||ttlMs<1000||ttlMs>3600000||!Number.isSafeInteger(maxHandles)||maxHandles<1||maxHandles>1000||!Number.isSafeInteger(maxTotalBytes)||maxTotalBytes<5||maxTotalBytes>67108864)fail('documentBrokerConfiguration');
 const p=Object.freeze({...policy});if(!Number.isSafeInteger(inspectionMs)||inspectionMs<1||inspectionMs>60000||!Number.isSafeInteger(p.timeoutMs)||p.timeoutMs<1||p.timeoutMs>60000)fail('documentBrokerConfiguration');if(!Number.isSafeInteger(p.maxBytes)||p.maxBytes<5||p.maxBytes>maxTotalBytes)fail('documentBrokerConfiguration');
 const handles=new Map(),used=new Set();let inFlightBytes=0,last=0;
 function clock(){const t=now();if(!Number.isSafeInteger(t)||t<last||t>Number.MAX_SAFE_INTEGER-ttlMs)fail('documentClock');last=t;return t;}
 function principal(owner,requestId){token(owner);token(requestId);if(authorize(owner,requestId)!==true)fail('documentForbidden');}
 function clean(t){for(const [id,h] of handles)if(h.expires<=t&&h.state!=='loading')handles.delete(id);}
 function register({owner,requestId,url}={}){
  principal(owner,requestId);const safe=documentURL(url,p),t=clock();clean(t);
  if(handles.size>=maxHandles||used.size>=100000)fail('documentCapacity');
  const id=token(random());if(used.has(id))fail('documentDuplicate');used.add(id);
  const kind=/\.pdf$/i.test(safe)?'pdf':'jpg';
  handles.set(id,{owner,requestId,url:safe,kind,expires:t+ttlMs,state:'pending'});
  return {id,kind}; // no URL, owner or provider token leaves broker
 }
 async function consume({owner,requestId,id,signal}={}){
  principal(owner,requestId);token(id);const t=clock();clean(t);
  const h=handles.get(id);
  if(!h||h.owner!==owner||h.requestId!==requestId||h.expires<=t||h.state!=='pending')fail('documentUnavailable');
  if(signal?.aborted)fail('documentCancelledOrTimeout');
  if(inFlightBytes+p.maxBytes>maxTotalBytes)fail('documentCapacity');
  // Mark spent before any await; never repeat an upstream download automatically.
  h.state='loading';inFlightBytes+=p.maxBytes;
  const controller=new AbortController();h.controller=controller;const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
  let timer,abandoned=false,pending;
  async function bounded(fn,ms){
   if(controller.signal.aborted)fail('documentCancelledOrTimeout');
   const work=Promise.resolve().then(()=>{if(controller.signal.aborted)fail('documentCancelledOrTimeout');return fn();});pending=work;
   let stop;try{return await Promise.race([work,new Promise((_,reject)=>{stop=()=>{abandoned=true;reject(Error('documentCancelledOrTimeout'));};controller.signal.addEventListener('abort',stop,{once:true});timer=setTimeout(abort,Math.min(ms,Math.max(1,h.expires-clock())));})]);}
   finally{clearTimeout(timer);controller.signal.removeEventListener('abort',stop);}
  }
  try{
   const result=await bounded(()=>retrieve(h.url,{policy:p,explicit:true,signal:controller.signal}),p.timeoutMs);
   if(signal?.aborted||clock()>=h.expires)fail('documentUnavailable');
   principal(owner,requestId);
   if(!result||result.kind!=='quarantined-external-document'||result.mime!==(h.kind==='pdf'?'application/pdf':'image/jpeg'))fail('documentInvalid');
   checkEnvelope(result.bytes,{mime:result.mime,maxBytes:p.maxBytes});
   const data=Uint8Array.from(result.bytes),sha256=createHash('sha256').update(data).digest('hex');
   if(sha256!==result.sha256||await bounded(()=>inspect({mime:result.mime,bytes:Uint8Array.from(data),sha256,signal:controller.signal}),inspectionMs)!==true)fail('documentInspection');
   if(signal?.aborted||clock()>=h.expires)fail('documentUnavailable');principal(owner,requestId);
   // Inspection is a synthetic seam, not a production safety claim. Attachment only.
   return {kind:'synthetic-attachment',mime:result.mime,bytes:data,sha256,headers:{'Content-Type':result.mime,'Content-Disposition':'attachment; filename="fenton-document.'+h.kind+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer'}};
  }finally{signal?.removeEventListener('abort',abort);controller.abort();handles.delete(id);if(abandoned&&pending){pending.then(()=>{inFlightBytes-=p.maxBytes;},()=>{inFlightBytes-=p.maxBytes;});}else inFlightBytes-=p.maxBytes;}
 }
 function revoke(owner,requestId){token(owner);token(requestId);for(const [id,h] of handles)if(h.owner===owner&&h.requestId===requestId){h.expires=0;h.controller?.abort();if(h.state!=='loading')handles.delete(id);}}
 return Object.freeze({register,consume,revoke});
}
module.exports={createBroker};
