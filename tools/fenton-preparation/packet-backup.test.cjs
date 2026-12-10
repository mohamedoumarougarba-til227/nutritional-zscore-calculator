'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{webcrypto,generateKeyPairSync}=require('node:crypto');
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const B=require('./packet-backup.cjs'),R=require('./receipt.cjs'),V=require('./visit-binding.cjs'),{prepareVisit}=require('./workspace-bridge.cjs'),{historyCandidate}=require('./results.cjs');
const fixture=()=>{
 const {privateKey,publicKey}=generateKeyPairSync('ed25519'),sign=R.createSigner({privateKey,kid:'fixture',testOnly:true}),verify=R.createVerifier({publicKeys:new Map([['fixture',publicKey]]),testOnly:true});
 let n=0,all=new Map(),packets=[];
 for(let k=1;k<=2;k++){
  const draft={growthProfile:'fenton',fentonConfirmed:true,fentonMode:'growth',ageMode:'pma',postmenstrualDays:'213',gender:'F',weight:'1350.00',name:'LOCAL-SYNTHETIC'};
  const input=prepareVisit(draft,{tokenFactory:()=> (++n).toString(16).padStart(32,'0')}),i=input.infants[0],o=i.observations[0];
  const envelope=historyCandidate(input,{version:1,requestId:input.requestId,rows:[{infantId:i.infantId,observationId:o.observationId,metrics:{weightG:{z:'-0.4150',percentile:'34'}}}]},{source:'official',referenceVersion:null,apiVersion:null,appVersion:'5.15.0'});
  const visits=[{visitId:'local-'+k,revision:1,draft}];all.set(input.requestId,visits);
  packets.push({envelope,receipt:sign(envelope),binding:V.bind(input,[{visitId:'local-'+k,revision:1,infantId:i.infantId,observationId:o.observationId}],visits)});
 }
 return {raw:{version:1,kind:'fenton-packet-backup-candidate',packets},options:{testOnly:true,verify,visitsForPacket:id=>all.get(id)},all};
};
test('full packet bundle encrypted with existing protocol and restored only after all receipts and visits verify',async()=>{const {raw,options}=fixture(),password='synthetic-backup-password';const b=await B.encrypt(raw,password,options);assert.equal((await b.text()).includes('local-1'),false);assert.deepEqual(await B.decrypt(b,password,options),raw);await assert.rejects(B.decrypt(b,'incorrect-password',options),/encryptedAuthenticationFailed/);const a=new Uint8Array(await b.arrayBuffer());a[a.length-1]^=1;await assert.rejects(B.decrypt(new Blob([a]),password,options),/encryptedAuthenticationFailed/);});
test('one stale or forged packet prevents entire bundle validation',()=>{const {raw,options,all}=fixture(),copy=structuredClone(raw);copy.packets[1].envelope.result.rows[0].metrics.weightG.z='-0.415';assert.throws(()=>B.check(copy,options),/receiptUnverified/);all.get(raw.packets[1].envelope.input.requestId)[0].revision=2;assert.throws(()=>B.check(raw,options),/visitBinding/);});
test('duplicate packets and missing verification refused; no public backup activation',async()=>{const {raw,options}=fixture();assert.throws(()=>B.check({...raw,packets:[raw.packets[0],raw.packets[0]]},options),/packetBackupDuplicate/);assert.throws(()=>B.check(raw,{}),/packetBackup/);await assert.rejects(B.encrypt(raw,'synthetic-backup-password'),/packetBackupDisabled/);});
