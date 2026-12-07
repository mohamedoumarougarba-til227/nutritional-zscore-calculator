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

const denied=[401,403],observation={schemaVersion:1,growthProfile:'who',ageMode:'months',measurementDate:'2026-11-01',ageYears:2,ageMonths:3,gender:'F',position:'H',oedema:'n',weight:12000,height:88,muac:130,careProtocol:'niger2025',maternalRisk:'n'};
const all={read_own:true,read_all:true,contribute:true,review:true,export:true,restore:true};
const authorPerm={read_own:true,read_all:false,contribute:true,review:false,export:false,restore:false};
const noPerm={read_own:false,read_all:false,contribute:false,review:false,export:false,restore:false};
const groups=[];
const quote=s=>"'"+String(s).replaceAll("'","''")+"'";
async function grant(scope,user,permissions,token){
 const c=await rpc('collab_clinical_authorization_context',{...scope,target_user:user},token);
 return rpc('collab_set_clinical_authorization_checked',{...scope,target_user:user,permissions,expected_revision:Number(c.authorization_revision),expected_org_revision:Number(c.org_revision),expected_service_revision:Number(c.service_revision),reason:'Synthetic load qualification',request_key:randomUUID()},token);
}
async function configure(idx){
 const owner=await account('load-owner-'+idx),author=await account('load-author-'+idx);
 pg("select zscore_private.set_account_quota("+quote(owner.id)+"::uuid,1,40,0,'Synthetic capacity fixture',"+quote(randomUUID())+"::uuid)");
 const org=await rpc('collab_create_organization',{org_name:'Synthetic load organization '+idx,profile_name:'Owner',request_key:randomUUID()},owner.token);
 const services=[];
 for(let k=0;k<32;k++){
   const service=await rpc('collab_create_service',{target_org:org,service_name:'Synthetic service '+k,request_key:randomUUID()},owner.token);
   const sc={target_org:org,target_service:service};
   await rpc('collab_change_service_member',{...sc,target_user:owner.id,new_role:'manager',new_status:'active',expected_revision:0,reason:'Synthetic fixture',request_key:randomUUID()},owner.token);
   await grant(sc,owner.id,all,owner.token);
   if(k===0){
     const tok=randomBytes(32),inv=await rpc('collab_create_invitation',{...sc,recipient:author.email,requested_org_role:'member',requested_service_role:'contributor',digest_hex:createHash('sha256').update(tok).digest('hex'),request_key:randomUUID()},owner.token);
     assert.equal(await rpc('collab_accept_invitation',{invitation_id:inv,token_hex:tok.toString('hex'),profile_name:'Author'},author.token),org);
     await grant(sc,author.id,authorPerm,owner.token);
   }
   let lot;
   if(k<30){lot=await rpc('collab_create_shared_lot',{...sc,lot_name:'Synthetic load lot',request_key:randomUUID()},owner.token);}
   else{
     const attempt=await rpc('collab_create_shared_lot',{...sc,lot_name:'Synthetic rate check',request_key:randomUUID()},owner.token,[500]);
     assert.equal(attempt?.code,'54000');
     assert.equal(pg("select count(*) from zscore_private.shared_lots where service_id="+quote(service)+"::uuid"),'0');
     lot=pg("insert into zscore_private.shared_lots(organization_id,service_id,name,created_by,request_id,created_at) values("+quote(org)+"::uuid,"+quote(service)+"::uuid,'Synthetic historical lot',"+quote(owner.id)+"::uuid,gen_random_uuid(),now()-interval '2 hours') returning id");
     pass('Existing rate limit rejects excess lot; separate historical SQL fixture seeded');
   }
   services.push({...sc,target_lot:lot});
 }
 return {owner,author,org,services};
}
function seed(perService){
 const locs=groups.flatMap(g=>g.services.map(s=>[s.target_org,s.target_service,s.target_lot,g.owner.id]));
 const values=locs.map(x=>'('+x.map(v=>quote(v)+'::uuid').join(',')+')').join(',');
 const obs=quote(JSON.stringify(observation))+'::jsonb';
 const result=pg("with scopes(o,s,l,a) as (values "+values+"), ins as (insert into zscore_private.shared_contributions(organization_id,service_id,lot_id,subject_id,visit_id,created_by,created_at,updated_at,revision,status,observation) select o,s,l,gen_random_uuid(),gen_random_uuid(),a,date_trunc('day',now())-interval '1 day',date_trunc('day',now())-interval '1 day',2,'submitted',"+obs+" from scopes cross join generate_series(1,"+perService+") returning *), ev as (insert into zscore_private.shared_contribution_events(organization_id,service_id,contribution_id,actor_id,request_id,request_digest,revision,action,status,observation,created_at) select organization_id,service_id,id,created_by,gen_random_uuid(),repeat('0',64),v.rev,v.act,v.st,observation,created_at from ins cross join (values (1,'create','draft'),(2,'submit','submitted')) v(rev,act,st) returning 1) select count(*) from ev");
 assert.equal(Number(result),locs.length*perService*2,'seed event count');
 pg('analyze zscore_private.shared_contributions; analyze zscore_private.shared_contribution_events');
 console.log('SEED synthetic SQL fixture added '+locs.length*perService+' contributions; not API write throughput');
}
async function batch(label,concurrency,count,work){
 const start=performance.now(),lat=[],errors=[];let next=0;
 await Promise.all(Array.from({length:concurrency},async()=>{for(;;){const k=next++;if(k>=count)return;const t=performance.now();try{await work(k);}catch(e){errors.push(String(e.message).slice(0,120));}finally{lat.push(performance.now()-t);}}}));
 lat.sort((a,b)=>a-b);const quant=p=>+lat[Math.min(lat.length-1,Math.ceil(p*lat.length)-1)].toFixed(2);
 const seconds=(performance.now()-start)/1000;
 console.log('METRIC '+JSON.stringify({label,count,concurrency,seconds:+seconds.toFixed(3),throughput:+(count/seconds).toFixed(2),p50:quant(.50),p95:quant(.95),p99:quant(.99),errors:errors.length}));
 if(errors.length)throw Error(label+' workload error: '+errors[0]);
}
try{
 assert.equal(pg('select synthetic_enabled from zscore_private.clinical_gate'),'f');
 assert.equal(pg('select count(*) from auth.users'),'0');
 assert.equal(pg('update zscore_private.clinical_gate set synthetic_enabled=true where singleton returning synthetic_enabled'),'t');
 groups.push(await configure(1),await configure(2));
 assert.equal(pg('select count(*) from public.collab_services'),'64');
 const from=new Date(Date.now()-3*86400000).toISOString().slice(0,10),to=new Date(Date.now()+86400000).toISOString().slice(0,10);
 async function overview(g,expected){
   const v=await rpc('collab_organization_management_overview',{target_org:g.org,from_date:from,to_date:to,after_id:null,page_size:25},g.owner.token);
   assert.equal(v.total_services,32);assert.equal(v.accessible_services,32);assert.equal(v.metrics.contributions,expected);assert.equal(v.metrics.first_submissions,expected);
   return v;
 }
 for(const perService of [500,500]){
   seed(perService);
   const count=Number(pg('select count(*) from zscore_private.shared_contributions'));
   assert([32000,64000].includes(count));
   for(const g of groups){const v=await overview(g,count/2);const next=await rpc('collab_organization_management_overview',{target_org:g.org,from_date:from,to_date:to,after_id:v.rows.at(-1).service,page_size:25},g.owner.token);assert.deepEqual(next.metrics,v.metrics);assert.equal(v.rows.length+next.rows.length,32);}
   await rpc('collab_organization_management_overview',{target_org:groups[1].org,from_date:from,to_date:to,after_id:null,page_size:25},groups[0].owner.token,denied);
   for(const concurrency of [1,4,16])await batch('overview '+count,concurrency,concurrency*4,k=>overview(groups[k%2],count/2));
   console.log('DATABASE '+JSON.stringify({contributions:count,events:Number(pg('select count(*) from zscore_private.shared_contribution_events')),db_bytes:Number(pg('select pg_database_size(current_database())')),connections:Number(pg("select count(*) from pg_stat_activity where datname=current_database()")),waiting:Number(pg("select count(*) from pg_stat_activity where wait_event_type='Lock'"))}));
 }
 const contributions=[];
 await batch('concurrent real HTTP create and submit',16,100,async k=>{
   const g=groups[k%2],loc=g.services[0],args={...loc,subject_key:randomUUID(),visit_key:randomUUID(),observation,request_key:randomUUID()};
   const [one,two]=await Promise.all([rpc('collab_create_shared_contribution',args,g.author.token),rpc('collab_create_shared_contribution',args,g.author.token)]);assert.deepEqual(one,two);
   const submit={...loc,target_contribution:one.id,operation:'submit',expected_revision:1,new_observation:null,reason:null,request_key:randomUUID()};
   const [s1,s2]=await Promise.all([rpc('collab_change_shared_contribution_in_lot',submit,g.author.token),rpc('collab_change_shared_contribution_in_lot',submit,g.author.token)]);assert.deepEqual(s1,s2);
   contributions.push({g,loc,id:one.id});
 });
 assert.equal(new Set(contributions.map(x=>x.id)).size,100);
 assert.equal(pg('select count(*) from zscore_private.shared_contributions'),'64100');
 assert.equal(pg('select count(*) from zscore_private.shared_contribution_events'),'128200');
 await batch('independent concurrent validation',8,100,async k=>{
   const {g,loc,id}=contributions[k],args={...loc,target_contribution:id,operation:'validate',expected_revision:2,new_observation:null,reason:'Synthetic validation',request_key:randomUUID()};
   await rpc('collab_change_shared_contribution_in_lot',args,g.author.token,denied);
   const v=await rpc('collab_change_shared_contribution_in_lot',args,g.owner.token);assert.equal(v.status,'validated');
 });
 assert.equal(pg('select count(*) from zscore_private.shared_contribution_events'),'128300');
 assert.equal(pg("select count(*) from zscore_private.shared_contributions where status='validated'"),'100');
 for(const g of groups){
   const loc=g.services[0],sc={target_org:loc.target_org,target_service:loc.target_service};
   await grant(sc,g.author.id,noPerm,g.owner.token);
   await rpc('collab_create_shared_contribution',{...loc,subject_key:randomUUID(),visit_key:randomUUID(),observation,request_key:randomUUID()},g.author.token,denied);
   await http('/rest/v1/shared_contributions',{token:g.owner.token,headers:{'accept-profile':'zscore_private'},expected:[400,404,406],label:'private schema refusal'});
 }
 console.log('RESULT Q3/Q5 two organizations 64 services 64000 SQL seeded plus 100 real concurrent API contributions with exact replay and independent validation PASS');
}finally{pg('update zscore_private.clinical_gate set synthetic_enabled=false where singleton');assert.equal(pg('select synthetic_enabled from zscore_private.clinical_gate'),'f');}
