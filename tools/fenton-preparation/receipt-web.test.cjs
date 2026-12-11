'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto'),W=require('./receipt-web.cjs'),B=require('./binding-web.cjs'),{make}=require('./trust-fixture.cjs');
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const subtle=webcrypto.subtle,scope='a'.repeat(32);
function registry(){let cur;return {accept:async v=>{if(cur&&(cur.epoch>v.epoch||cur.epoch===v.epoch&&cur.fingerprint!==v.fingerprint))return false;cur={...v};return true;},current:async()=>cur};}
function setup(){const f=make(),r=registry();let t=5000;const makeVerifier=manifest=>W.createVerifier({manifest,rootKey:f.rootKey,subtle,registry:r,now:()=>t,testOnly:true});return {f,r,makeVerifier,time:n=>t=n};}
test('WebCrypto verifies Node Ed25519 receipt, preserves exact values, rejects altered result',async()=>{const {f,makeVerifier}=setup(),v=await makeVerifier(f.first),p=await v(f.packet.envelope,f.packet.receipt);assert.equal(p.envelope.result.rows[0].metrics.weightG.z,'-0.4150');const e=structuredClone(f.packet.envelope);e.result.rows[0].metrics.weightG.z='-0.415';assert.equal(await v(e,f.packet.receipt),null);assert.equal(await v(f.packet.envelope,f.receiptB),null);});
test('signed key rotation retains retired receipts, revocation and rollback invalidate old verifier',async()=>{const {f,makeVerifier}=setup(),old=await makeVerifier(f.first),v=await makeVerifier(f.rotate);assert.equal(await old(f.packet.envelope,f.packet.receipt),null);assert.ok(await v(f.packet.envelope,f.packet.receipt));assert.ok(await v(f.packet.envelope,f.receiptB));const newest=await makeVerifier(f.revoke);assert.equal(await newest(f.packet.envelope,f.packet.receipt),null);assert.ok(await newest(f.packet.envelope,f.receiptB));await assert.rejects(makeVerifier(f.first),/manifestRollback/);await assert.rejects(makeVerifier(f.equivocate),/manifestRollback/);});
test('manifest tamper, expiration and unknown root reject; verifier fails closed after expiry',async()=>{const {f,makeVerifier,time}=setup();await assert.rejects(makeVerifier({...f.first,epoch:5}),/manifestSignature/);await assert.rejects(makeVerifier(f.expired),/manifestInvalid/);const v=await makeVerifier(f.first);time(10000);assert.equal(await v(f.packet.envelope,f.packet.receipt),null);await assert.rejects(W.createVerifier({}),/receiptDisabled/);});
test('binding HMAC authenticates packet, scope, immutable mapping and current visit revision',async()=>{const {f,makeVerifier}=setup(),verifyReceipt=await makeVerifier(f.first),key=await subtle.generateKey({name:'HMAC',hash:'SHA-256',length:256},false,['sign','verify']),b=B.create({key,scope,verifyReceipt,authorizeBinding:()=>true,subtle,testOnly:true});await assert.rejects(b.seal(f.packet,f.visits),/bindingConfirmation/);const seal=await b.seal(f.packet,f.visits,{explicit:true});assert.ok(await b.verify(f.packet,f.visits,seal));const visits=structuredClone(f.visits);visits[0].revision++;assert.equal(await b.verify(f.packet,visits,seal),null);const p=structuredClone(f.packet);p.binding.mapping[0].fingerprint='0'.repeat(64);assert.equal(await b.verify(p,f.visits,seal),null);const other=B.create({key,scope:'b'.repeat(32),verifyReceipt,subtle,testOnly:true});assert.equal(await other.verify(f.packet,f.visits,seal),null);await assert.rejects(subtle.exportKey('raw',key));});
test('revocation invalidates previously authenticated local mapping',async()=>{const {f,makeVerifier}=setup(),verifyReceipt=await makeVerifier(f.first),key=await subtle.generateKey({name:'HMAC',hash:'SHA-256',length:256},false,['sign','verify']),b=B.create({key,scope,verifyReceipt,authorizeBinding:()=>true,subtle,testOnly:true});const s=await b.seal(f.packet,f.visits,{explicit:true});await makeVerifier(f.revoke);assert.equal(await b.verify(f.packet,f.visits,s),null);});

test('creating a new local seal requires trusted initial correlation, not just matching scientific values',async()=>{const {f,makeVerifier}=setup(),verifyReceipt=await makeVerifier(f.first),key=await subtle.generateKey({name:'HMAC',hash:'SHA-256',length:256},false,['sign','verify']);const b=B.create({key,scope,verifyReceipt,subtle,testOnly:true});await assert.rejects(b.seal(f.packet,f.visits,{explicit:true}),/bindingAuthorization/);const denied=B.create({key,scope,verifyReceipt,authorizeBinding:()=>false,subtle,testOnly:true});await assert.rejects(denied.seal(f.packet,f.visits,{explicit:true}),/bindingAuthorization/);});

