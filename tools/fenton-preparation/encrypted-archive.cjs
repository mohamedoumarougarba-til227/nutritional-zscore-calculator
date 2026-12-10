'use strict';
const {EncryptedBackup}=require('../../src/js/services/encrypted-backup.js');
const {encode,decode}=require('./archive-codec.cjs'),{fail}=require('./contract.cjs');
const MAX=17*1024*1024;
const prefix='FENTON-LOCAL-CANDIDATE-1\n';
// Reuse the application's authenticated encryption, not a new cryptographic protocol.
// Independent candidate archive: never imported through normal .zscore or workspace restore.
async function encrypt(envelope,password,{verify,testOnly=false}={}){
 if(testOnly!==true)fail('archiveDisabled');
 const payload=prefix+encode(envelope,{verify});
 const blob=new Blob([payload],{type:'application/octet-stream'});
 if(blob.size>MAX)fail('archiveSize');
 return EncryptedBackup.encrypt(blob,password);
}
async function decrypt(file,password,{verify,testOnly=false}={}){
 if(testOnly!==true)fail('archiveDisabled');
 if(!(file instanceof Blob)||file.size>MAX+4096)fail('archiveSize');
 const plain=await EncryptedBackup.decrypt(file,password);
 if(plain.size>MAX)fail('archiveSize');
 const s=await plain.text();if(!s.startsWith(prefix))fail('archiveVersion');
 return decode(s.slice(prefix.length),{verify});
}
module.exports={encrypt,decrypt};
