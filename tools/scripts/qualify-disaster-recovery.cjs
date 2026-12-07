'use strict';
// SYNTHETIC LOCAL QUALIFICATION ONLY. Never point this at hosted Supabase,
// patient data or an existing target. Uses native PostgreSQL and GnuPG.
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
const {pipeline}=require('node:stream/promises');
const flags=['source-port','source-db','target-port','target-db','recipient','out'];
const usage='node tools/scripts/qualify-disaster-recovery.cjs --source-port 58331 --source-db zscore_qualification_source --target-port 58336 --target-db zscore_qualification_recovery --recipient FULL_GPG_FINGERPRINT --out PATH.gpg';
function options(argv){
    if(argv.length!==flags.length*2)throw Error('invalid arguments');
    const v={};
    for(let i=0;i<argv.length;i+=2){const k=argv[i].slice(2);if(!argv[i].startsWith('--')||!flags.includes(k)||Object.hasOwn(v,k)||!argv[i+1])throw Error('invalid arguments');v[k]=argv[i+1];}
    for(const k of ['source-port','target-port'])if(!/^\d{1,5}$/.test(v[k])||+v[k]<1024||+v[k]>65535)throw Error('invalid local port');
    for(const k of ['source-db','target-db'])if(!/^zscore_qualification_[a-z0-9_]{1,36}$/.test(v[k]))throw Error('only named synthetic qualification databases are allowed');
    if(v['source-port']===v['target-port']||v['source-db']===v['target-db'])throw Error('separate source and recovery cluster required');
    if(!/^(?:[0-9A-Fa-f]{40}|[0-9A-Fa-f]{64})$/.test(v.recipient))throw Error('full GPG fingerprint required');
    if(!/\.gpg$/i.test(v.out))throw Error('encrypted .gpg output required');
    return v;
}
function pgEnv(){
    const env={...process.env};
    for(const k of ['PGHOST','PGHOSTADDR','PGPORT','PGDATABASE','PGSERVICE','PGSERVICEFILE','PGOPTIONS','PGTARGETSESSIONATTRS','PGLOADBALANCEHOSTS','PGREQUIREPEER'])delete env[k];
    env.PGTZ='UTC';return env;
}
function pgArgs(o,which){return ['--host=127.0.0.1','--port='+o[which+'-port'],'--dbname='+o[which+'-db'],'--no-password'];}
function query(o,which,sql){
    const result=spawnSync('psql',[...pgArgs(o,which),'--no-psqlrc','--quiet','--tuples-only','--no-align','--set=ON_ERROR_STOP=1','-f','-'],{env:pgEnv(),input:sql+';\n',encoding:'utf8',maxBuffer:2*1024*1024,windowsHide:true});
    if(result.error||result.status!==0)throw Error(which+' SQL check failed (no SQL output printed)');
    return result.stdout.trim();
}
function jsonQuery(o,which,sql){return JSON.parse(query(o,which,sql));}
function confirmSource(o){
    const p=jsonQuery(o,'source',"select json_build_object('db',current_database(),'loopback',inet_server_addr()='127.0.0.1'::inet,'gate',(select synthetic_enabled from zscore_private.clinical_gate where singleton),'accounts',(select count(*) from auth.users),'contributions',(select count(*) from zscore_private.shared_contributions))");
    if(p.db!==o['source-db']||!p.loopback||p.gate!==true||p.accounts<1||p.contributions<1||p.accounts>1000||p.contributions>10000)throw Error('source is not the required small isolated synthetic fixture');
}
function confirmTarget(o){
    const p=jsonQuery(o,'target',"select json_build_object('db',current_database(),'loopback',inet_server_addr()='127.0.0.1'::inet,'objects',(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_toast%' and n.nspname not like 'pg_temp%'),'custom_schemas',(select count(*) from pg_namespace where nspname not in ('pg_catalog','information_schema','public') and nspname not like 'pg_toast%' and nspname not like 'pg_temp%'),'functions',(select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'))");
    if(p.db!==o['target-db']||!p.loopback||p.objects!==0||p.custom_schemas!==0||p.functions!==0)throw Error('recovery target must be a pristine disposable database');
}
function fingerprint(o,which){
    const tables=jsonQuery(o,which,"select coalesce(json_agg(json_build_array(n.nspname,c.relname) order by n.nspname,c.relname),'[]'::json) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname in ('auth','public','zscore_private','supabase_migrations')");
    const result={};
    for(const [schema,table] of tables){
        if(!/^[a-z_][a-z0-9_]*$/.test(schema)||!/^[a-z_][a-z0-9_]*$/.test(table))throw Error('unexpected synthetic fixture identifier');
        const name='"'+schema+'"."'+table+'"';
        const count=Number(query(o,which,'select count(*) from '+name));
        if(!Number.isSafeInteger(count)||count<0||count>20000)throw Error('fixture too large for this diagnostic (not an application limit)');
        const hash=query(o,which,"select encode(sha256(convert_to(coalesce(string_agg(to_jsonb(t)::text,E'\\n' order by to_jsonb(t)::text),''),'UTF8')),'hex') from "+name+" t");
        if(!/^[a-f0-9]{64}$/.test(hash))throw Error('invalid fixture fingerprint');
        result[schema+'.'+table]={count,hash};
    }
    for(const name of ['auth.users','public.collab_organizations','public.collab_services','zscore_private.service_backup_keys','zscore_private.shared_contributions','zscore_private.shared_contribution_events'])if(!result[name])throw Error('missing required fixture table');
    if(result['zscore_private.service_backup_keys'].count!==1)throw Error('missing service backup keys');
    return result;
}
function probe(o){
    // Only synthetic local ciphertext and its digest leave SQL; never key bytes.
    return jsonQuery(o,'source',"with s as (select organization_id o,service_id s from zscore_private.shared_contributions order by id limit 1), b as (select o,s,jsonb_build_object('format','zscore-service-backup','version',1,'backup_id',gen_random_uuid(),'organization_id',o,'service_id',s,'created_at',now(),'tables',zscore_private.service_backup_state(o,s)) body from s), c as (select b.*,extensions.pgp_sym_encrypt(body::text,encode(k.encryption_key,'hex'),'cipher-algo=aes256,compress-algo=0') cipher,k.mac_key from b cross join zscore_private.service_backup_keys k where k.singleton) select json_build_object('org',o,'service',s,'cipher',replace(encode(cipher,'base64'),chr(10),''),'mac',encode(extensions.hmac(cipher,mac_key,'sha256'),'hex'),'digest',encode(sha256(convert_to(body::text,'UTF8')),'hex')) from c");
}
function verifyProbe(o,p){
    const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,hex=/^[a-f0-9]{64}$/;
    if(!uuid.test(p.org)||!uuid.test(p.service)||!hex.test(p.mac)||!hex.test(p.digest)||! /^[A-Za-z0-9+/]+={0,2}$/.test(p.cipher)||p.cipher.length>1500000)throw Error('invalid synthetic archive probe');
    // All interpolated values validated; no credentials or keys in query.
    const value=query(o,'target',"select encode(sha256(convert_to(zscore_private.decode_service_backup('"+p.org+"'::uuid,'"+p.service+"'::uuid,'"+p.cipher+"','"+p.mac+"')::text,'UTF8')),'hex')");
    if(value!==p.digest)throw Error('pre-loss service archive cannot be authenticated/decrypted on recovery database');
}
function exited(child,label){
    return new Promise((resolve,reject)=>{
        child.once('error',()=>reject(Error(label+' failed to start')));
        child.once('close',code=>code===0?resolve():reject(Error(label+' failed: '+code)));
    });
}
async function pipeCommands(left,right,label){
    // Do not expose stdout/stderr; SQL data passes only through the pipe.
    const done=[exited(left,label+' source'),exited(right,label+' sink')];
    try{await Promise.all([...done,pipeline(left.stdout,right.stdin)]);}
    catch(e){left.kill();right.kill();await Promise.allSettled(done);throw Error(label+' failed');}
}
async function hashFile(file){
    const hash=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(file))hash.update(chunk);return hash.digest('hex');
}
async function exercise(o){
    confirmSource(o);confirmTarget(o);
    const before=fingerprint(o,'source'),challenge=probe(o);
    const output=path.resolve(o.out);
    // Create exclusive, encrypted output. Never overwrite an existing backup.
    const fd=fs.openSync(output,'wx',0o600);
    try{
        const dump=spawn('pg_dump',[...pgArgs(o,'source'),'--format=custom','--no-owner'],{env:pgEnv(),stdio:['ignore','pipe','ignore'],windowsHide:true});
        const encrypt=spawn('gpg',['--batch','--encrypt','--recipient',o.recipient],{stdio:['pipe',fd,'ignore'],windowsHide:true});
        await pipeCommands(dump,encrypt,'encrypted backup');
        fs.fsyncSync(fd);
    }finally{fs.closeSync(fd);}
    const encryptedHash=await hashFile(output);
    if(JSON.stringify(before)!==JSON.stringify(fingerprint(o,'source')))throw Error('source fixture changed during capture');
    const verify=spawn('gpg',['--batch','--decrypt',output],{stdio:['ignore','ignore','ignore'],windowsHide:true});
    await exited(verify,'encrypted integrity verification');
    if(await hashFile(output)!==encryptedHash)throw Error('encrypted file changed');
    confirmTarget(o);
    // A second authenticated decryption streams the custom dump directly
    // into a fresh local cluster. Never use --clean or --disable-triggers.
    const decrypt=spawn('gpg',['--batch','--decrypt',output],{stdio:['ignore','pipe','ignore'],windowsHide:true});
    const restore=spawn('pg_restore',[...pgArgs(o,'target'),'--format=custom','--exit-on-error','--single-transaction','--no-owner'],{env:pgEnv(),stdio:['pipe','ignore','ignore'],windowsHide:true});
    await pipeCommands(decrypt,restore,'isolated restore');
    if(await hashFile(output)!==encryptedHash)throw Error('encrypted file changed during restore');
    if(JSON.stringify(before)!==JSON.stringify(fingerprint(o,'target')))throw Error('restored fixture differs from original');
    verifyProbe(o,challenge);
    const privileges=jsonQuery(o,'target',"select json_build_object('anon',has_table_privilege('anon','zscore_private.service_backup_keys','SELECT'),'authenticated',has_table_privilege('authenticated','zscore_private.service_backup_keys','SELECT'),'service_role',has_table_privilege('service_role','zscore_private.service_backup_keys','SELECT'),'rls',(select relrowsecurity from pg_class where oid='zscore_private.service_backup_keys'::regclass))");
    if(privileges.anon||privileges.authenticated||privileges.service_role||!privileges.rls)throw Error('recovered key access boundary differs');
    return {status:'PASS',syntheticOnly:true,encryptedBytes:fs.statSync(output).size,encryptedSHA256:encryptedHash,tableCount:Object.keys(before).length,identityRows:before['auth.users'].count,keysAndIdentitiesMatch:true,preLossArchiveReadable:true,keyAccessDenied:true,sourcePreserved:true};
}
if(require.main===module){
    if(process.argv.includes('--help')){console.log(usage);process.exit(0);}
    (async()=>{try{console.log(JSON.stringify(await exercise(options(process.argv.slice(2))),null,2));}catch(e){console.error('FAIL: '+e.message+'; preserve the encrypted output and disposable target for inspection.');process.exitCode=1;}})();
}
module.exports={options,pgArgs,pgEnv};
