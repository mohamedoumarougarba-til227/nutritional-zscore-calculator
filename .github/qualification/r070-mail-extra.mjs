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
for(const lang of ['fr','en','ar']){
 try{
  const email='security-'+randomUUID()+'@example.com',password='T!'+randomBytes(24).toString('hex');
  await http('signup',{email,password,data:{language:lang}});
  const first=await receive(email,'01-confirm-signup.html',lang,'code');assert.equal(first.length,8);
  await sleep(1200);await http('resend',{type:'signup',email});
  const next=await receive(email,'01-confirm-signup.html',lang,'code');
  if(first!==next){let rejected=false;try{await http('verify',{email,token:first,type:'email'});}catch{rejected=true;}assert(rejected,'superseded confirmation accepted');}
  const confirmed=await http('verify',{email,token:next,type:'email'});assert(confirmed.access_token);console.log('PASS exact subject, locale and resend '+lang);
  await sleep(1200);await http('reauthenticate',undefined,confirmed.access_token,'GET');
  const nonce=await receive(email,'03-reauthentication.html',lang,'code');assert([6,8].includes(nonce.length));console.log('PASS reauthentication mail '+lang+' length '+nonce.length);
  const password2='T!'+randomBytes(24).toString('hex');await http('user',{password:password2,nonce},confirmed.access_token,'PUT');await receive(email,'07-password-changed.html',lang);console.log('PASS password-change notice '+lang);
  const login=await http('token?grant_type=password',{email,password:password2});const f=await http('factors',{factor_type:'totp',friendly_name:'Synthetic'},login.access_token);
  if(Date.now()%30000>25000)await sleep(6000);
  const challenge=await http('factors/'+f.id+'/challenge',{},login.access_token);
  const upgraded=await http('factors/'+f.id+'/verify',{challenge_id:challenge.id,code:totp(f.totp.secret)},login.access_token);
  assert(upgraded.access_token);await receive(email,'09-mfa-added.html',lang);console.log('PASS MFA added notice '+lang);
  await http('factors/'+f.id,undefined,upgraded.access_token,'DELETE');await receive(email,'10-mfa-removed.html',lang);console.log('PASS provider MFA removed notice '+lang+' (not application UI)');
 }catch(e){failed++;console.log('FAIL '+lang+' '+String(e.message).slice(0,180));}
}
console.log('RESULT Q9 supplementary exact subjects and security events failures '+failed);if(failed)process.exitCode=1;
