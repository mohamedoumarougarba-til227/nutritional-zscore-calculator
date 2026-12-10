'use strict';
const {EncryptedBackup}=require('../../src/js/services/encrypted-backup.js');
const {validateEnvelope}=require('./archive-contract.cjs'),{resolve}=require('./visit-binding.cjs'),{canonical}=require('./receipt.cjs'),{keys,fail}=require('./contract.cjs');
const MAX=8*1024*1024,MAX_PACKETS=256;
// Test-only backup bundle; contains full signed packets and immutable visit associations.
// No automatic storage, no existing backup format changes. Local snapshot stays encrypted.
function check(raw,{verify,visitsForPacket}={}){
 keys(raw,['version','kind','packets']);
 if(raw.version!==1||raw.kind!=='fenton-packet-backup-candidate'||!Array.isArray(raw.packets)||!raw.packets.length||raw.packets.length>MAX_PACKETS||typeof verify!=='function'||typeof visitsForPacket!=='function')fail('packetBackup');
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
module.exports={check,encrypt,decrypt};
