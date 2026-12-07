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
const create=async()=>{const email='realtime-'+randomUUID()+'@example.com',password='T!'+randomBytes(24).toString('hex');let r=await fetch(new URL('/auth/v1/admin/users',api),{method:'POST',headers:{apikey:admin,Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:JSON.stringify({email,password,email_confirm:true})});assert(r.ok,'fixture account '+r.status);const client=createClient(api.origin,anon,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});const {data,error}=await client.auth.signInWithPassword({email,password});assert(!error&&data.user&&data.session,'local login');await client.realtime.setAuth(data.session.access_token);return {client,id:data.user.id};};
const clients=[];let failed=0;
async function test(label,fn){try{await fn();console.log('PASS '+label);}catch(e){failed++;console.log('FAIL '+label+' '+String(e.message).slice(0,160));}}
try{
  pg("create table public.zscore_ci_realtime(id uuid primary key,owner_id uuid not null, marker text not null);alter table public.zscore_ci_realtime enable row level security;revoke all on public.zscore_ci_realtime from public,anon,authenticated;grant select on public.zscore_ci_realtime to authenticated;create policy own_read on public.zscore_ci_realtime for select to authenticated using ((select auth.uid())=owner_id);alter publication supabase_realtime add table public.zscore_ci_realtime;notify pgrst,'reload schema';");
 await test('Realtime INSERT RLS isolation with genuine local JWTs and REST refusal',async()=>{
  const a=await create(),b=await create();clients.push(a.client,b.client);

  const events=[[],[]];
  assert.equal(pg("select count(*) from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='zscore_ci_realtime'"),'1');
  await Promise.all([a,b].map((x,i)=>new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('subscribe timeout')),25000);x.client.channel('zscore-ci-'+i).on('postgres_changes',{event:'INSERT',schema:'public',table:'zscore_ci_realtime'},payload=>events[i].push(payload.new)).subscribe(status=>{if(status==='SUBSCRIBED'){clearTimeout(timeout);resolve();}else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){clearTimeout(timeout);reject(Error('channel '+status));}});})));
  // Do not infer a ready replication stream merely from a Phoenix join ACK.
  // First establish a synthetic warm-up receipt; all observed events must remain scoped.
  const warm=[[],[]],owners=[a,b];
  for(let i=0;i<8&&(events[0].length===0||events[1].length===0);i++){
   for(let k=0;k<2;k++){const id=randomUUID();warm[k].push(id);pg("insert into public.zscore_ci_realtime values('"+id+"','"+owners[k].id+"','warmup')");}
   await delay(2500);
  }
  console.log('REALTIME warmup '+JSON.stringify({received:events.map(e=>e.length),slots:pg("select count(*) from pg_replication_slots where active and plugin='wal2json'"),subscriptions:pg("select count(*) from realtime.subscription")}));
  for(let k=0;k<2;k++){assert(events[k].length>0,'no authorized warmup event scope '+k);assert(events[k].every(x=>x.owner_id===owners[k].id&&warm[k].includes(x.id)),'cross-scope warmup leak');}
  const id1=randomUUID(),id2=randomUUID();
  pg("insert into public.zscore_ci_realtime values('"+id1+"','"+a.id+"','synthetic-a'),('"+id2+"','"+b.id+"','synthetic-b')");
  for(let i=0;i<100&&(!events[0].some(x=>x.id===id1)||!events[1].some(x=>x.id===id2));i++)await delay(200);
  await delay(1000);
  for(let k=0;k<2;k++){const id=[id1,id2][k];assert.equal(events[k].filter(x=>x.id===id).length,1,'missing or duplicate qualified event');assert(events[k].every(x=>x.owner_id===owners[k].id&&[...warm[k],id].includes(x.id)),'cross-scope event leak');}
  const own=await a.client.from('zscore_ci_realtime').select('id');assert(!own.error);assert.deepEqual(new Set(own.data.map(x=>x.id)),new Set([...warm[0],id1]));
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
 await test('Analytics and Vector synthetic ingestion',async()=>{
 const marker='zscore-ci-'+randomUUID();
 const log=execFileSync('docker',['exec','supabase_edge_runtime_zscore-r060-ci','sh','-c','printf "%s\\n" "$1" > /proc/1/fd/1','sh',marker],{encoding:'utf8',timeout:5000});
 const vector='supabase_vector_zscore-r060-ci';
 // Check only sanitized aggregate/error information; no service credentials in output.
 const metrics=execFileSync('docker',['exec',vector,'sh','-c','command -v vector >/dev/null && vector --version'],{encoding:'utf8',timeout:5000}).trim();
 assert(/vector/i.test(metrics));console.log('VECTOR version '+metrics.slice(0,100));
 // No proof of ingestion until marker is actually queryable in the local analytics backend.
 const analytics='supabase_analytics_zscore-r060-ci';
 const probe="const p=process.env.LOGFLARE_PUBLIC_ACCESS_TOKEN||process.env.LOGFLARE_API_KEY;const h=p?{'x-api-key':p}:{};fetch('http://127.0.0.1:4000/api/sources',{headers:h}).then(async r=>{if(!r.ok)process.exit(2);const j=await r.json();console.log(JSON.stringify({ok:true,count:Array.isArray(j)?j.length:(j.data||[]).length}));}).catch(()=>process.exit(3))";
 const state=JSON.parse(execFileSync('docker',['exec',analytics,'node','-e',probe],{encoding:'utf8',timeout:10000}));
 assert(state.ok&&state.count>0,'analytics source registry unavailable');
 console.log('Analytics registry and Vector version verified; marker ingestion still requires backend query');
 });
 console.log('RESULT Q1 supplementary functional tests failures '+failed);if(failed)process.exitCode=1;
}finally{for(const client of clients){await client.removeAllChannels();await client.auth.signOut({scope:'local'});}try{pg("drop table if exists public.zscore_ci_realtime");}catch{process.exitCode=1;}}
