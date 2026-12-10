'use strict';
const {createHash}=require('node:crypto'),{fail,keys}=require('./contract.cjs'),{validateEnvelope}=require('./archive-contract.cjs');
const LIMIT=8*1024*1024;
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
function checked(envelope,verify){
  const e=validateEnvelope(envelope);
  // Future trusted receipt verification is mandatory, not a user-controlled boolean
  // or a claim in the payload. No production verifier currently exists.
  if(typeof verify!=='function'||verify(e)!==true)fail('archiveUnverified');
  return e;
}
function encode(envelope,{verify}={}){
  const e=checked(envelope,verify),payload=JSON.stringify(e);
  if(Buffer.byteLength(payload,'utf8')>LIMIT)fail('archiveSize');
  return JSON.stringify({format:'fenton-local-candidate-v1',sha256:hash(payload),payload});
}
function decode(text,{verify}={}){
  if(typeof text!=='string'||Buffer.byteLength(text,'utf8')>2*LIMIT+1024)fail('archiveSize');
  let x;try{x=JSON.parse(text);}catch(_){fail('archiveParse');}
  keys(x,['format','sha256','payload']);
  if(x.format!=='fenton-local-candidate-v1'||typeof x.payload!=='string'||Buffer.byteLength(x.payload,'utf8')>LIMIT||hash(x.payload)!==x.sha256)fail('archiveIntegrity');
  let e;try{e=JSON.parse(x.payload);}catch(_){fail('archiveParse');}
  return checked(e,verify);
}
// Independent candidate codec only; plaintext, not a clinical backup format.
// Digest detects accidental corruption, not adversarial tampering. No storage calls.
module.exports={encode,decode};
