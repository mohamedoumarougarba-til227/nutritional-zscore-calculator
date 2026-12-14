'use strict';
const {EncryptedBackup}=require('../../src/js/services/encrypted-backup.js');
const {validateEnvelope}=require('./archive-contract.cjs'),{canonical}=require('./receipt-web.cjs'),{keys,fail}=require('./contract.cjs');
const MAX=8*1024*1024,MAX_PACKETS=256;
// Test-only backup bundle; contains full signed packets and immutable visit associations.
// No automatic storage, no existing backup format changes. Local snapshot stays encrypted.
function check(raw,{verify,visitsForPacket}={}){
 keys(raw,['version','kind','packets']);
 if(raw.version!==1||raw.kind!=='fenton-packet-backup-candidate'||!Array.isArray(raw.packets)||!raw.packets.length||raw.packets.length>MAX_PACKETS||typeof verify!=='function'||typeof visitsForPacket!=='function')fail('packetBackup');
 const {resolve}=require('./visit-binding.cjs'); // Node-only legacy fixture path.
 const requests=new Set(),visits=new Set(),packets=[];
 for(const p of raw.packets){
  keys(p,['envelope','receipt','binding']);
  const envelope=validateEnvelope(p.envelope),id=envelope.input.requestId;
  if(requests.has(id))fail('packetBackupDuplicate');requests.add(id);
  const associations=resolve(envelope,p.receipt,p.binding,visitsForPacket(id),{verify});
  for(const a of associations){if(visits.has(a.visitId))fail('packetBackupDuplicate');visits.add(a.visitId);}
  packets.push({envelope,receipt:structuredClone(p.receipt),binding:structuredClone(p.binding)});
 }
 return {version:1,kind:'fenton-packet-backup-candidate',packets};
}
async function encrypt(raw,password,options={}){
 if(options.testOnly!==true)fail('packetBackupDisabled');
 const value=check(raw,options),blob=new Blob([canonical(value)]);
 if(blob.size>MAX)fail('packetBackupSize');
 return EncryptedBackup.encrypt(blob,password);
}
async function decrypt(file,password,options={}){
 if(options.testOnly!==true)fail('packetBackupDisabled');
 if(!(file instanceof Blob)||file.size>MAX+4096)fail('packetBackupSize');
 const blob=await EncryptedBackup.decrypt(file,password);
 if(blob.size>MAX)fail('packetBackupSize');
 let data;try{data=JSON.parse(await blob.text());}catch(_){fail('packetBackup');}
 return check(data,options);
}
// Version 2 is explicitly a synthetic portable fixture; never accepted by the
// legacy backup reader, normal history, or shared restore. A real origin authority
// and a trusted destination visit resolver must be chosen before public integration.
async function restorePortable(file,password,{testOnly=false,explicit=false,binding,visitsForPacket,targetPassword,vault}={}){
 if(testOnly!==true)fail('packetBackupDisabled');
 if(explicit!==true)fail('bindingConfirmation');
 if(typeof binding?.restore!=='function'||typeof binding?.verify!=='function'||typeof visitsForPacket!=='function'||typeof vault?.restoreAll!=='function')fail('restoreAuthority');
 if(!(file instanceof Blob)||file.size>MAX+4096)fail('packetBackupSize');
 const plain=await EncryptedBackup.decrypt(file,password);
 if(plain.size>MAX)fail('packetBackupSize');
 let raw;try{raw=JSON.parse(await plain.text());}catch(_){fail('packetBackup');}
 keys(raw,['version','kind','sourceScope','packets']);
 if(raw.version!==2||raw.kind!=='fenton-portable-backup-fixture'||!Array.isArray(raw.packets)||!raw.packets.length||raw.packets.length>MAX_PACKETS)fail('packetBackup');
 const requests=new Set(),visits=new Set(),prepared=[];
 for(const p of raw.packets){
  keys(p,['packet','originProof']);
  const id=validateEnvelope(p.packet.envelope).input.requestId;
  if(requests.has(id))fail('packetBackupDuplicate');requests.add(id);
  const current=structuredClone(await visitsForPacket(id));
  const restored=await binding.restore(p.packet,current,{sourceScope:raw.sourceScope,originProof:p.originProof,explicit:true});
  for(const a of restored.packet.binding.mapping){if(visits.has(a.visitId))fail('packetBackupDuplicate');visits.add(a.visitId);}
  prepared.push({id,restored,origin:{scope:raw.sourceScope,proof:p.originProof}});
 }
 const records=[];
 for(const p of prepared){
  const payload={version:1,kind:'fenton-restored-packet-fixture',...p.restored,origin:p.origin};
  const blob=new Blob([canonical(payload)]);
  if(blob.size>MAX)fail('packetBackupSize');
  records.push({id:p.id,blob:await EncryptedBackup.encrypt(blob,targetPassword)});
 }
 // Re-read trusted destination visits; verify again before the single additive
 // vault transaction. Consultation must still recheck trust after storage.
 for(const p of prepared){
  const current=structuredClone(await visitsForPacket(p.id));
  if(!await binding.verify(p.restored.packet,current,p.restored.seal))fail('restoreStale');
 }
 return vault.restoreAll(records,{explicit:true});
}
module.exports={check,encrypt,decrypt,restorePortable};