test('detailed trust states distinguish unknown, expired, verified, revoked and corrupted',async()=>{
 const {f,makeVerifier,time,r}=setup(),v=await makeVerifier(f.first);
 assert.equal((await v.inspect(f.packet.envelope,f.packet.receipt)).state,'verified');
 assert.equal((await v.inspect(f.packet.envelope,f.receiptB)).state,'verification-unavailable');
 const bad=structuredClone(f.packet.envelope);bad.result.rows[0].metrics.weightG.z='-0.415';
 assert.equal((await v.inspect(bad,f.packet.receipt)).state,'integrity-compromised');
 const revoked=await makeVerifier(f.revoke);
 assert.equal((await v.inspect(f.packet.envelope,f.packet.receipt)).state,'verification-unavailable');
 assert.equal((await revoked.inspect(f.packet.envelope,f.packet.receipt)).state,'key-revoked');
 assert.equal((await revoked.inspect(bad,f.packet.receipt)).state,'integrity-compromised');
 time(10000);assert.equal((await revoked.inspect(f.packet.envelope,f.packet.receipt)).state,'trust-expired');
});
test('portable restore uses independently signed origin association and explicit target grant, not old HMAC',async()=>{
 const {generateKeyPairSync,sign,verify}=require('node:crypto'),{f,makeVerifier}=setup(),verifyReceipt=await makeVerifier(f.first);
 const sourceScope='a'.repeat(32),targetScope='b'.repeat(32),sourceKey=await subtle.generateKey({name:'HMAC',hash:'SHA-256',length:256},false,['sign','verify']),targetKey=await subtle.generateKey({name:'HMAC',hash:'SHA-256',length:256},false,['sign','verify']);
 const origin=B.create({key:sourceKey,scope:sourceScope,verifyReceipt,authorizeBinding:()=>true,subtle,testOnly:true});
 const seal=await origin.seal(f.packet,f.visits,{explicit:true});
 const source={version:1,scope:sourceScope,packetDigest:await W.digest(f.packet.envelope,subtle),binding:f.packet.binding};
 const authority=generateKeyPairSync('ed25519');
 const proof=sign(null,Buffer.from('FENTON-ORIGIN-FIXTURE\0'+W.canonical(source)),authority.privateKey).toString('base64url');
 const verifyOrigin=(body,s)=>verify(null,Buffer.from('FENTON-ORIGIN-FIXTURE\0'+W.canonical(body)),authority.publicKey,Buffer.from(s,'base64url'));
 let allowed=true;
 const authorizeRestore=({source:s,target:t})=>allowed&&W.canonical(s)===W.canonical(source)&&t.scope===targetScope&&t.packetDigest===s.packetDigest&&W.canonical(t.binding)===W.canonical(s.binding);
 const b=B.create({key:targetKey,scope:targetScope,verifyReceipt,verifyOrigin,authorizeRestore,subtle,testOnly:true});
 assert.equal((await b.inspect(f.packet,f.visits,seal)).state,'association-unverified');
 const opts={sourceScope,originProof:proof,explicit:true};
 await assert.rejects(b.restore(f.packet,f.visits,{...opts,explicit:false}),/bindingConfirmation/);
 await assert.rejects(b.restore(f.packet,f.visits,{...opts,sourceScope:'c'.repeat(32)}),/restoreOrigin/);
 allowed=false;await assert.rejects(b.restore(f.packet,f.visits,opts),/restoreAuthorization/);allowed=true;
 const changed=structuredClone(f.visits);changed[0].revision++;await assert.rejects(b.restore(f.packet,changed,opts),/visitBinding/);
 const remapped=structuredClone(f.packet),renamed=structuredClone(f.visits);
 remapped.binding.mapping[0].visitId='WRONG-VISIT';renamed[0].visitId='WRONG-VISIT';
 await assert.rejects(b.restore(remapped,renamed,opts),/restoreOrigin/);
 const result=await b.restore(f.packet,f.visits,opts);assert.equal(result.scope,targetScope);assert.ok(await b.verify(result.packet,f.visits,result.seal));
 assert.equal(await origin.verify(result.packet,f.visits,result.seal),null);
 await assert.rejects(subtle.exportKey('raw',targetKey));
 await makeVerifier(f.revoke);await assert.rejects(b.restore(f.packet,f.visits,opts),/receiptUnverified/);
});
test('portable encrypted bundle validates before a single vault restore and keeps fixture provenance',async()=>{
 const {EncryptedBackup}=require('../../src/js/services/encrypted-backup.js'),P=require('./packet-backup.cjs'),{f,makeVerifier}=setup(),verifyReceipt=await makeVerifier(f.first);
 const {generateKeyPairSync,sign,verify}=require('node:crypto'),authority=generateKeyPairSync('ed25519');
 const sourceScope='a'.repeat(32),targetScope='b'.repeat(32),key=await subtle.generateKey({name:'HMAC',hash:'SHA-256',length:256},false,['sign','verify']);
 const source={version:1,scope:sourceScope,packetDigest:await W.digest(f.packet.envelope,subtle),binding:f.packet.binding};
 const message=s=>Buffer.from('FENTON-ORIGIN-FIXTURE\0'+W.canonical(s));
 const originProof=sign(null,message(source),authority.privateKey).toString('base64url');
 const binding=B.create({key,scope:targetScope,verifyReceipt,verifyOrigin:(s,p)=>verify(null,message(s),authority.publicKey,Buffer.from(p,'base64url')),authorizeRestore:({source:s,target:t})=>W.canonical(s)===W.canonical(source)&&t.scope===targetScope&&W.canonical(t.binding)===W.canonical(s.binding),subtle,testOnly:true});
 const raw={version:2,kind:'fenton-portable-backup-fixture',sourceScope,packets:[{packet:f.packet,originProof}]};
 const password='synthetic-source-password',targetPassword='synthetic-target-password';
 const pack=x=>EncryptedBackup.encrypt(new Blob([JSON.stringify(x)]),password);
 let writes=0;const vault={restoreAll:async (records,{explicit})=>{assert.equal(explicit,true);writes++;return records;}};
 const opts={testOnly:true,explicit:true,binding,visitsForPacket:()=>f.visits,targetPassword,vault};
 const file=await pack(raw);
 await assert.rejects(P.restorePortable(file,password,{...opts,explicit:false}),/bindingConfirmation/);
 await assert.rejects(P.restorePortable(await pack({...raw,packets:[...raw.packets,...raw.packets]}),password,opts),/packetBackupDuplicate/);
 await assert.rejects(P.restorePortable(await pack({...raw,packets:[{packet:f.packet,originProof:'invalid'}]}),password,opts),/restoreOrigin/);
 assert.equal(writes,0);
 const rows=await P.restorePortable(file,password,opts);assert.equal(writes,1);assert.equal(rows.length,1);
 const restored=JSON.parse(await (await EncryptedBackup.decrypt(rows[0].blob,targetPassword)).text());
 assert.equal(restored.kind,'fenton-restored-packet-fixture');assert.equal(restored.scope,targetScope);
 assert.ok(await binding.verify(restored.packet,f.visits,restored.seal));
 assert.deepEqual(restored.origin,{scope:sourceScope,proof:originProof});
 let reads=0;await assert.rejects(P.restorePortable(file,password,{...opts,visitsForPacket:()=>{const v=structuredClone(f.visits);if(++reads>1)v[0].revision++;return v;}}),/restoreStale/);
 assert.equal(writes,1);
});

