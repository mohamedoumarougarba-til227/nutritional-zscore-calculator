import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {randomUUID,randomBytes} from 'node:crypto';
import {runInThisContext} from 'node:vm';
const {createClient}=runInThisContext(readFileSync('src/vendor/supabase/supabase-2.120.0.umd.js','utf8')+'\n;supabase;',{filename:'vendored-supabase.js'});
assert.equal(typeof createClient,'function');
const s=JSON.parse(readFileSync(process.env.RUNNER_TEMP+'/zscore-status.json','utf8')),api=new URL(s.API_URL);
assert(['127.0.0.1','localhost'].includes(api.hostname)&&api.port==='54321'&&api.protocol==='http:');
const admin=s.SERVICE_ROLE_KEY,anon=s.ANON_KEY;assert(admin&&anon);
const pg=sql=>execFileSync('psql',['-XqAt','-v','ON_ERROR_STOP=1','-c',sql],{encoding:'utf8',env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'54322',PGDATABASE:'postgres',PGUSER:'postgres',PGPASSWORD:'postgres'}}).trim();
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const create=async()=>{const email='realtime-'+randomUUID()+'@example.com',password='T!'+randomBytes(24).toString('hex');let r=await fetch(new URL('/auth/v1/admin/users',api),{method:'POST',headers:{apikey:admin,Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:JSON.stringify({email,password,email_confirm:true})});assert(r.ok,'fixture account '+r.status);const client=createClient(api.origin,anon,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});const {data,error}=await client.auth.signInWithPassword({email,password});assert(!error&&data.user&&data.session,'local login');return {client,id:data.user.id};};
const clients=[];let failed=0;
async function test(label,fn){try{await fn();console.log('PASS '+label);}catch(e){failed++;console.log('FAIL '+label+' '+String(e.message).slice(0,160));}}
try{
  pg("create table public.zscore_ci_realtime(id uuid primary key,owner_id uuid not null, marker text not null);alter table public.zscore_ci_realtime enable row level security;revoke all on public.zscore_ci_realtime from public,anon,authenticated;grant select on public.zscore_ci_realtime to authenticated;create policy own_read on public.zscore_ci_realtime for select to authenticated using ((select auth.uid())=owner_id);alter publication supabase_realtime add table public.zscore_ci_realtime;notify pgrst,'reload schema';");
 await test('Realtime INSERT RLS isolation with genuine local JWTs and REST refusal',async()=>{
  const a=await create(),b=await create();clients.push(a.client,b.client);

  const events=[[],[]];
  await Promise.all([a,b].map((x,i)=>new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('subscribe timeout')),25000);x.client.channel('zscore-ci-'+i).on('postgres_changes',{event:'INSERT',schema:'public',table:'zscore_ci_realtime'},payload=>events[i].push(payload.new)).subscribe(status=>{if(status==='SUBSCRIBED'){clearTimeout(timeout);resolve();}else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){clearTimeout(timeout);reject(Error('channel '+status));}});})));
  const id1=randomUUID(),id2=randomUUID();
  pg("insert into public.zscore_ci_realtime values('"+id1+"','"+a.id+"','synthetic-a'),('"+id2+"','"+b.id+"','synthetic-b')");
  for(let i=0;i<100&&(events[0].length<1||events[1].length<1);i++)await delay(200);
  await delay(1000);assert.deepEqual(events[0].map(x=>x.id),[id1]);assert.deepEqual(events[1].map(x=>x.id),[id2]);
  const own=await a.client.from('zscore_ci_realtime').select('id');assert(!own.error);assert.deepEqual(own.data,[{id:id1}]);
  const denied=await fetch(new URL('/rest/v1/zscore_ci_realtime?select=id',api),{headers:{apikey:anon,Authorization:'Bearer '+anon}});assert(!denied.ok,'anonymous SELECT allowed');
 });
 await test('Postgres Meta local catalogue endpoint',async()=>{
  const name='supabase_pg_meta_zscore-r060-ci';
  const code="fetch('http://127.0.0.1:'+(process.env.PG_META_PORT||'8080')+'/tables').then(async r=>{if(!r.ok)process.exit(1);const j=await r.json();if(!Array.isArray(j))process.exit(2);console.log(JSON.stringify({count:j.length,synthetic:j.some(x=>x.schema==='public'&&x.name==='zscore_ci_realtime')}));}).catch(()=>process.exit(3));";
  const result=JSON.parse(execFileSync('docker',['exec',name,'node','-e',code],{encoding:'utf8',timeout:20000}));assert(result.count>0&&result.synthetic,'catalogue fixture absent');
 });
 await test('Edge invalid credential rejected by gateway',async()=>{
  const r=await fetch(new URL('/functions/v1/zscore-ci-ping',api),{headers:{apikey:'invalid-synthetic-key',Authorization:'Bearer invalid-synthetic-token'}});assert([401,403].includes(r.status),'invalid credential status '+r.status);
 });
 console.log('RESULT Q1 supplementary functional tests failures '+failed);if(failed)process.exitCode=1;
}finally{for(const client of clients){await client.removeAllChannels();await client.auth.signOut({scope:'local'});}try{pg("drop table if exists public.zscore_ci_realtime");}catch{process.exitCode=1;}}
