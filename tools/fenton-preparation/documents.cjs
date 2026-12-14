'use strict';
const {fail}=require('./contract.cjs');
// No fetch in this candidate. The official exact host and path policy must be supplied later.
// This checks the URL string before a future hardened transport additionally pins DNS/IP,
// prohibits redirects and applies deadlines, byte limits and content inspection.
function documentURL(raw,{host,pathPrefix}={}){
  if(typeof host!=='string'||!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host)||typeof pathPrefix!=='string'||!/^\/(?:[A-Za-z0-9_-]+\/)+$/.test(pathPrefix))fail('documentPolicy');
  if(typeof raw!=='string'||raw.length>2048||!raw.startsWith('https://'+host+pathPrefix))fail('documentURL');
  const suffix=raw.slice(('https://'+host+pathPrefix).length);
  if(!/^[A-Za-z0-9_-]+\.(?:jpg|jpeg|pdf)$/i.test(suffix))fail('documentURL');
  return raw;
}
function checkEnvelope(bytes,{mime,maxBytes}={}){
  if(!(bytes instanceof Uint8Array)||!Number.isSafeInteger(maxBytes)||maxBytes<1||bytes.length>maxBytes||bytes.length<5)fail('documentSize');
  if(mime==='application/pdf'){
    if(bytes[0]!==37||bytes[1]!==80||bytes[2]!==68||bytes[3]!==70||bytes[4]!==45)fail('documentSignature');
  }else if(mime==='image/jpeg'){
    if(bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)fail('documentSignature');
  }else fail('documentType');
  // Header/trailer sniff only: NOT a malware scan, PDF safety proof or image decode.
  return {mime,bytes:bytes.length};
}
module.exports={documentURL,checkEnvelope};
