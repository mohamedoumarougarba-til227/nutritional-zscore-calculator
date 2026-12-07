import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID, randomBytes, createHash, createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const status=JSON.parse(readFileSync(process.env.RUNNER_TEMP+'/zscore-status.json','utf8'));
const api=new URL(status.API_URL);
assert(['127.0.0.1','localhost'].includes(api.hostname)&&api.port==='54321'&&api.protocol==='http:','local API required');
const key=status.ANON_KEY;
assert(typeof key==='string'&&key.length>20,'local anon key required');
const pg=(sql)=>execFileSync('psql',['-XqAt','-v','ON_ERROR_STOP=1','-c',sql],{encoding:'utf8',env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'54322',PGDATABASE:'postgres',PGUSER:'postgres',PGPASSWORD:'postgres'}}).trim();
const pause=ms=>new Promise(r=>setTimeout(r,ms));
let passes=0;
const pass=name=>{passes++;console.log('PASS '+name);};
async function http(path,{token=key,body,method=body===undefined?'GET':'POST',expected=[200],label=path.split('?')[0],headers={}}={}){
  const u=new URL(path,api);
  assert(u.origin===api.origin,'local endpoint required');
  const r=await fetch(u,{method,headers:{apikey:key,authorization:'Bearer '+token,'content-type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(30000)});
  const raw=await r.text();let result=null;
  try{result=raw?JSON.parse(raw):null;}catch{}
  assert(expected.includes(r.status),label+' HTTP '+r.status+' code '+(result?.code??result?.error_code??'none'));
  return {result,status:r.status};
}
const rpc=async(name,args,token,expected=[200])=>(await http('/rest/v1/rpc/'+name,{body:args,token,expected,label:name})).result;
const claims=token=>JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString());
function totp(secret){
  let bits=0,acc=0,bytes=[];
  for(const ch of secret.toUpperCase().replace(/=+$/,'')){const v='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(ch);assert(v>=0,'invalid TOTP secret');acc=(acc<<5)|v;bits+=5;if(bits>=8){bits-=8;bytes.push((acc>>bits)&255);}}
  const ctr=Buffer.alloc(8);ctr.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const h=createHmac('sha1',Buffer.from(bytes)).update(ctr).digest(),o=h[19]&15;
  return String((h.readUInt32BE(o)&0x7fffffff)%1000000).padStart(6,'0');
}
async function account(name){
  const email=name+'-'+randomUUID()+'@example.com',password='T!'+randomBytes(24).toString('hex');
  await http('/auth/v1/signup',{body:{email,password},expected:[200,201]});
  let link;
  for(let i=0;i<30&&!link;i++){
    const list=await (await fetch('http://127.0.0.1:54324/api/v1/messages',{signal:AbortSignal.timeout(5000)})).json();
    const m=list.messages?.find(x=>x.To?.some(y=>y.Address===email));
    if(m){
      const d=await (await fetch('http://127.0.0.1:54324/api/v1/message/'+encodeURIComponent(m.ID))).json();
      const body=String(d.Text??'')+' '+String(d.HTML??'');
      link=body.replaceAll('&amp;','&').match(/https?:\/\/[^\s"'<>]+\/auth\/v1\/verify\?[^\s"'<>]+/)?.[0];
    }
    if(!link)await pause(1000);
  }
  assert(link,'Mailpit confirmation missing');
  const u=new URL(link);assert(['localhost','127.0.0.1'].includes(u.hostname)&&u.protocol==='http:'&&u.port==='54321'&&u.pathname==='/auth/v1/verify','non-local confirmation refused');
  const r=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(10000)});
  assert([200,302,303,307].includes(r.status),'confirmation HTTP '+r.status);
  const {result:login}=await http('/auth/v1/token?grant_type=password',{body:{email,password}});
  assert(login.user.email_confirmed_at&&claims(login.access_token).aal==='aal1','real confirmed AAL1 required');
  const a1=login.access_token;
  const {result:f}=await http('/auth/v1/factors',{token:a1,body:{factor_type:'totp',friendly_name:'synthetic CI'},expected:[200,201]});
  assert(f.id&&f.totp?.secret,'TOTP enrolment failed');
  if(Date.now()%30000>25000)await pause(6000);
  const {result:c}=await http('/auth/v1/factors/'+f.id+'/challenge',{token:a1,body:{}});
  const {result:v}=await http('/auth/v1/factors/'+f.id+'/verify',{token:a1,body:{challenge_id:c.id,code:totp(f.totp.secret)}});
  assert(claims(v.access_token).aal==='aal2','real AAL2 required');
  assert.equal(pg("select count(*) from auth.sessions where id='"+claims(v.access_token).session_id+"'::uuid and aal::text='aal2'"),'1');
  pass('Mailpit signup confirmation, real password login and TOTP '+name);
  return {email,id:login.user.id,a1,token:v.access_token,refresh:v.refresh_token};
}

assert.equal(pg('select synthetic_enabled from zscore_private.clinical_gate'),'f');
const owner=await account('migration-owner');
const org=await rpc('collab_create_organization',{org_name:'Synthetic migration preservation',profile_name:'Synthetic owner',request_key:randomUUID()},owner.token);
const service=await rpc('collab_create_service',{target_org:org,service_name:'Synthetic retained service',request_key:randomUUID()},owner.token);
assert(org&&service);
assert.equal(pg('select count(*) from public.collab_organizations'),'1');assert.equal(pg('select count(*) from public.collab_services'),'1');
console.log('PASS pre-upgrade AAL2 synthetic organization/service created with gate closed');
