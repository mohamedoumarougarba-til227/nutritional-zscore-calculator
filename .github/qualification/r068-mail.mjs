import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID,randomBytes} from 'node:crypto';
const s=JSON.parse(readFileSync(process.env.RUNNER_TEMP+'/zscore-status.json','utf8'));
const api=new URL(s.API_URL);assert(['127.0.0.1','localhost'].includes(api.hostname)&&api.port==='54321'&&api.protocol==='http:');
const key=s.PUBLISHABLE_KEY;assert(key);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function http(path,body){let r=await fetch(new URL('/auth/v1/'+path,api),{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(15000)});return {ok:r.ok,status:r.status,data:await r.json().catch(()=>null)};}
const seen=new Set();
async function code(email){for(let i=0;i<40;i++){const r=await fetch('http://127.0.0.1:54324/api/v1/messages');const list=await r.json();const m=list.messages?.find(x=>!seen.has(x.ID)&&x.To?.some(y=>y.Address===email));if(m){seen.add(m.ID);const d=await (await fetch('http://127.0.0.1:54324/api/v1/message/'+encodeURIComponent(m.ID))).json();const html=String(d.HTML??'');assert(!html.includes('{{ .Token }}'),'unexpanded token');const matches=[...new Set([...html.matchAll(/>\s*(\d{8})\s*</g)].map(x=>x[1]))];assert.equal(matches.length,1,'template token missing or ambiguous');return {token:matches[0],html};}await sleep(500);}throw Error('Mailpit message missing');}
for(const lang of ['fr','en','ar']){
 const email='mail-'+randomUUID()+'@example.com',password='T!'+randomBytes(24).toString('hex');
 let r=await http('signup',{email,password,data:{language:lang}});assert(r.ok,'signup HTTP '+r.status);
 let msg=await code(email);assert(/Z-Score Niger/i.test(msg.html),'repository template branding missing');
 if(lang==='ar')assert(/dir=["']rtl["']/i.test(msg.html),'RTL template missing');
 const bad=(msg.token[0]==='9'?'8':'9')+msg.token.slice(1);
 r=await http('verify',{email,token:bad,type:'email'});assert(!r.ok,'incorrect OTP accepted');
 r=await http('verify',{email,token:msg.token,type:'email'});assert(r.ok&&r.data?.session!==null,'confirmation HTTP '+r.status);
 r=await http('verify',{email,token:msg.token,type:'email'});assert(!r.ok,'used OTP accepted');
 console.log('PASS actual repository confirmation template, incorrect code and replay refusal '+lang);
 await sleep(1100);
 r=await http('recover',{email});assert(r.ok,'recovery HTTP '+r.status);
 msg=await code(email);assert(/Z-Score Niger/i.test(msg.html),'recovery template branding missing');
 r=await http('verify',{email,token:msg.token,type:'recovery'});assert(r.ok&&r.data?.access_token,'recovery verification HTTP '+r.status);
 console.log('PASS actual repository recovery template and OTP '+lang);
}
console.log('RESULT Q9 confirmation/recovery FR EN AR PASS; other mail triggers not covered by this job');
