import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const s=JSON.parse(readFileSync(process.env.RUNNER_TEMP+'/zscore-status.json','utf8'));
const api=new URL(s.API_URL);assert(['127.0.0.1','localhost'].includes(api.hostname)&&api.port==='54321'&&api.protocol==='http:');
const names=execFileSync('docker',['ps','--format','{{.Names}} {{.Image}}'],{encoding:'utf8'}).trim().split('\n');
const patterns={Realtime:/realtime/i,Storage:/storage-api/i,Edge:/edge-runtime/i,Analytics:/logflare/i,Vector:/vector/i,Pooler:/supavisor|pgbouncer/i,Studio:/studio/i,Meta:/postgres-meta/i,Imgproxy:/imgproxy/i};
let failures=0;
for(const [name,pattern] of Object.entries(patterns)){const entry=names.find(x=>pattern.test(x));if(!entry){console.log('FAIL component not running: '+name);failures++;continue;}const id=entry.split(' ')[0];const state=execFileSync('docker',['inspect','--format','{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}no-healthcheck{{end}}',id],{encoding:'utf8'}).trim();console.log('COMPONENT '+name+' '+state);if(!state.startsWith('running')||/unhealthy/.test(state))failures++;}
const admin=s.SERVICE_ROLE_KEY??s.SECRET_KEY,anon=s.ANON_KEY??s.PUBLISHABLE_KEY;assert(admin&&anon,'local keys unavailable');
async function request(path,{method='GET',body,auth=admin,type='application/json'}={}){
  assert(path.startsWith('/')&&!path.startsWith('//'));return fetch(new URL(path,api),{method,headers:{apikey:auth,Authorization:'Bearer '+auth,'Content-Type':type},body,redirect:'manual',signal:AbortSignal.timeout(15000)});
}
async function test(label,fn){try{await fn();console.log('PASS '+label);}catch(e){failures++;console.log('FAIL '+label+' '+String(e.message).slice(0,180));}}
await test('Storage private synthetic bucket upload/read/deny/delete',async()=>{
 const bucket='zscore-ci-private',object='proof.txt',payload='synthetic storage proof';
 let r=await request('/storage/v1/bucket',{method:'POST',body:JSON.stringify({id:bucket,name:bucket,public:false})});assert(r.ok,'bucket create status '+r.status);
 r=await request('/storage/v1/object/'+bucket+'/'+object,{method:'POST',body:payload,type:'text/plain'});assert(r.ok,'upload status '+r.status);
 r=await request('/storage/v1/object/authenticated/'+bucket+'/'+object);assert(r.ok&&await r.text()===payload,'authorized read mismatch');
 r=await request('/storage/v1/object/authenticated/'+bucket+'/'+object,{auth:anon});assert(!r.ok,'anonymous private read allowed');
 r=await request('/storage/v1/object/'+bucket,{method:'DELETE',body:JSON.stringify({prefixes:[object]})});assert(r.ok,'object deletion status '+r.status);
 r=await request('/storage/v1/bucket/'+bucket,{method:'DELETE'});assert(r.ok,'bucket deletion status '+r.status);
});
await test('Edge synthetic invocation',async()=>{let r=await request('/functions/v1/zscore-ci-ping',{auth:anon});assert(r.ok,'edge status '+r.status);assert.equal((await r.json()).synthetic,true);});
await test('Studio local HTTP availability',async()=>{const u=new URL(s.STUDIO_URL);assert(['127.0.0.1','localhost'].includes(u.hostname)&&u.protocol==='http:');const r=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(15000)});assert(r.status>=200&&r.status<400,'studio status '+r.status);});
await test('Pooler local transaction and rejection of unknown tenant',async()=>{
 const env={...process.env,PGHOST:'127.0.0.1',PGPORT:'54322',PGDATABASE:'_supabase',PGUSER:'postgres',PGPASSWORD:'postgres',PGCONNECT_TIMEOUT:'5'};
 const tenant=execFileSync('psql',['-XqAt','-v','ON_ERROR_STOP=1','-c','select external_id from _supavisor.tenants order by external_id limit 1'],{encoding:'utf8',env}).trim();
 assert(/^[a-zA-Z0-9_-]{1,100}$/.test(tenant),'local tenant metadata absent');
 const opts={encoding:'utf8',env:{...env,PGPORT:'54329',PGDATABASE:'postgres',PGUSER:'postgres.'+tenant}};
 const v=execFileSync('psql',['-XAt','-v','ON_ERROR_STOP=1','-c','begin; select 42; commit;'],opts);assert(v.split(/\s+/).includes('42'),'pooler result');
 let denied=false;try{execFileSync('psql',['-XAt','-c','select 1'],{...opts,stdio:'pipe',env:{...opts.env,PGUSER:'postgres.zscore_unknown_tenant'}});}catch{denied=true;}assert(denied,'unknown tenant accepted');
});
await test('Imgproxy authenticated image transform',async()=>{
 const bucket='zscore-ci-image',object='pixel.png';
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJxkAAAAASUVORK5CYII=','base64');
 let r=await request('/storage/v1/bucket',{method:'POST',body:JSON.stringify({id:bucket,name:bucket,public:false})});assert(r.ok,'bucket '+r.status);
 r=await request('/storage/v1/object/'+bucket+'/'+object,{method:'POST',body:png,type:'image/png'});assert(r.ok,'upload '+r.status);
 try{
  r=await request('/storage/v1/render/image/authenticated/'+bucket+'/'+object+'?width=16&height=16');assert(r.ok&&r.headers.get('content-type')?.startsWith('image/'),'transform '+r.status);
  assert((await r.arrayBuffer()).byteLength>0,'empty transform');
  r=await request('/storage/v1/render/image/authenticated/'+bucket+'/'+object+'?width=16&height=16',{auth:anon});assert(!r.ok,'private transform exposed');
 }finally{await request('/storage/v1/object/'+bucket,{method:'DELETE',body:JSON.stringify({prefixes:[object]})});await request('/storage/v1/bucket/'+bucket,{method:'DELETE'});}
});
console.log('RESULT Q1 preliminary component and API qualification failures '+failures);
if(failures)process.exitCode=1;
