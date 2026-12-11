'use strict';
const {generateKeyPairSync,sign}=require('node:crypto'),{createSigner,digest}=require('./receipt.cjs'),{canonical}=require('./receipt-web.cjs'),{fixture}=require('./visit-export-fixture.cjs');
// Only public keys, signed manifests, signed synthetic receipts and local fixture visits
// are returned to the browser. The ephemeral signing keys never enter its bundle.
function make(){
 const root=generateKeyPairSync('ed25519'),a=generateKeyPairSync('ed25519'),b=generateKeyPairSync('ed25519');
 const raw=k=>k.export({format:'jwk'}).x;
 const key=(kid,pair,status)=>({kid,raw:raw(pair.publicKey),notBefore:1000,notAfter:9000,status});
 function manifest(epoch,keys,expiresAt=10000){const body={version:1,epoch,issuedAt:2000,expiresAt,keys};return {...body,signature:sign(null,Buffer.from('ZSCORE-FENTON-KEYSET-V1\0'+canonical(body)),root.privateKey).toString('base64url')};}
 const f=fixture(),e=f.packet.envelope;
 const receiptA=createSigner({privateKey:a.privateKey,kid:'key-a',now:()=>3000,testOnly:true})(e);
 const receiptB=createSigner({privateKey:b.privateKey,kid:'key-b',now:()=>4000,testOnly:true})(e);
 const authority=generateKeyPairSync('ed25519'),origin={version:1,scope:'a'.repeat(32),packetDigest:digest(e),binding:f.packet.binding};
 const originProof=sign(null,Buffer.from('FENTON-ORIGIN-FIXTURE\0'+canonical(origin)),authority.privateKey).toString('base64url');
 return {origin,originProof,originKey:raw(authority.publicKey),rootKey:raw(root.publicKey),packet:{...f.packet,receipt:receiptA},visits:f.options.currentVisits,receiptB,first:manifest(1,[key('key-a',a,'active')]),rotate:manifest(2,[key('key-a',a,'retired'),key('key-b',b,'active')]),revoke:manifest(3,[key('key-a',a,'revoked'),key('key-b',b,'active')]),equivocate:manifest(3,[key('key-b',b,'active')]),expired:manifest(4,[key('key-b',b,'active')],4500)};
}
module.exports={make};