test('authenticated retained readback exports only an authorized current visit, never a new official receipt',async()=>{const {EncryptedBackup}=require('../../src/js/services/encrypted-backup.js'),E=require('./visit-export.cjs'),{f,makeVerifier}=setup(),verifyReceipt=await makeVerifier(f.first),key=await subtle.generateKey({name:'HMAC',hash:'SHA-256',length:256},false,['sign','verify']),binding=B.create({key,scope,verifyReceipt,authorizeBinding:()=>true,subtle,testOnly:true});const seal=await binding.seal(f.packet,f.visits,{explicit:true}),password='synthetic-retained-password',blob=await EncryptedBackup.encrypt(new Blob([JSON.stringify({kind:'fenton-retained-packet-fixture',packet:f.packet,seal})]),password),record=JSON.parse(await (await EncryptedBackup.decrypt(blob,password)).text());const options={binding,currentVisits:f.visits,authorize:v=>v==='SELECTED-VISIT',isCurrent:()=>true,testOnly:true,explicit:true};const p=await E.selectedAuthenticated(record,'SELECTED-VISIT',options);assert.equal(p.result.provenance.source,'simulated');assert.equal(p.result.rows[0].metrics.weightG.z,'-0.4150');const csv=await E.exportAuthenticatedCSV(record,'SELECTED-VISIT',options);assert.match(csv,/-0\.4150/);assert.doesNotMatch(csv,/1876\.543|9\.87654|OTHER-PRIVATE/);await assert.rejects(E.selectedAuthenticated(record,'OTHER-PRIVATE',options),/visitExportForbidden/);await assert.rejects(E.selectedAuthenticated(record,'SELECTED-VISIT',{...options,explicit:false}),/visitExportForbidden/);let checks=0;await assert.rejects(E.selectedAuthenticated(record,'SELECTED-VISIT',{...options,isCurrent:()=>++checks===1}),/staleVisit/);const changed=structuredClone(f.visits);changed[0].revision++;await assert.rejects(E.selectedAuthenticated(record,'SELECTED-VISIT',{...options,currentVisits:changed}),/visitExportBindingUnverified/);await makeVerifier(f.revoke);await assert.rejects(E.selectedAuthenticated(record,'SELECTED-VISIT',options),/visitExportBindingUnverified/);});
