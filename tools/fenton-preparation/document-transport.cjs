'use strict';
const https=require('node:https'),dns=require('node:dns/promises'),net=require('node:net'),tls=require('node:tls');
const {createHash}=require('node:crypto');
const {fail}=require('./contract.cjs'),{documentURL,checkEnvelope}=require('./documents.cjs');
const blocked=new net.BlockList();
for(const [addr,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]])blocked.addSubnet(addr,bits,'ipv4');
function publicIPv4(ip){return typeof ip==='string'&&net.isIP(ip)===4&&!blocked.check(ip,'ipv4');}
function aborted(signal){if(signal.aborted)fail('documentCancelledOrTimeout');}
function bounded(promise,signal){
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(Error('documentCancelledOrTimeout'));return;}
    const stop=()=>reject(Error('documentCancelledOrTimeout'));
    signal.addEventListener('abort',stop,{once:true});
    Promise.resolve(promise).then(resolve,reject).finally(()=>signal.removeEventListener('abort',stop));
  });
}
// Direct TLS to checked address, with original host used for SNI and certificate checks.
// No cookie, Authorization, redirect handling, proxy, shared connection pool or URL logging.
function direct({host,address,path,signal}){
  return new Promise((resolve,reject)=>{
    const request=https.request({hostname:address,port:443,servername:host,path,method:'GET',agent:false,
      rejectUnauthorized:true,minVersion:'TLSv1.2',checkServerIdentity:(_name,cert)=>tls.checkServerIdentity(host,cert),
      signal,headers:{Host:host,Accept:'application/pdf, image/jpeg','Accept-Encoding':'identity','Cache-Control':'no-store'}},response=>{
        if(response.socket.remoteAddress!==address){response.destroy();reject(Error('documentPeer'));return;}
        resolve({status:response.statusCode,headers:response.headers,body:response,close:()=>response.destroy()});
      });
    request.on('error',()=>reject(Error('documentTransport')));request.end();
  });
}
// No route or configured provider. A reviewed host/prefix and explicit authorization
// are mandatory at the future trusted server boundary. Synthetic tests inject all I/O.
async function retrieve(raw,{policy,explicit=false,signal,resolveHost=host=>dns.lookup(host,{all:true,family:4}),open=direct}={}){
  if(explicit!==true)fail('documentDisabled');
  const {host,pathPrefix,maxBytes,timeoutMs}=policy||{};
  if(!Number.isSafeInteger(maxBytes)||maxBytes<5||maxBytes>16*1024*1024||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>60000)fail('documentPolicy');
  documentURL(raw,{host,pathPrefix});
  const path=raw.slice(('https://'+host).length),mime=/\.pdf$/i.test(path)?'application/pdf':'image/jpeg';
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
  const cancel=()=>controller.abort();if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});
  const deadline=controller.signal;let response;
  try{
    aborted(deadline);
    const records=await bounded(resolveHost(host),deadline);
    if(!Array.isArray(records)||!records.length||records.length>16||records.some(r=>r.family!==4||!publicIPv4(r.address)))fail('documentDNS');
    const address=records[0].address;
    const opening=Promise.resolve(open({host,address,path,signal:deadline}));
    opening.then(r=>{if(deadline.aborted)try{r?.close?.();}catch(_){}},()=>{});
    response=await bounded(opening,deadline);aborted(deadline);
    if(!response||response.status!==200||typeof response.close!=='function')fail('documentHTTP');
    const h=response.headers||{};
    if(h['content-type']!==mime||h['content-encoding']!==undefined&&h['content-encoding']!=='identity'||h.location!==undefined)fail('documentType');
    const length=h['content-length'];
    if(length!==undefined&&(typeof length!=='string'||!/^[0-9]{1,8}$/.test(length)||Number(length)>maxBytes||Number(length)<5))fail('documentSize');
    const iterator=response.body?.[Symbol.asyncIterator]?.();if(!iterator)fail('documentTransport');
    let size=0;const chunks=[];
    for(;;){
      const step=await bounded(iterator.next(),deadline);if(step.done)break;
      const chunk=step.value;if(!(chunk instanceof Uint8Array)||!chunk.length)fail('documentTransport');
      size+=chunk.length;if(size>maxBytes)fail('documentSize');chunks.push(Buffer.from(chunk));
    }
    aborted(deadline);if(length!==undefined&&size!==Number(length))fail('documentSize');
    const bytes=Buffer.concat(chunks,size);checkEnvelope(bytes,{mime,maxBytes});
    // Quarantine only. Header sniff and digest do not prove safe PDF/JPEG content.
    return {kind:'quarantined-external-document',mime,bytes,sha256:createHash('sha256').update(bytes).digest('hex')};
  }catch(e){
    const code=e?.code||e?.message;
    if(typeof code==='string'&&/^document(?:CancelledOrTimeout|DNS|Peer|HTTP|Type|Size|Transport|Signature)$/.test(code))fail(code);
    fail('documentTransport');
  }finally{
    clearTimeout(timer);signal?.removeEventListener('abort',cancel);try{response?.close?.();}catch(_){}
  }
}
module.exports={publicIPv4,retrieve};
