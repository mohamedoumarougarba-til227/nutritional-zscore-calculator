import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
const status=JSON.parse(readFileSync(process.env.RUNNER_TEMP+'/zscore-status.json','utf8'));
const api=new URL(status.API_URL);assert(api.protocol==='http:'&&['localhost','127.0.0.1'].includes(api.hostname)&&api.port==='54321');
const db='supabase_db_zscore-r060-ci',edge='supabase_edge_runtime_zscore-r060-ci',vector='supabase_vector_zscore-r060-ci',analytics='supabase_analytics_zscore-r060-ci';
const run=(args,opts={})=>execFileSync('docker',args,{encoding:'utf8',timeout:15000,...opts}).trim();
for(const name of [db,edge,vector,analytics])assert.equal(run(['inspect','--format','{{.State.Running}}',name]),'true');
const sql=q=>run(['exec','-u','postgres',db,'psql','-U','supabase_admin','-d','_supabase','-XqAt','-v','ON_ERROR_STOP=1','-c',q]);
const quote=s=>"'"+String(s).replaceAll("'","''")+"'";
const marker='zscore-ci-log-'+randomUUID();
assert.equal(sql("select count(*) from pg_namespace where nspname='_analytics'"),'1');
const v=run(['exec',vector,'vector','--version']);console.log('VECTOR '+v.slice(0,100));
const state=run(['inspect','--format','{{.State.Health.Status}}',analytics]);assert.equal(state,'healthy');
function count(){
 const tables=sql("select format('%I.%I',table_schema,table_name) from information_schema.tables where table_schema='_analytics' and table_type='BASE TABLE' and (table_name like 'log_events_%' or table_name='logs' or table_name like '%_logs') order by 1").split('\n').filter(Boolean);
 let total=0,matched=0;
 for(const table of tables){
  assert(/^_analytics\.(?:"[A-Za-z0-9_-]+"|[a-z0-9_]+)$/.test(table),'unexpected catalogue table');
  const n=Number(sql("select count(*) from "+table+" t where strpos(to_jsonb(t)::text,"+quote(marker)+")>0"));
  if(n){matched++;total+=n;}
 }
 return {tables:tables.length,matched,total};
}
assert.equal(count().total,0);
run(['exec',edge,'sh','-c','printf "%s\\n" "$1" > /proc/1/fd/1','sh',marker]);
let log=run(['logs','--tail','100',edge],{stdio:['ignore','pipe','pipe']});
if(!log.includes(marker)){
 // A second independent signal traverses Postgres stderr and the normal Vector DB sink.
 run(['exec','-u','postgres',db,'psql','-U','supabase_admin','-d','postgres','-XqAt','-c',"DO $$ BEGIN RAISE LOG '"+marker+"'; END $$;"]);
}
const delay=ms=>new Promise(r=>setTimeout(r,ms));let result;
for(let i=0;i<30;i++){result=count();if(result.total>0)break;if(i%5===0)console.log('INGESTION poll '+JSON.stringify(result));await delay(2000);}
assert(result.total>0,'synthetic marker not found in persisted analytics log tables');
console.log('PASS persisted synthetic log ingestion via local container logs and Vector -> Logflare, matches='+result.total+' tables='+result.matched);
console.log('RESULT Q1 local analytics ingestion PASS (no hosted logs or clinical content)');
