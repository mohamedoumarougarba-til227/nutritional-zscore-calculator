'use strict';
const {randomBytes,createHash}=require('node:crypto');
const {fail,token,keys}=require('./contract.cjs'),{documentURL,checkEnvelope}=require('./documents.cjs');
// Ephemeral synthetic broker. No public endpoint, real provider URL, clinical storage or file write.
// Authoritative registration MUST be server-side after verified provider response, not user input.
function createBroker({testOnly=false,policy,authorize,retrieve,inspect,now=Date.now,random=()=>randomBytes(16).toString('hex'),ttlMs=60000,maxHandles=32,maxTotalBytes=16777216}={}){
 if(testOnly!==true)fail('documentDisabled');
 if(typeof authorize!=='function'||typeof retrieve!=='function'||typeof inspect!=='function'||typeof now!=='function'||typeof random!=='function'||!Number.isSafeInteger(ttlMs)||ttlMs<1000||ttlMs>3600000||!Number.isSafeInteger(maxHandles)||maxHandles<1||maxHandles>1000||!Number.isSafeInteger(maxTotalBytes)||maxTotalBytes<5||maxTotalBytes>67108864)fail('documentBrokerConfiguration');
 const p=Object.freeze({...policy});if(!Number.isSafeInteger(p.maxBytes)||p.maxBytes<5||p.maxBytes>maxTotalBytes)fail('documentBrokerConfiguration');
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
  try{
   const result=await retrieve(h.url,{policy:p,explicit:true,signal});
   if(signal?.aborted||clock()>=h.expires)fail('documentUnavailable');
   principal(owner,requestId);
   if(!result||result.kind!=='quarantined-external-document'||result.mime!==(h.kind==='pdf'?'application/pdf':'image/jpeg'))fail('documentInvalid');
   checkEnvelope(result.bytes,{mime:result.mime,maxBytes:p.maxBytes});
   const data=Uint8Array.from(result.bytes),sha256=createHash('sha256').update(data).digest('hex');
   if(sha256!==result.sha256||await inspect({mime:result.mime,bytes:Uint8Array.from(data),sha256})!==true)fail('documentInspection');
   if(signal?.aborted||clock()>=h.expires)fail('documentUnavailable');principal(owner,requestId);
   // Inspection is a synthetic seam, not a production safety claim. Attachment only.
   return {kind:'synthetic-attachment',mime:result.mime,bytes:data,sha256,headers:{'Content-Type':result.mime,'Content-Disposition':'attachment; filename="fenton-document.'+h.kind+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer'}};
  }finally{inFlightBytes-=p.maxBytes;handles.delete(id);}
 }
 function revoke(owner,requestId){token(owner);token(requestId);for(const [id,h] of handles)if(h.owner===owner&&h.requestId===requestId){h.expires=0;if(h.state!=='loading')handles.delete(id);}}
 return Object.freeze({register,consume,revoke});
}
module.exports={createBroker};
