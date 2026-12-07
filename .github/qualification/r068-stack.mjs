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
await test('Pooler local transaction',async()=>{const v=execFileSync('psql',['-XAt','-v','ON_ERROR_STOP=1','-c','begin; select 42; commit;'],{encoding:'utf8',env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'54329',PGDATABASE:'postgres',PGUSER:'postgres',PGPASSWORD:'postgres'}});assert(v.split(/\s+/).includes('42'),'pooler result');});
console.log('RESULT Q1 preliminary component and API qualification failures '+failures);
if(failures)process.exitCode=1;
