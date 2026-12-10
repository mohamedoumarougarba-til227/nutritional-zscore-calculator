'use strict';
const {createHmac,randomBytes,timingSafeEqual}=require('node:crypto');
const {normalize,token,keys,fail}=require('./contract.cjs');
// No public issuance endpoint or deployed key. Trusted ingress supplies verified actor
// and network buckets; never trust user-provided forwarded headers or arbitrary actor IDs.
const PUBLIC_ENABLED=false;
const hmac=(key,s)=>createHmac('sha256',key).update(s).digest('hex');
function createAdmission({secret,reserve,finish,now=Date.now,random=()=>randomBytes(16).toString('hex'),ttlMs=120000,testOnly=false}={}){
 if(testOnly!==true)fail('fentonDisabled');
 if(!(secret instanceof Uint8Array)||secret.length!==32||typeof reserve!=='function'||typeof finish!=='function'||typeof now!=='function'||typeof random!=='function'||!Number.isSafeInteger(ttlMs)||ttlMs<1000||ttlMs>300000)fail('admissionConfiguration');
 const key=Buffer.from(secret);
 function context(c){
  keys(c,['actor','network','verified']);
  if(c.verified!==true||typeof c.actor!=='string'||!c.actor||c.actor.length>256||typeof c.network!=='string'||!c.network||c.network.length>256)fail('untrustedIngress');
  return {actor:hmac(key,'actor:'+c.actor),network:hmac(key,'network:'+c.network)};
 }
 function clock(){const t=now();if(!Number.isSafeInteger(t)||t<0||t>Number.MAX_SAFE_INTEGER-ttlMs)fail('clock');return t;}
 function issue(trustedContext){
  const c=context(trustedContext),id=token(random()),expires=clock()+ttlMs;
  const message=id+'.'+expires;
  return message+'.'+hmac(key,'ticket:'+message+':'+c.actor+':'+c.network);
 }
 async function admit(input,ticket,trustedContext){
  const req=normalize(input),c=context(trustedContext);
  if(typeof ticket!=='string'||ticket.length>120)fail('ticketInvalid');
  const parts=ticket.split('.');if(parts.length!==3||!/^([0-9]{1,16})$/.test(parts[1])||!/^[a-f0-9]{64}$/.test(parts[2]))fail('ticketInvalid');
  const [id,expiry,signature]=parts;token(id);
  const t=clock(),expires=Number(expiry);
  if(id!==req.requestId||!Number.isSafeInteger(expires)||expires<=t||expires-t>ttlMs)fail('ticketExpiredOrMismatch');
  const expected=hmac(key,'ticket:'+id+'.'+expiry+':'+c.actor+':'+c.network);
  if(!timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(signature,'hex')))fail('ticketInvalid');
  const rows=req.infants.reduce((n,i)=>n+i.observations.length,0);
  let status;try{status=await reserve({requestId:id,...c,rows});}catch(_){fail('quotaUnavailable');}
  if(status!=='reserved')fail(status==='duplicate'?'duplicateAdmission':'quotaDenied');
  let released=false;
  return Object.freeze({allowed:true,async release(outcome){
    if(released||!['settled','uncertain'].includes(outcome))fail('quotaReservation');
    // Never retry a failed commit acknowledgement. Reservation stays occupied or settled.
    released=true;let state;try{state=await finish({requestId:id,outcome});}catch(_){fail('quotaUnavailable');}
    if(state!=='finished')fail('quotaUnavailable');
  }});
 }
 return Object.freeze({issue,admit});
}
module.exports={PUBLIC_ENABLED,createAdmission};
