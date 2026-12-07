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
async function capture(sc,token){
  const first=await rpc('collab_begin_segmented_service_export',{...sc,request_key:randomUUID()},token);
  const frames=[first];let last=first;
  for(let i=1;i<=100;i++){
    last=await rpc('collab_next_segmented_service_export',{...sc,target_backup:first.backup_id,expected_sequence:i,previous_digest:last.digest},token);
    frames.push(last);if(last.kind==='manifest')return frames;
  }
  throw Error('export frame limit');
}
async function stage(sc,frames,token){
  let s=await rpc('collab_begin_segmented_service_restore',{...sc,request_key:randomUUID(),envelope:frames[0]},token);
  const sid=s.session_id;
  for(const envelope of frames.slice(1))s=await rpc('collab_append_segmented_service_restore',{...sc,target_session:sid,envelope},token);
  s=await rpc('collab_confirm_segmented_service_restore',{...sc,target_session:sid,manifest_digest:s.manifest_digest},token);
  let p=await rpc('collab_begin_segmented_restore_plan',{...sc,target_session:sid,request_key:randomUUID()},token);
  for(let i=0;p.phase!=='done'&&i<100;i++)p=await rpc('collab_next_segmented_restore_plan',{...sc,target_session:sid,target_plan:p.plan_id,expected_step:p.next_step,previous_digest:p.digest},token);
  assert.equal(p.phase,'done');return p;
}
const denied=[401,403],conflict=[409];
try{
  assert.equal(pg('select synthetic_enabled from zscore_private.clinical_gate'),'f');
  const owner=await account('owner'),member=await account('member'),outsider=await account('outsider');
  const orgArgs={org_name:'Synthetic CI org',profile_name:'Owner',request_key:randomUUID()};
  await rpc('collab_create_organization',orgArgs,owner.a1,denied);
  const org=await rpc('collab_create_organization',orgArgs,owner.token);
  assert.equal(await rpc('collab_create_organization',orgArgs,owner.token),org);
  const service=await rpc('collab_create_service',{target_org:org,service_name:'Synthetic service',request_key:randomUUID()},owner.token);
  const other=await rpc('collab_create_service',{target_org:org,service_name:'Other service',request_key:randomUUID()},owner.token);
  const sc={target_org:org,target_service:service};
  const token=owner.token;
  pass('AAL1 refusal, AAL2 organization idempotency and services');
  const inviteToken=randomBytes(32),invite=await rpc('collab_create_invitation',{...sc,recipient:member.email,requested_org_role:'member',requested_service_role:'contributor',digest_hex:createHash('sha256').update(inviteToken).digest('hex'),request_key:randomUUID()},token);
  const accept={invitation_id:invite,token_hex:inviteToken.toString('hex'),profile_name:'Synthetic member'};
  await rpc('collab_accept_invitation',accept,outsider.token,denied);
  assert.equal(await rpc('collab_accept_invitation',accept,member.token),org);
  pass('Invitation bound to verified recipient');
  await rpc('collab_change_service_member',{...sc,target_user:owner.id,new_role:'manager',new_status:'active',expected_revision:0,reason:'Synthetic fixture',request_key:randomUUID()},token);
  async function grant(user,permissions){
    const ctx=await rpc('collab_clinical_authorization_context',{...sc,target_user:user},token);
    return rpc('collab_set_clinical_authorization_checked',{...sc,target_user:user,permissions,expected_revision:Number(ctx.authorization_revision),expected_org_revision:Number(ctx.org_revision),expected_service_revision:Number(ctx.service_revision),reason:'Synthetic qualification',request_key:randomUUID()},token);
  }
  const all={read_own:true,read_all:true,contribute:true,review:true,export:true,restore:true};
  await grant(owner.id,all);
  await grant(member.id,{read_own:true,read_all:false,contribute:true,review:false,export:false,restore:false});
  const lotArgs={...sc,lot_name:'Synthetic lot',request_key:randomUUID()};
  await rpc('collab_create_shared_lot',lotArgs,token,denied);
  assert.equal(pg("update zscore_private.clinical_gate set synthetic_enabled=true where singleton returning synthetic_enabled"),'t');
  const lot=await rpc('collab_create_shared_lot',lotArgs,token);
  assert.equal(await rpc('collab_create_shared_lot',lotArgs,token),lot);
  await rpc('collab_create_shared_lot',{...lotArgs,target_service:other,request_key:randomUUID()},token,denied);
  await rpc('collab_create_shared_lot',lotArgs,outsider.token,denied);
  await rpc('collab_create_service_backup',sc,member.token,denied);
  pass('Closed gate, explicit rights, wrong service, outsider and backup refusal');
  const archive=await rpc('collab_create_service_backup',sc,token);
  const plan=await rpc('collab_inspect_service_backup',{...sc,ciphertext:archive.ciphertext,mac:archive.mac},token);
  const v1={...sc,ciphertext:archive.ciphertext,mac:archive.mac,expected_plan_digest:plan.plan_digest,safety_backup_id:archive.backup_id,request_key:randomUUID()};
  const v1receipt=await rpc('collab_restore_service_backup',v1,token);
  assert.deepEqual(await rpc('collab_restore_service_backup',v1,token),v1receipt);
  pass('V1 real HTTP backup and exact replay');
  const source=await stage(sc,await capture(sc,token),token),safety=await stage(sc,await capture(sc,token),token);
  const refs={...sc,target_session:source.session_id,target_plan:source.plan_id,expected_digest:source.digest,target_safety_session:safety.session_id,target_safety_plan:safety.plan_id,expected_safety_digest:safety.digest,request_key:randomUUID()};
  assert.equal(await rpc('collab_segmented_restore_terminal',{...refs,abandon:false},token),null);
  const abandoned=await rpc('collab_segmented_restore_terminal',{...refs,abandon:true},token);
  assert.equal(abandoned.format,'zscore-service-restore-abandoned');
  assert.deepEqual(await rpc('collab_segmented_restore_terminal',{...refs,abandon:false},token),abandoned);
  await rpc('collab_publish_segmented_restore',refs,token,conflict);
  await rpc('collab_restore_service_backup',{...v1,request_key:refs.request_key},token,conflict);
  const next={...refs,request_key:randomUUID()};
  const published=await rpc('collab_publish_segmented_restore',next,token);
  assert.deepEqual(await rpc('collab_segmented_restore_terminal',{...next,abandon:true},token),published);
  assert.deepEqual(await rpc('collab_publish_segmented_restore',next,token),published);
  pass('V2 real HTTP terminal abandonment, cross-version fence and publication replay');
  await http('/rest/v1/restore_terminal_outcomes',{token,headers:{'accept-profile':'zscore_private'},expected:[400,404,406],label:'private schema refusal'});
  const day=new Date().toISOString().slice(0,10),end=new Date(Date.now()+86400000).toISOString().slice(0,10);
  const overview=await rpc('collab_organization_management_overview',{target_org:org,from_date:day,to_date:end,after_id:null,page_size:25},token);
  assert.equal(overview.total_services,2);
  await rpc('collab_platform_management_overview',{},token,denied);
  pass('Management overview and platform isolation');
  const observation={schemaVersion:1,growthProfile:'who',ageMode:'months',measurementDate:'2026-11-01',ageYears:2,ageMonths:3,gender:'F',position:'H',oedema:'n',weight:12000,height:88,muac:130,careProtocol:'niger2025',maternalRisk:'n'};
  const memberToken=member.token,loc={...sc,target_lot:lot},created=[];
  for(let i=0;i<3;i++){
    const args={...loc,subject_key:randomUUID(),visit_key:randomUUID(),observation,request_key:randomUUID()};
    const c=await rpc('collab_create_shared_contribution',args,memberToken);
    assert.deepEqual(await rpc('collab_create_shared_contribution',args,memberToken),c);
    assert.equal(c.revision,1);
    const submit={...loc,target_contribution:c.id,operation:'submit',expected_revision:1,new_observation:null,reason:null,request_key:randomUUID()};
    const submitted=await rpc('collab_change_shared_contribution_in_lot',submit,memberToken);
    assert.deepEqual(await rpc('collab_change_shared_contribution_in_lot',submit,memberToken),submitted);
    created.push(c.id);
  }
  const d=new Date().toISOString().slice(0,10),feed={...sc,from_date:d,page_size:2,after_kind:null,after_object:null,after_revision:null};
  const reviewerFeed=await rpc('collab_service_notification_page',feed,token);
  assert.equal(reviewerFeed.pending_contributions,3);
  for(const id of created){
    const decide={...loc,target_contribution:id,operation:'validate',expected_revision:2,new_observation:null,reason:'Synthetic validation',request_key:randomUUID()};
    await rpc('collab_change_shared_contribution_in_lot',decide,memberToken,denied);
    const decision=await rpc('collab_change_shared_contribution_in_lot',decide,token);
    assert.deepEqual(await rpc('collab_change_shared_contribution_in_lot',decide,token),decision);
  }
  pass('Three contributions, exact replay, submit and independent validation');
  const filters={...sc,from_date:day,to_date:end,target_lot:null,target_member:null,current_status:null,event_action:null};
  const read=(args,who=token,expected=[200])=>rpc('collab_service_activity_detail',{...filters,...args},who,expected);
  const base=await read({});assert.equal(base.scope,'service');assert.equal(base.metrics.submissions,3);assert.equal(base.metrics.first_submissions,3);assert.equal(base.metrics.validations,3);assert.equal(base.days.length,1);assert.equal(base.days[0].submissions,3);
  const old=await rpc('collab_service_activity',{...sc,from_date:day,to_date:end,page_offset:0,page_size:25},token);
  for(const k of Object.keys(base.metrics))assert.equal(base.metrics[k],old[k]);
  const memberOnly=await read({target_member:member.id});assert.equal(memberOnly.metrics.submissions,3);assert.equal(memberOnly.metrics.validations,0);
  const ownerOnly=await read({target_member:owner.id,event_action:'validate',current_status:'validated',target_lot:lot});assert.equal(ownerOnly.metrics.validations,3);assert.equal(ownerOnly.metrics.submissions,0);
  assert.equal((await read({current_status:'submitted'})).metrics.submissions,0);
  assert.equal((await read({target_lot:randomUUID()})).metrics.submissions,0);
  const self=await read({},memberToken);assert.equal(self.scope,'self');assert.equal(self.metrics.submissions,3);assert.equal(self.metrics.validations,0);
  await read({target_member:owner.id},memberToken,denied);await read({},outsider.token,denied);await read({},owner.a1,denied);await read({target_service:other},token,denied);
  await read({event_action:'unknown'},token,[400]);await read({current_status:'draft'},token,[400]);
  const prior=new Date(Date.now()-86400000).toISOString().slice(0,10),trend=await read({from_date:prior});
  assert.equal(trend.days.length,2);assert.equal(trend.days[0].submissions,0);assert.equal(trend.days[1].submissions,3);
  pass('H25 exact trend and filters lot/actor/current status/action; zero days and scope boundaries');

  const page=await rpc('collab_service_notification_page',feed,memberToken);
  assert.equal(page.unread_count,3);assert.equal(page.items.length,2);assert.equal(page.truncated,true);
  const last=page.items.at(-1),first=page.items[0];
  const second=await rpc('collab_service_notification_page',{...feed,after_kind:last.kind,after_object:last.object_id,after_revision:last.revision},memberToken);
  assert.equal(second.items.length,1);assert.equal(new Set([...page.items,...second.items].map(x=>x.object_id)).size,3);
  const mark={...sc,event_kind:first.kind,event_object:first.object_id,event_revision:first.revision,mark_read:true};
  await rpc('collab_set_service_notification_read',mark,memberToken);
  await rpc('collab_set_service_notification_read',mark,memberToken);
  await rpc('collab_set_service_notification_preference',{...sc,only_unread:true},memberToken);
  const unread=await rpc('collab_service_notification_page',{...feed,page_size:50},memberToken);
  assert.equal(unread.unread_count,2);assert.equal(unread.only_unread,true);assert.equal(unread.items.length,2);
  assert.equal((await rpc('collab_service_notification_page',feed,token)).only_unread,false);
  await rpc('collab_service_notification_page',feed,outsider.token,denied);
  pass('Notifications paginated, exact read markers, preferences scoped by account');
  const uuid8=()=>{const u=randomUUID();return u.slice(0,14)+'8'+u.slice(15);};
  const transferArgs={...loc,items:[{subject_key:uuid8(),visit_key:uuid8(),observation},{subject_key:uuid8(),visit_key:uuid8(),observation}],request_key:randomUUID()};
  const transfer=await rpc('collab_submit_personal_transfer',transferArgs,memberToken);
  assert.equal(transfer.status,'pending');assert.deepEqual(await rpc('collab_submit_personal_transfer',transferArgs,memberToken),transfer);
  const review={...loc,target_transfer:transfer.id,accepted_ordinals:[2],reason:'Synthetic partial decision',request_key:randomUUID()};
  await rpc('collab_review_personal_transfer',review,memberToken,denied);
  const decision=await rpc('collab_review_personal_transfer',review,token);
  assert.equal(decision.status,'partial');assert.equal(decision.accepted_count,1);assert.equal(decision.refused_count,1);
  assert.deepEqual(await rpc('collab_review_personal_transfer',review,token),decision);
  pass('Personal transfer, independent partial decision and idempotency');
  await grant(member.id,{read_own:false,read_all:false,contribute:false,review:false,export:false,restore:false});
  await rpc('collab_create_shared_lot',{...lotArgs,request_key:randomUUID()},member.token,denied);
  await rpc('collab_service_activity_detail',filters,member.token,denied);
  const {result:fresh}=await http('/auth/v1/token?grant_type=refresh_token',{body:{refresh_token:owner.refresh}});
  assert.equal(claims(fresh.access_token).aal,'aal2');
  await http('/auth/v1/logout?scope=local',{method:'POST',token:fresh.access_token,expected:[200,204]});
  await rpc('collab_create_shared_lot',{...lotArgs,request_key:randomUUID()},fresh.access_token,denied);
  pass('Rights revocation, real JWT refresh and session revocation');
  console.log('RESULT '+passes+' named HTTP groups PASS');
}finally{
  pg('update zscore_private.clinical_gate set synthetic_enabled=false where singleton');
  assert.equal(pg('select synthetic_enabled from zscore_private.clinical_gate'),'f');
  console.log('Synthetic gate closed');
}
