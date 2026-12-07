import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID,randomBytes,createHmac} from 'node:crypto';
const s=JSON.parse(readFileSync(process.env.RUNNER_TEMP+'/zscore-status.json','utf8')),api=new URL(s.API_URL);
assert(['127.0.0.1','localhost'].includes(api.hostname)&&api.port==='54321'&&api.protocol==='http:');
const key=s.PUBLISHABLE_KEY;assert(key);
const subjects=Object.fromEntries(readFileSync('docs/maintenance/auth-email-templates/SUJETS.txt','utf8').trim().split(/\r?\n\r?\n/).map(b=>{const a=b.split(/\r?\n/);return [a[2],a[1]];}));assert.equal(Object.keys(subjects).length,13);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let failed=0;
async function http(path,body,token,method='POST'){const headers={apikey:key,'Content-Type':'application/json'};if(token)headers.Authorization='Bearer '+token;const r=await fetch(new URL('/auth/v1/'+path,api),{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(15000)});const data=await r.json().catch(()=>null);assert(r.ok,path.split('/')[0]+' HTTP '+r.status+' '+(data?.code??data?.error_code??''));return data;}
const seen=new Set();
async function receive(email,file,lang,kind='notice'){
 for(let i=0;i<60;i++){const list=await(await fetch('http://127.0.0.1:54324/api/v1/messages')).json();const m=list.messages?.find(x=>!seen.has(x.ID)&&x.To?.some(y=>y.Address===email)&&x.Subject===subjects[file]);if(m){
  seen.add(m.ID);const d=await(await fetch('http://127.0.0.1:54324/api/v1/message/'+encodeURIComponent(m.ID))).json();const html=String(d.HTML??'');assert(/Z-Score Niger/i.test(html)&&!html.includes('{{ .Token }}'),'template content');
  assert(html.includes('lang="'+lang+'"'),'unexpected locale '+file);assert(!/<img\b/i.test(html),'unexpected image in source rendered mail');
  if(kind==='code'){const tokens=[...new Set([...html.matchAll(/>\s*(\d{6,10})\s*</g)].map(x=>x[1]))];assert.equal(tokens.length,1,'OTP missing or ambiguous');return tokens[0];}
  assert(!/>\s*\d{6,10}\s*</.test(html),'unexpected numeric code in notice');return;
 }await sleep(500);}throw Error('expected Mailpit event absent '+file);}
function totp(secret){let acc=0,bits=0,bytes=[];for(const c of secret.toUpperCase().replace(/=+$/,'')){const n='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);assert(n>=0);acc=(acc<<5)|n;bits+=5;if(bits>=8){bits-=8;bytes.push((acc>>bits)&255);}}const ctr=Buffer.alloc(8);ctr.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=createHmac('sha1',Buffer.from(bytes)).update(ctr).digest(),o=h[19]&15;return String((h.readUInt32BE(o)&0x7fffffff)%1000000).padStart(6,'0');}

const admin=s.SERVICE_ROLE_KEY;assert(admin);
const pwd=()=> 'T!'+randomBytes(24).toString('hex');
const address=()=> 'synthetic-'+randomUUID()+'@example.com';
async function rejects(path,body,token,method){let rejected=false;try{await http(path,body,token,method);}catch(e){rejected=true;console.log('EXPECTED REFUSAL '+String(e.message).slice(0,100));}assert(rejected,'unexpected success '+path);}
async function run(label,fn){try{await fn();console.log('PASS '+label);}catch(e){failed++;console.log('FAIL '+label+' '+String(e.message).slice(0,180));}}
if(process.env.QUAL_SCOPE==='otp-expiry'){
 await run('real expired OTP and resend limit',async()=>{
  const email=address(),password=pwd();await http('signup',{email,password,data:{language:'fr'}});
  const first=await receive(email,'01-confirm-signup.html','fr','code');
  await rejects('resend',{type:'signup',email});
  await sleep(32000);await rejects('verify',{email,token:first,type:'email'});
  await http('resend',{type:'signup',email});const next=await receive(email,'01-confirm-signup.html','fr','code');
  const confirmed=await http('verify',{email,token:next,type:'email'});assert(confirmed.access_token);
  await rejects('verify',{email,token:next,type:'email'});
 });
}else{
 for(const lang of ['fr','en','ar']){
  await run('double email confirmation + change notification '+lang,async()=>{
   const email=address(),password=pwd(),newEmail=address();await http('signup',{email,password,data:{language:lang}});
   const token=await receive(email,'01-confirm-signup.html',lang,'code');
   const a=await http('verify',{email,token,type:'email'});assert(a.access_token);
   await sleep(1200);await http('user',{email:newEmail},a.access_token,'PUT');
   const oldCode=await receive(email,'05-change-email.html',lang,'code'),newCode=await receive(newEmail,'05-change-email.html',lang,'code');
   assert.notEqual(oldCode,newCode);
   await http('verify',{email,token:oldCode,type:'email_change'});
   const partial=await http('user',undefined,a.access_token,'GET');assert.equal(partial.email,email,'email changed before both confirmations');
   await http('verify',{email:newEmail,token:newCode,type:'email_change'});
   await receive(email,'08-email-changed.html',lang);
   const login=await http('token?grant_type=password',{email:newEmail,password});assert.equal(login.user.email,newEmail);assert.equal(login.user.id,a.user.id);
   await rejects('token?grant_type=password',{email,password});
   await sleep(1200);await http('otp',{email:newEmail,create_user:false});
   const magic=await receive(newEmail,'06-magic-link.html',lang,'code');
   const session=await http('verify',{email:newEmail,token:magic,type:'email'});assert.equal(session.user.id,a.user.id);
   await rejects('verify',{email:newEmail,token:magic,type:'email'});
  });
  await run('native invitation and one-time acceptance '+lang,async()=>{
   const email=address();const res=await fetch(new URL('/auth/v1/invite',api),{method:'POST',headers:{apikey:admin,Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:JSON.stringify({email,data:{language:lang}})});assert(res.ok,'native invite HTTP '+res.status);const invited=await res.json();
   const token=await receive(email,'04-invite-user.html',lang,'code');
   const accepted=await http('verify',{email,token,type:'invite'});assert.equal(accepted.user.id,invited.id);assert(accepted.access_token);
   await rejects('verify',{email,token,type:'invite'});
  });
 }
}
console.log('RESULT Q9 remaining provider events failures '+failed+' (not business invitations or UI)');if(failed)process.exitCode=1;
