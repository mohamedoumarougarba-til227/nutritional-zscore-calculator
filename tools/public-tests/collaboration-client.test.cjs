'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {CollaborationClient,validatedRpc,projectSharedObservation}=require('../../src/js/services/collaboration-client.js');
const id='81000000-0000-4000-8000-000000000001',factor='81000000-0000-4000-8000-000000000002',challenge='81000000-0000-4000-8000-000000000003';
const ok=data=>({data,error:null});
function fixture({aal='aal1',confirmed=true,failLogout=false,signupSession=false,reuseVerifiedReads=false,readClock=()=>performance.now()}={}){
    const calls=[];let level=aal;const sdk={auth:{
        signUp:async p=>{calls.push(['signup',p]);return ok({session:signupSession?{}:null});},
        signInWithPassword:async p=>{calls.push(['signin',p]);return ok({});},
        getUser:async()=>ok({user:{id,email_confirmed_at:confirmed?'now':null,is_anonymous:false}}),
        verifyOtp:async p=>{calls.push(['otp',p]);return ok({});},
        resetPasswordForEmail:async e=>{calls.push(['recover',e]);return ok({});},
        updateUser:async p=>{calls.push(['update',p]);return ok({});},
        resend:async p=>{calls.push(['resend',p]);return ok({});},
        signOut:async p=>{calls.push(['logout',p]);return failLogout?{error:{message:'private details'}}:ok({});},
        stopAutoRefresh:()=>{},
        mfa:{getAuthenticatorAssuranceLevel:async()=>ok({currentLevel:level}),listFactors:async()=>ok({totp:[{id:factor,status:'verified',friendly_name:'Test'}]}),
            challenge:async p=>{calls.push(['challenge',p]);return ok({id:challenge});},
            verify:async p=>{calls.push(['verify',p]);level='aal2';return ok({});}}
    },rpc:async(n,p)=>{calls.push(['rpc',n,p]);return ok({success:true});}};
    const client=new CollaborationClient({publishableKey:'sb_publishable_synthetic_only_1234567890',reuseVerifiedReads,readClock,createClient:(url,key,opts)=>{calls.push(['factory',url,opts]);return sdk;}});
    return {client,calls,sdk};
}
test('rejects privileged keys and uses only ephemeral SDK sessions',async()=>{
    assert.throws(()=>new CollaborationClient({createClient:()=>{},publishableKey:'sb_secret_test'}),{code:'invalid_public_key'});
    const {client,calls}=fixture();assert.equal(client.state.phase,'signed_out');
    await client.signIn('test@example.invalid','test-password');
    assert.equal(calls[0][1],'https://gvzblriartwetmjbrmid.supabase.co');
    assert.deepEqual(calls[0][2].auth,{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,flowType:'pkce'});
    assert.deepEqual(client.state,{phase:'mfa_required',accountId:id,aal:'aal1'});
    await assert.rejects(client.rpc('collab_platform_is_admin'),{code:'mfa_required'});
    assert.equal(calls.filter(c=>c[0]==='rpc').length,0);
});
test('confirmation required and no unverified session retained',async()=>{
    const {client}=fixture({signupSession:true});
    await assert.rejects(client.signUp('test@example.invalid','test-password'),{code:'email_confirmation_required'});
    assert.equal(client.state.phase,'signed_out');
    const b=fixture({confirmed:false});await assert.rejects(b.client.signIn('test@example.invalid','test-password'),{code:'unverified_session'});
    assert.equal(b.client.state.accountId,null);
});
test('TOTP upgrade then scoped allowlisted RPC with strict payload',async()=>{
    const {client,calls}=fixture();await client.signIn('test@example.invalid','test-password');
    await client.verifyTotp(factor,'123456');assert.equal(client.state.phase,'ready');
    await assert.rejects(client.rpc('unknown',{}),{code:'unsupported_operation'});
    await assert.rejects(client.rpc('collab_create_service',{target_org:id,service_name:'S',request_key:id,actor_id:id}),{code:'invalid_input'});
    await assert.rejects(client.rpc('collab_list_members',{target_org:id,target_service:null,after_user:null,page_size:101}),{code:'invalid_input'});
    assert.deepEqual(await client.rpc('collab_create_service',{target_org:id,service_name:'S',request_key:id}),{success:true});
    assert.equal(calls.filter(c=>c[0]==='rpc').length,1);
});
test('recovery is separate and requires MFA for enrolled account',async()=>{
    const {client,calls}=fixture();await client.requestRecovery('test@example.invalid');
    await client.verifyEmailCode('test@example.invalid','123456','recovery');
    assert.equal(client.state.phase,'recovery');
    await assert.rejects(client.rpc('collab_platform_is_admin'),{code:'mfa_required'});
    await assert.rejects(client.changePassword('new-test-password'),{code:'mfa_required'});
    await client.verifyTotp(factor,'123456');assert.equal(client.state.phase,'recovery');
    await client.changePassword('new-test-password');assert.equal(client.state.phase,'signed_out');
    assert.deepEqual(calls.find(c=>c[0]==='logout')[1],{scope:'global'});
});
test('logout failure still clears local access and reports remote uncertainty',async()=>{
    const {client}=fixture({aal:'aal2',failLogout:true});await client.signIn('test@example.invalid','test-password');
    await assert.rejects(client.signOut(),{code:'remote_signout_unconfirmed'});
    assert.equal(client.state.phase,'signed_out');
    await assert.rejects(client.rpc('collab_platform_is_admin'),{code:'mfa_required'});
});
test('concurrent auth actions rejected, no silent account switch',async()=>{
    const {client,sdk}=fixture({aal:'aal2'});let finish;const pending=new Promise(r=>{finish=r;});
    sdk.auth.signInWithPassword=()=>pending;
    const first=client.signIn('test@example.invalid','test-password');
    await assert.rejects(client.signIn('other@example.invalid','test-password'),{code:'operation_in_progress'});
    finish(ok({}));await first;
    await assert.rejects(client.signIn('other@example.invalid','test-password'),{code:'sign_out_first'});
});
test('typed permissions copied without accepting extra fields or coercion',()=>{
    const permissions={read_own:true,read_all:false,contribute:true,review:false,export:false,restore:false};
    const args={target_org:id,target_service:id,target_user:id,permissions,expected_revision:0,expected_org_revision:1,expected_service_revision:1,reason:'Test',request_key:id};
    const copy=validatedRpc('collab_set_clinical_authorization_checked',args);permissions.contribute=false;
    assert.equal(copy.permissions.contribute,true);
    assert.throws(()=>validatedRpc('collab_set_clinical_authorization_checked',{...args,permissions:{...permissions,review:'false'}}),{code:'invalid_input'});
    assert.throws(()=>validatedRpc('collab_set_clinical_authorization_checked',{...args,permissions:{...permissions,admin:true}}),{code:'invalid_input'});
});

test('reauthentication nonce accepts documented six or eight digit formats without relaxing OTP validation',async()=>{const {client,calls}=fixture({aal:'aal2'});await client.signIn('test@example.invalid','test-password');await assert.rejects(client.changePassword('new-test-password','1234567'),{code:'invalid_input'});await client.changePassword('new-test-password','12345678');assert.equal(calls.find(c=>c[0]==='update')[1].nonce,'12345678');});

test('service roster RPC requires explicit service and bounded cursor, no actor override',()=>{
    const args={target_org:id,target_service:factor,after_user:null,page_size:25};
    assert.deepEqual(validatedRpc('collab_list_service_roster',args),args);
    for(const bad of [{target_service:null},{page_size:101},{after_user:'invalid'},{actor_id:id}])assert.throws(()=>validatedRpc('collab_list_service_roster',{...args,...bad}),{code:'invalid_input'});
});

test('invitation history RPC is strict and has no actor or token override',()=>{
    const args={target_org:id,after_id:null,page_size:25};
    assert.deepEqual(validatedRpc('collab_list_invitations',args),args);
    for(const bad of [{page_size:101},{after_id:'invalid'},{actor_id:id},{token_hex:'a1'.repeat(32)}])assert.throws(()=>validatedRpc('collab_list_invitations',{...args,...bad}),{code:'invalid_input'});
});

test('ownership context RPC accepts only organization and candidate UUIDs',()=>{
    const args={target_org:id,target_user:factor};
    assert.deepEqual(validatedRpc('collab_ownership_offer_context',args),args);
    for(const bad of [{target_user:null},{owner_revision:1},{actor_id:id}])assert.throws(()=>validatedRpc('collab_ownership_offer_context',{...args,...bad}),{code:'invalid_input'});
});

test('clinical checked RPC requires membership revisions and rejects the retired operation',()=>{
    const permissions={read_own:true,read_all:false,contribute:false,review:false,export:false,restore:false};
    const args={target_org:id,target_service:factor,target_user:challenge,permissions,expected_revision:0,expected_org_revision:1,expected_service_revision:1,reason:'synthetic',request_key:id};
    assert.deepEqual(validatedRpc('collab_set_clinical_authorization_checked',args),args);
    assert.throws(()=>validatedRpc('collab_set_clinical_authorization',args),{code:'unsupported_operation'});
    assert.throws(()=>validatedRpc('collab_set_clinical_authorization_checked',{...args,expected_org_revision:null}),{code:'invalid_input'});
});

test('connected lot RPCs require explicit scoped identity, bounded page and request key',()=>{
    const scope={target_org:id,target_service:factor},args={...scope,lot_name:'Synthetic',request_key:challenge};
    assert.deepEqual(validatedRpc('collab_service_workspace_context',scope),scope);
    assert.deepEqual(validatedRpc('collab_create_shared_lot',args),args);
    assert.throws(()=>validatedRpc('collab_create_shared_lot',{...args,actor_id:id}),{code:'invalid_input'});
    assert.throws(()=>validatedRpc('collab_create_shared_lot',{...args,lot_name:' '}),{code:'invalid_input'});
    assert.throws(()=>validatedRpc('collab_list_shared_lots',{...scope,after_id:null,page_size:101}),{code:'invalid_input'});
});

test('synthetic observation transport accepts scalar whitelisted fields and rejects identity/result injection',()=>{
    const obs={schemaVersion:1,growthProfile:'who',ageMode:'months',measurementDate:'2026-11-01',ageYears:2,ageMonths:3,gender:'F',position:'H',oedema:'n',weight:12000,height:88,muac:130,careProtocol:'niger2025'};
    const args={target_org:id,target_service:factor,target_lot:challenge,subject_key:id,visit_key:factor,observation:obs,request_key:challenge};
    const snap=validatedRpc('collab_create_shared_contribution',args);assert.deepEqual(snap,args);assert.notEqual(snap.observation,obs);
    obs.weight=13000;assert.equal(snap.observation.weight,12000);
    for(const bad of [{name:'not allowed'},{result:{}},{weight:'12000'},{measurementDate:'2026-02-30'},{schemaVersion:2},{gender:'X'},{extra:[]}])assert.throws(()=>validatedRpc('collab_create_shared_contribution',{...args,observation:{...obs,...bad}}),{code:'invalid_input'});
});
test('contribution decisions cannot replace another observation and require exact revision and reason',()=>{
    const args={target_org:id,target_service:factor,target_contribution:challenge,operation:'validate',expected_revision:2,new_observation:null,reason:'Synthetic review',request_key:id};
    assert.deepEqual(validatedRpc('collab_change_shared_contribution',args),args);
    for(const bad of [{expected_revision:0},{new_observation:{}},{reason:null},{operation:'delete'},{actor_id:id}])assert.throws(()=>validatedRpc('collab_change_shared_contribution',{...args,...bad}),{code:'invalid_input'});
    assert.throws(()=>validatedRpc('collab_change_shared_contribution',{...args,operation:'submit'}),{code:'invalid_input'});
    assert.throws(()=>validatedRpc('collab_list_shared_contribution_history',{target_org:id,target_service:factor,target_contribution:challenge,after_revision:0,page_size:51}),{code:'invalid_input'});
});

test('professional observation projects active age only, canonical units and no identity or result',()=>{
    const {ClinicalEngine}=require('../../src/js/services/clinical-engine.js');
    const raw={growthProfile:'who',ageMode:'months',ageYears:'2',ageMonths:'3',ageDays:'99',birthDate:'2000-01-01',measurementDate:'2026-11-01',gender:'F',position:'H',oedema:'n',weight:'12,5',weightUnit:'kg',height:'0.88',heightUnit:'m',name:'Do not transfer',caseId:'private',id:'private',result:{},muac:'130'};
    const obs=projectSharedObservation(raw,ClinicalEngine);assert.equal(obs.weight,12500);assert.equal(obs.height,88);assert.equal(obs.ageYears,2);assert.equal(obs.ageMonths,3);assert.equal(obs.muac,130);assert.ok(Object.isFrozen(obs));
    for(const k of ['name','caseId','id','result','birthDate','ageDays','weightUnit','heightUnit'])assert.equal(Object.hasOwn(obs,k),false);
    const ig=projectSharedObservation({...raw,growthProfile:'intergrowth',ageMode:'pma',postmenstrualDays:'224',gestationalAgeWeeks:'31',gestationalAgeDays:'4'},ClinicalEngine);
    assert.equal(ig.postmenstrualDays,224);for(const k of ['gestationalAgeWeeks','gestationalAgeDays','ageYears','ageDays'])assert.equal(Object.hasOwn(ig,k),false);
    assert.throws(()=>projectSharedObservation({...raw,measurementDate:'2026-02-30'},ClinicalEngine),{code:'invalid_input'});
});

test('scientific evidence is stable across random result identifiers and calculation timestamps for WHO, CDC and INTERGROWTH',async()=>{
    const fs=require('node:fs'),path=require('node:path'),{GrowthEngine}=require('../../src/js/services/growth-engine.js');
    const {scientificSnapshot,scientificDigest,evidenceData,evidenceScripts}=require('../../src/js/services/collaboration-client.js');
    const read=name=>JSON.parse(fs.readFileSync(path.join(__dirname,'../../src/data',name),'utf8'));
    const engine=new GrowthEngine(read('who-official.json'),read('who-2007.json'),read('who-additional.json'),read('cdc-growth.json'));
    const provenance={appVersion:'5.15.0',data:Object.fromEntries(evidenceData.map(k=>[k,'a'.repeat(64)])),scripts:Object.fromEntries(evidenceScripts.map(k=>[k,'sha256-'+'A'.repeat(43)+'=']))};
    const obs={schemaVersion:1,growthProfile:'who',ageMode:'months',ageYears:3,ageMonths:0,measurementDate:'2026-10-26',gender:'F',position:'H',oedema:'n',weight:14000,height:95};
    const ig={schemaVersion:1,growthProfile:'intergrowth',ageMode:'pma',measurementDate:'2026-10-26',gender:'F',position:'L',oedema:'n',postmenstrualDays:224,weight:1500,height:41};
    for(const o of [obs,{...obs,growthProfile:'us'},{...obs,ageYears:8},ig]){
        const a=engine.calculate(o).result,b=engine.calculate(o).result;
        const first=scientificSnapshot(o,a,provenance),second=scientificSnapshot(Object.fromEntries(Object.entries(o).reverse()),b,provenance);
        assert.equal(first,second);assert.equal(await scientificDigest(first),await scientificDigest(second));
        const parsed=JSON.parse(first);assert.equal(parsed.science.engineVersion, a.engineVersion);assert.equal(parsed.science.referenceVersion,a.referenceVersion);
        assert.ok(!Object.hasOwn(parsed.science,'calculatedAt')&&!Object.hasOwn(parsed.science,'id')&&!Object.hasOwn(parsed.science,'childId'));
        if(parsed.science.intergrowthContext)assert.ok(!Object.hasOwn(parsed.science.intergrowthContext,'calculatedAt'));
        const changed=structuredClone(provenance);changed.data[evidenceData[0]]='b'.repeat(64);
        assert.notEqual(await scientificDigest(scientificSnapshot(o,a,changed)),await scientificDigest(first));
        const bad=structuredClone(provenance);delete bad.scripts[evidenceScripts[0]];
        assert.throws(()=>scientificSnapshot(o,a,bad),{code:'invalid_input'});
    }
});

test('personal transfer preparation is explicit, destination-bound, minimal and leaves the original untouched',async()=>{
    const {WorkspaceScope}=require('../../src/js/services/storage-manager.js'),{ClinicalEngine}=require('../../src/js/services/clinical-engine.js');
    const {preparePersonalTransfer}=require('../../src/js/services/collaboration-client.js');
    const source=WorkspaceScope.personal(),dest=WorkspaceScope.organization(id,factor,challenge);
    const first={child:{id:'private-child',visitId:'private-visit-1',name:'Never send this name',caseId:'private-case',ageMode:'months',ageYears:2,ageMonths:3,measurementDate:'2026-11-01',gender:'F',position:'H',oedema:'n',weight:12500,height:88,weightUnit:'kg',heightUnit:'m'},result:{id:'private-result',referenceVersion:'old-reference'}};
    const second=structuredClone(first);second.child.visitId='private-visit-2';second.child.weight=13000;
    const before=JSON.stringify([first,second]);
    const a=await preparePersonalTransfer(source,dest,id,[first,second],ClinicalEngine);
    const b=await preparePersonalTransfer(source,dest,id,[first,second],ClinicalEngine);
    assert.equal(a.fingerprint,b.fingerprint);assert.equal(a.items[0].subject_key,a.items[1].subject_key);assert.notEqual(a.items[0].visit_key,a.items[1].visit_key);
    assert.equal(a.items[0].observation.weight,12500);assert.equal(a.items[0].observation.height,88);
    assert.equal(a.source_author,'unverified');assert.equal(JSON.stringify([first,second]),before);assert.ok(Object.isFrozen(a.items[0].observation)&&Object.isFrozen(a.items)&&Object.isFrozen(a.destination));
    for(const secret of ['private-child','private-visit','Never send','private-case','private-result','old-reference'])assert.ok(!JSON.stringify(a).includes(secret));
    const different=await preparePersonalTransfer(source,WorkspaceScope.organization(id,factor,id),id,[first],ClinicalEngine);
    assert.notEqual(different.items[0].visit_key,a.items[0].visit_key);
    const otherLot=await preparePersonalTransfer(source,dest,factor,[first,second],ClinicalEngine);
    assert.equal(otherLot.items[0].visit_key,a.items[0].visit_key);assert.notEqual(otherLot.fingerprint,a.fingerprint);
    await assert.rejects(()=>preparePersonalTransfer(dest,dest,id,[first],ClinicalEngine),{code:'invalid_input'});
    await assert.rejects(()=>preparePersonalTransfer(source,dest,id,[first,first],ClinicalEngine),{code:'invalid_input'});
    await assert.rejects(()=>preparePersonalTransfer(source,dest,id,[],ClinicalEngine),{code:'invalid_input'});
    await assert.rejects(()=>preparePersonalTransfer(source,dest,id,Array(51).fill(first),ClinicalEngine),{code:'invalid_input'});
});

test('personal selection pages bind explicit visits to unchanged source, without moving names into plan',async()=>{
    const {WorkspaceScope}=require('../../src/js/services/storage-manager.js'),{ClinicalEngine}=require('../../src/js/services/clinical-engine.js');
    const {personalTransferSelection}=require('../../src/js/services/collaboration-client.js');
    const source=WorkspaceScope.personal(),dest=WorkspaceScope.organization(id,factor,challenge);
    const record=i=>({child:{id:'source-child-'+i,visitId:'source-visit-'+i,name:'Private '+i,caseId:'Case '+i,ageMode:'months',ageYears:2,ageMonths:3,measurementDate:'2026-11-01',gender:'F',position:'H',oedema:'n',weight:12500,height:88},result:{id:'local-result-'+i}});
    const workspace={single:record(99),batch:Array.from({length:30},(_,i)=>record(i))};let current=true;
    const page=personalTransferSelection(source,workspace,0,()=>current,ClinicalEngine);
    assert.equal(page.rows.length,25);assert.equal(page.total,31);assert.equal(page.rows[0].kind,'single');
    const plan=await page.prepare(dest,id,[0,2]);assert.equal(plan.items.length,2);assert.ok(!JSON.stringify(plan).includes('Private'));
    await assert.rejects(()=>page.prepare(dest,id,[25]),{code:'invalid_input'});
    await assert.rejects(()=>page.prepare(dest,id,[0,0]),{code:'invalid_input'});
    const next=personalTransferSelection(source,workspace,25,()=>current,ClinicalEngine);assert.equal(next.rows.length,6);
    workspace.batch[1].child.weight=13000;await assert.rejects(()=>page.prepare(dest,id,[2]),{code:'invalid_input'});
    const excluded=personalTransferSelection(source,workspace,0,()=>current,ClinicalEngine,false);assert.equal(excluded.total,30);assert.equal(excluded.rows[0].kind,'batch');
    current=false;await assert.rejects(()=>next.prepare(dest,id,[25]),{code:'invalid_input'});
    assert.throws(()=>personalTransferSelection(dest,workspace,0,()=>true,ClinicalEngine),{code:'invalid_input'});
});

test('encrypted creation recovery is authenticated, scoped, and incompatible with personal archive import',async()=>{
    const {WorkspaceScope}=require('../../src/js/services/storage-manager.js'),{EncryptedBackup}=require('../../src/js/services/encrypted-backup.js');
    const {sealClinicalRecovery,openClinicalRecovery,recoveryItem}=require('../../src/js/services/collaboration-client.js');
    const scope=WorkspaceScope.organization(id,factor,challenge),password='Synthetic-recovery-only-123';
    const observation={schemaVersion:1,growthProfile:'who',ageMode:'months',ageYears:2,ageMonths:3,measurementDate:'2026-11-01',gender:'F',position:'H',oedema:'n',weight:12500,height:88};
    const item={account:id,org:factor,service:challenge,lot:id,name:'collab_create_shared_contribution',payload:{target_org:factor,target_service:challenge,target_lot:id,subject_key:id,visit_key:factor,observation,request_key:challenge}};
    const blob=await sealClinicalRecovery(scope,id,item,password);
    assert.equal(await EncryptedBackup.isEncrypted(blob),false);
    assert.ok(!(await blob.text()).includes('12500'));
    const restored=await openClinicalRecovery(scope,id,blob,password);
    assert.deepEqual(restored,item);assert.ok(Object.isFrozen(restored.payload.observation));assert.equal(restored.payload.request_key,challenge);
    for(const wrong of [WorkspaceScope.organization(factor,factor,challenge),WorkspaceScope.organization(id,id,challenge),WorkspaceScope.organization(id,factor,id),WorkspaceScope.personal()])assert.throws(()=>recoveryItem(wrong,id,item),{code:'forbidden'});
    await assert.rejects(()=>openClinicalRecovery(scope,factor,blob,password),{code:'forbidden'});
    await assert.rejects(()=>openClinicalRecovery(scope,id,blob,'Wrong-password-123'),{code:'recovery_invalid'});
    const bytes=new Uint8Array(await blob.arrayBuffer());bytes[bytes.length-1]^=1;
    await assert.rejects(()=>openClinicalRecovery(scope,id,new Blob([bytes]),password),{code:'recovery_invalid'});
    await assert.rejects(()=>openClinicalRecovery(scope,id,new Blob(['ZSCOREENC1\n']),password),{code:'recovery_invalid'});
    assert.throws(()=>recoveryItem(scope,id,{...item,name:'collab_change_shared_contribution'}),{code:'invalid_input'});
    assert.throws(()=>recoveryItem(scope,id,{...item,payload:{...item.payload,observation:{...observation,name:'do not include'}}}),{code:'invalid_input'});
});

test('pending transfer RPC captures minimal exact items and binds the prepared fingerprint to its destination',async()=>{
    const {WorkspaceScope}=require('../../src/js/services/storage-manager.js'),{ClinicalEngine}=require('../../src/js/services/clinical-engine.js');
    const {preparePersonalTransfer,transferSubmission}=require('../../src/js/services/collaboration-client.js');
    const scope=WorkspaceScope.organization(id,factor,challenge);
    const child={id:'local-subject',visitId:'local-visit',name:'Local only',ageMode:'months',ageYears:2,ageMonths:3,measurementDate:'2026-11-01',gender:'F',position:'H',oedema:'n',weight:12000,height:88};
    const plan=await preparePersonalTransfer(WorkspaceScope.personal(),scope,id,[{child,result:{}}],ClinicalEngine);
    const payload=await transferSubmission(scope,id,plan,challenge);
    assert.ok(Object.isFrozen(payload.items)&&Object.isFrozen(payload.items[0].observation));
    assert.equal(payload.request_key,challenge);assert.ok(!JSON.stringify(payload).includes('Local only'));
    await assert.rejects(()=>transferSubmission(scope,factor,plan,challenge),{code:'forbidden'});
    await assert.rejects(()=>transferSubmission(scope,id,{...plan,fingerprint:'a'.repeat(64)},challenge),{code:'invalid_input'});
    const mutable=structuredClone(payload),snap=validatedRpc('collab_submit_personal_transfer',mutable);
    mutable.items[0].observation.weight=13000;assert.equal(snap.items[0].observation.weight,12000);
    for(const bad of [{items:[]},{items:[...snap.items,...snap.items]},{items:[{...snap.items[0],name:'not allowed'}]},{items:[{...snap.items[0],visit_key:id}]},{actor_id:id}])assert.throws(()=>validatedRpc('collab_submit_personal_transfer',{...snap,...bad}),{code:'invalid_input'});
    assert.throws(()=>validatedRpc('collab_list_personal_transfers',{target_org:factor,target_service:challenge,target_lot:id,after_id:null,page_size:51}),{code:'invalid_input'});
});
test('evidenced writes validate canonical bytes and distinguish create/edit without allowing input mismatch',async()=>{
    const {scientificSnapshot,scientificDigest,evidenceData,evidenceScripts}=require('../../src/js/services/collaboration-client.js');
    const observation={schemaVersion:1,growthProfile:'who',ageMode:'months',ageYears:2,ageMonths:3,measurementDate:'2026-11-01',gender:'F',position:'H',oedema:'n',weight:12000,height:88};
    const science={schemaVersion:4,percentileVersion:1,engineVersion:'fixture',referenceFamily:'WHO2006',referenceVersion:'fixture',nutrition:{reference:'fixture'}};
    const provenance={appVersion:'5.15.0',data:Object.fromEntries(evidenceData.map(k=>[k,'a'.repeat(64)])),scripts:Object.fromEntries(evidenceScripts.map(k=>[k,'sha256-'+'A'.repeat(43)+'=']))};
    const evidence_text=scientificSnapshot(observation,science,provenance),evidence_digest=await scientificDigest(evidence_text);
    const args={target_org:factor,target_service:challenge,target_lot:id,target_contribution:null,subject_key:id,visit_key:factor,observation,expected_revision:0,reason:null,evidence_text,evidence_digest,request_key:challenge};
    assert.deepEqual(validatedRpc('collab_write_evidenced_observation',args),args);
    assert.doesNotThrow(()=>validatedRpc('collab_write_evidenced_observation',{...args,target_contribution:id,subject_key:null,visit_key:null,expected_revision:1,reason:'Synthetic'}));
    for(const bad of [{expected_revision:1},{target_contribution:id},{observation:{...observation,weight:13000}},{evidence_text:' '+evidence_text},{evidence_text:JSON.stringify({...JSON.parse(evidence_text),extra:'not allowed'})},{evidence_digest:'bad'}])assert.throws(()=>validatedRpc('collab_write_evidenced_observation',{...args,...bad}),{code:'invalid_input'});
    const {client,calls}=fixture({aal:'aal2'});
    await client.signIn('test@example.invalid','Synthetic-password-123');
    const before=calls.filter(c=>c[0]==='rpc').length;
    await assert.rejects(()=>client.rpc('collab_write_evidenced_observation',{...args,evidence_digest:'b'.repeat(64)}),{code:'invalid_input'});
    assert.equal(calls.filter(c=>c[0]==='rpc').length,before);
    await client.rpc('collab_write_evidenced_observation',args);
    assert.equal(calls.filter(c=>c[0]==='rpc').length,before+1);
});

test('terminal personal transfer review captures exact selection with reason and permits explicit full refusal',()=>{
    const args={target_org:factor,target_service:challenge,target_lot:id,target_transfer:factor,accepted_ordinals:[3,1],reason:'Synthetic review',request_key:challenge};
    const snap=validatedRpc('collab_review_personal_transfer',args);
    assert.deepEqual(snap.accepted_ordinals,[1,3]);args.accepted_ordinals.push(2);assert.deepEqual(snap.accepted_ordinals,[1,3]);
    assert.deepEqual(validatedRpc('collab_review_personal_transfer',{...args,accepted_ordinals:[]}).accepted_ordinals,[]);
    for(const bad of [{accepted_ordinals:[1,1]},{accepted_ordinals:[0]},{accepted_ordinals:[26]},{accepted_ordinals:[null]},{accepted_ordinals:[[1]]},{reason:' '},{reviewer_id:id}])assert.throws(()=>validatedRpc('collab_review_personal_transfer',{...args,...bad}),{code:'invalid_input'});
});

test('service activity request accepts exact bounded calendar interval and page only',()=>{
    const args={target_org:id,target_service:factor,from_date:'2026-12-01',to_date:'2026-12-05',page_offset:0,page_size:25};
    assert.deepEqual(validatedRpc('collab_service_activity',args),args);
    for(const bad of [{from_date:'2026-02-30'},{to_date:'2028-01-01'},{to_date:'2026-12-01'},{page_offset:-1},{page_size:51},{actor_id:id}])assert.throws(()=>validatedRpc('collab_service_activity',{...args,...bad}),{code:'invalid_input'});
});


test('stored evidence binds the original revision, actor, observation and digest; evidenced creation recovery remains compatible',async()=>{
    const {scientificSnapshot,scientificDigest,evidenceData,evidenceScripts,safeStoredEvidence,recoveryItem,sealClinicalRecovery,openClinicalRecovery}=require('../../src/js/services/collaboration-client.js');
    const observation={schemaVersion:1,growthProfile:'who',ageMode:'months',ageYears:2,ageMonths:3,measurementDate:'2026-11-01',gender:'F',position:'H',oedema:'n',weight:12000,height:88};
    const science={schemaVersion:4,percentileVersion:1,engineVersion:'fixture',referenceFamily:'WHO2006',referenceVersion:'fixture',nutrition:{reference:'fixture'}};
    const provenance={appVersion:'5.15.0',data:Object.fromEntries(evidenceData.map(k=>[k,'a'.repeat(64)])),scripts:Object.fromEntries(evidenceScripts.map(k=>[k,'sha256-'+'A'.repeat(43)+'=']))};
    const evidence_text=scientificSnapshot(observation,science,provenance),evidence_digest=await scientificDigest(evidence_text);
    const raw={revision:1,evidence_text,evidence_digest,verification:'client_unverified',captured_by:id,created_at:'2026-12-04T00:00:00Z'};
    assert.equal((await safeStoredEvidence(raw,observation,1,id)).serialized,evidence_text);
    assert.equal(await safeStoredEvidence(null,observation,1,id),null);
    for(const bad of [{revision:2},{captured_by:factor},{verification:'verified'},{evidence_digest:'b'.repeat(64)},{evidence_text:' '+evidence_text}])await assert.rejects(()=>safeStoredEvidence({...raw,...bad},observation,1,id),{code:'invalid_response'});
    await assert.rejects(()=>safeStoredEvidence(raw,{...observation,weight:13000},1,id),{code:'invalid_response'});
    const scope={kind:'organization',accountId:id,organizationId:factor,serviceId:challenge};
    const item={account:id,org:factor,service:challenge,lot:id,name:'collab_write_evidenced_observation',payload:{target_org:factor,target_service:challenge,target_lot:id,target_contribution:null,subject_key:id,visit_key:factor,observation,expected_revision:0,reason:null,evidence_text,evidence_digest,request_key:challenge}};
    const checked=recoveryItem(scope,id,item);assert.equal(checked.payload.evidence_text,evidence_text);
    const password='Synthetic-recovery-only-123',blob=await sealClinicalRecovery(scope,id,item,password);
    const restored=await openClinicalRecovery(scope,id,blob,password);assert.deepEqual(restored,checked);
    assert.throws(()=>recoveryItem(scope,id,{...item,payload:{...item.payload,target_contribution:id,subject_key:null,visit_key:null,expected_revision:1,reason:'synthetic'}}),{code:'invalid_input'});
});


test('tab-only recovery extends to lot-bound evidenced corrections and rejects non-lot-bound actions and mismatched transfer counts',async()=>{
    const {scientificSnapshot,scientificDigest,evidenceData,evidenceScripts,sessionRecoveryItem,recoveryItem}=require('../../src/js/services/collaboration-client.js');
    const observation={schemaVersion:1,growthProfile:'who',ageMode:'months',ageYears:2,ageMonths:3,measurementDate:'2026-11-01',gender:'F',position:'H',oedema:'n',weight:12000,height:88};
    const science={schemaVersion:4,percentileVersion:1,engineVersion:'fixture',referenceFamily:'WHO2006',referenceVersion:'fixture',nutrition:{reference:'fixture'}};
    const provenance={appVersion:'5.15.0',data:Object.fromEntries(evidenceData.map(k=>[k,'a'.repeat(64)])),scripts:Object.fromEntries(evidenceScripts.map(k=>[k,'sha256-'+'A'.repeat(43)+'=']))};
    const evidence_text=scientificSnapshot(observation,science,provenance),evidence_digest=await scientificDigest(evidence_text),scope={kind:'organization',accountId:id,organizationId:factor,serviceId:challenge};
    const item={account:id,org:factor,service:challenge,lot:id,name:'collab_write_evidenced_observation',payload:{target_org:factor,target_service:challenge,target_lot:id,target_contribution:factor,subject_key:null,visit_key:null,observation,expected_revision:2,reason:'Synthetic',evidence_text,evidence_digest,request_key:challenge}};
    assert.deepEqual(sessionRecoveryItem(scope,id,item),item);assert.throws(()=>recoveryItem(scope,id,item),{code:'invalid_input'});
    assert.throws(()=>sessionRecoveryItem(scope,id,{...item,name:'collab_change_shared_contribution'}),{code:'invalid_input'});
    assert.throws(()=>sessionRecoveryItem(scope,id,{...item,payload:{...item.payload,target_lot:factor}}),{code:'forbidden'});
    const review={account:id,org:factor,service:challenge,lot:id,name:'collab_review_personal_transfer',count:2,payload:{target_org:factor,target_service:challenge,target_lot:id,target_transfer:factor,accepted_ordinals:[2],reason:'Synthetic',request_key:challenge}};
    assert.deepEqual(sessionRecoveryItem(scope,id,review),review);assert.throws(()=>sessionRecoveryItem(scope,id,{...review,count:1}),{code:'invalid_input'});
});

test('service backup envelope, plan and receipt are scoped and strictly validated',async()=>{
    const {safeBackupEnvelope,safeBackupPlan,safeBackupReceipt}=require('../../src/js/services/collaboration-client.js');
    const scope={kind:'organization',accountId:id,organizationId:factor,serviceId:challenge};
    const keys=['lots','contributions','events','evidence','requests','items','decisions','materializations'],counts=Object.fromEntries(keys.map(k=>[k,k==='lots'?1:0]));
    const base={format:'zscore-service-backup',version:1,backup_id:id,organization_id:factor,service_id:challenge,created_at:'2026-12-04T01:00:00Z',counts,ciphertext:'YWJj',mac:'a'.repeat(64),digest:'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'};
    const env=await safeBackupEnvelope(base,scope);
    assert.equal(env.backup_id,id);assert.ok(Object.isFrozen(env.counts));
    await assert.rejects(safeBackupEnvelope({...base,digest:'b'.repeat(64)},scope),{code:'invalid_response'});
    await assert.rejects(safeBackupEnvelope(base,{...scope,serviceId:id}),{code:'invalid_response'});
    const tables=Object.fromEntries(keys.map(k=>[k,{missing:counts[k],matching:0,conflicts:0,additional:0}]));
    const plan=safeBackupPlan({format:'zscore-service-backup-plan',version:1,backup_id:id,organization_id:factor,service_id:challenge,created_at:base.created_at,tables,missing:1,conflicts:0,current_state_digest:'b'.repeat(64),plan_digest:'c'.repeat(64)},env,scope);
    assert.throws(()=>safeBackupPlan({...plan,missing:0},env,scope),{code:'invalid_response'});
    const receipt={format:'zscore-service-restore-receipt',version:1,organization_id:factor,service_id:challenge,backup_id:id,safety_backup_id:factor,plan_digest:plan.plan_digest,inserted:1,created_at:base.created_at};
    assert.equal(safeBackupReceipt(receipt,scope,plan,{backup_id:factor}).inserted,1);
    assert.throws(()=>safeBackupReceipt({...receipt,inserted:2},scope,plan,{backup_id:factor}),{code:'invalid_response'});
    const payload={target_org:factor,target_service:challenge,ciphertext:base.ciphertext,mac:base.mac,expected_plan_digest:plan.plan_digest,safety_backup_id:factor,request_key:id};
    assert.deepEqual(validatedRpc('collab_restore_service_backup',payload),payload);
    assert.throws(()=>validatedRpc('collab_restore_service_backup',{...payload,ciphertext:'bad!'}),{code:'invalid_input'});
});


test('operation recovery v2 supports transfers and remains able to read the original creation format',async()=>{
    const {sealClinicalRecovery,openClinicalRecovery,recoveryItem,sessionRecoveryItem}=require('../../src/js/services/collaboration-client.js');
    const {EncryptedBackup}=require('../../src/js/services/encrypted-backup.js');
    const scope={kind:'organization',accountId:id,organizationId:factor,serviceId:challenge};
    const observation={schemaVersion:1,growthProfile:'who',ageMode:'months',ageYears:2,ageMonths:3,measurementDate:'2026-11-01',gender:'F',position:'H',oedema:'n',weight:12000,height:88};
    const base={account:id,org:factor,service:challenge,lot:id};
    const params={target_org:factor,target_service:challenge,target_lot:id,request_key:challenge};
    const subject='81000000-0000-8000-8000-000000000011',visit='81000000-0000-8000-8000-000000000012';
    const password='Synthetic-operation-only-123';
    const creation={...base,name:'collab_create_shared_contribution',payload:{...params,subject_key:subject,visit_key:visit,observation}};
    const oldBody={format:'zscore-clinical-create-recovery',version:1,item:recoveryItem(scope,id,creation)};
    const old=new Blob(['ZSCORECOLLABREC1\n',await EncryptedBackup.encrypt(new Blob([JSON.stringify(oldBody)]),password)]);
    assert.deepEqual(await openClinicalRecovery(scope,id,old,password),recoveryItem(scope,id,creation));
    for(const item of [
        {...base,name:'collab_submit_personal_transfer',count:1,payload:{...params,items:[{subject_key:subject,visit_key:visit,observation}]}},
        {...base,name:'collab_review_personal_transfer',count:2,payload:{...params,target_transfer:factor,accepted_ordinals:[2],reason:'Synthetic decision'}}
    ]){
        const file=await sealClinicalRecovery(scope,id,item,password);
        assert.equal(await file.slice(0,17).text(),'ZSCORECOLLABREC2\n');
        assert.deepEqual(await openClinicalRecovery(scope,id,file,password),sessionRecoveryItem(scope,id,item));
        await assert.rejects(()=>openClinicalRecovery({...scope,accountId:factor},id,file,password),{code:'forbidden'});
    }
});


test('safety backup verification requires re-reading the exact captured envelope',async()=>{
    const {verifySafetyBackup}=require('../../src/js/services/collaboration-client.js');
    const scope={kind:'organization',accountId:id,organizationId:factor,serviceId:challenge};
    const keys=['lots','contributions','events','evidence','requests','items','decisions','materializations'],counts=Object.fromEntries(keys.map(k=>[k,0]));
    const original={format:'zscore-service-backup',version:1,backup_id:id,organization_id:factor,service_id:challenge,created_at:'2026-12-04T01:00:00Z',counts,ciphertext:'YWJj',mac:'a'.repeat(64),digest:'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'};
    const blob=v=>new Blob([JSON.stringify(v)]);
    assert.deepEqual(await verifySafetyBackup(blob(original),original,scope),original);
    await assert.rejects(verifySafetyBackup(blob({...original,backup_id:factor}),original,scope),{code:'invalid_input'});
    await assert.rejects(verifySafetyBackup(blob({...original,mac:'b'.repeat(64)}),original,scope),{code:'invalid_input'});
    await assert.rejects(verifySafetyBackup(blob({...original,counts:{...counts,lots:1}}),original,scope),{code:'invalid_input'});
    await assert.rejects(verifySafetyBackup(new Blob(['invalid']),original,scope),{code:'invalid_input'});
});


test('durable encrypted recovery preserves the exact request across storage reopen, CAS and scope checks',async()=>{
    const {DurableClinicalRecovery}=require('../../src/js/services/collaboration-client.js');
    const scope={kind:'organization',accountId:id,organizationId:factor,serviceId:challenge},lot=id,password='Synthetic-persistent-recovery-123';
    const item={account:id,org:factor,service:challenge,lot,name:'collab_review_personal_transfer',count:2,payload:{target_org:factor,target_service:challenge,target_lot:lot,target_transfer:factor,accepted_ordinals:[2],reason:'Synthetic review',request_key:challenge}};
    const rows=new Map();
    const adapter=()=>({read:async k=>rows.get(k)??null,insert:async r=>{if(!rows.has(r.slot))rows.set(r.slot,r);return rows.get(r.slot);},remove:async(k,token)=>{const r=rows.get(k);if(!r)return true;if(r.token!==token)return false;rows.delete(k);return true;}});
    assert.equal(await DurableClinicalRecovery.prepare(adapter(),scope,lot,item,null),null);
    const token=await DurableClinicalRecovery.prepare(adapter(),scope,lot,item,password);
    assert.equal(rows.size,1);
    const record=[...rows.values()][0];assert.deepEqual(Object.keys(record).sort(),['blob','slot','token']);assert.ok(!(await record.blob.text()).includes('Synthetic review'));
    assert.deepEqual((await DurableClinicalRecovery.load(adapter(),scope,lot,password)).item,item);
    assert.equal(await DurableClinicalRecovery.prepare(adapter(),scope,lot,item,password),token);
    await assert.rejects(DurableClinicalRecovery.prepare(adapter(),scope,lot,item,null),{code:'pending_request'});
    await assert.rejects(DurableClinicalRecovery.load(adapter(),scope,lot,'Wrong-passphrase-123'),{code:'recovery_invalid'});
    await assert.rejects(DurableClinicalRecovery.prepare(adapter(),scope,lot,{...item,payload:{...item.payload,reason:'Different review'}},password),{code:'pending_request'});
    assert.equal(await DurableClinicalRecovery.load(adapter(),{...scope,accountId:factor},lot,password),null);
    assert.equal(await DurableClinicalRecovery.acknowledge(adapter(),scope,lot,id),false);
    assert.equal(await DurableClinicalRecovery.status(adapter(),scope,lot),true);
    assert.equal(await DurableClinicalRecovery.acknowledge(adapter(),scope,lot,token),true);
    assert.equal(await DurableClinicalRecovery.status(adapter(),scope,lot),false);
});


test('restore receipt history is scoped, cursor-bound and never treats a missing receipt as failure',()=>{
    const {safeRestoreReceiptRows,validatedRpc}=require('../../src/js/services/collaboration-client.js');
    const scope={kind:'organization',accountId:id,organizationId:factor,serviceId:challenge};
    const params={target_org:factor,target_service:challenge,target_request:id,after_request:null,page_size:20};
    const receipt={format:'zscore-service-restore-receipt',version:1,organization_id:factor,service_id:challenge,backup_id:factor,safety_backup_id:challenge,plan_digest:'a'.repeat(64),inserted:4,created_at:'2026-12-05T00:31:44Z'};
    const row={request_key:id,receipt};
    assert.deepEqual(validatedRpc('collab_service_restore_receipts',params),params);
    assert.deepEqual(safeRestoreReceiptRows([row],scope,params),[row]);
    assert.deepEqual(safeRestoreReceiptRows([],scope,params),[]);
    assert.throws(()=>safeRestoreReceiptRows([{...row,request_key:factor}],scope,params),{code:'invalid_response'});
    assert.throws(()=>safeRestoreReceiptRows([{...row,receipt:{...receipt,service_id:id}}],scope,params),{code:'invalid_response'});
    assert.throws(()=>safeRestoreReceiptRows([row,row],scope,{page_size:20}),{code:'invalid_response'});
    assert.throws(()=>validatedRpc('collab_service_restore_receipts',{...params,after_request:factor}),{code:'invalid_input'});
});


function syntheticServiceFrames(){
    // Mock transport only; the server-side MAC/crypto is separately tested in SQL.
    const scope={kind:'organization',accountId:id,organizationId:factor,serviceId:challenge};
    const keys=['lots','contributions','events','evidence','requests','items','decisions','materializations'];
    const frames=[],counts=Object.fromEntries(keys.map(k=>[k,k==='lots'?65:k==='contributions'?2:0]));
    const add=(kind,dataset,row_count,complete,totals=null)=>{
        const sequence=frames.length;
        const frame={format:'zscore-service-segmented-backup',version:2,key_version:1,backup_id:challenge,organization_id:factor,service_id:challenge,created_at:'2026-12-05T00:00:00Z',kind,sequence,previous_digest:frames.at(-1)?.digest??null,dataset,row_count,complete,counts:totals,segment_count:kind==='manifest'?sequence-1:null,ciphertext:'YWJj',mac:'a'.repeat(64),cipher_digest:'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',digest:(sequence+1).toString(16).padStart(64,'0')};
        frames.push(frame);return frame;
    };
    add('header',null,0,false);
    add('segment','lots',64,false);add('segment','lots',1,true);
    for(const k of keys.slice(1))add('segment',k,counts[k],true);
    add('manifest',null,0,true,counts);
    const calls=[];
    const mock={state:{phase:'ready',accountId:id},async rpc(name,p){
        calls.push([name,p]);
        assert.equal(p.target_org,scope.organizationId);assert.equal(p.target_service,scope.serviceId);
        if(name==='collab_begin_segmented_service_export'){assert.equal(p.request_key,id);return frames[0];}
        if(name==='collab_next_segmented_service_export'){assert.equal(p.target_backup,challenge);assert.equal(p.previous_digest,frames[p.expected_sequence-1].digest);return frames[p.expected_sequence];}
        if(name==='collab_inspect_segmented_service_frame'){const {ciphertext,mac,...m}=frames[p.envelope.sequence];return m;}
        assert.fail('unexpected RPC');
    }};
    return {scope,keys,frames,counts,calls,mock};
}

test('segmented service chain accepts all eight datasets and rejects scope, order, missing frames and false totals',async()=>{
    const {safeServiceSegment,ServiceSegmentChain,validatedRpc}=require('../../src/js/services/collaboration-client.js');
    const {scope,frames,counts}=syntheticServiceFrames();
    const chain=new ServiceSegmentChain(scope);
    for(const f of frames)await chain.accept(f);
    assert.deepEqual(chain.finish().counts,counts);
    await assert.rejects(chain.accept(frames.at(-1)),{code:'invalid_response'});
    for(const changed of [{...frames[0],service_id:id},{...frames[0],cipher_digest:'b'.repeat(64)},{...frames[0],rows:[]}]){
        await assert.rejects(safeServiceSegment(changed,scope),{code:'invalid_response'});
    }
    const missing=new ServiceSegmentChain(scope);await missing.accept(frames[0]);
    await assert.rejects(missing.accept(frames[2]),{code:'invalid_response'});
    await assert.rejects(missing.accept({...frames[1],dataset:'events'}),{code:'invalid_response'});
    await assert.rejects(missing.accept({...frames[1],complete:false,row_count:0}),{code:'invalid_response'});
    const falseTotals=new ServiceSegmentChain(scope);
    for(const f of frames.slice(0,-1))await falseTotals.accept(f);
    await assert.rejects(falseTotals.accept({...frames.at(-1),counts:{...counts,lots:66}}),{code:'invalid_response'});
    assert.throws(()=>falseTotals.finish(),{code:'invalid_response'});
    const args={target_org:factor,target_service:challenge,envelope:frames[0]};
    assert.deepEqual(validatedRpc('collab_inspect_segmented_service_frame',args),args);
    assert.throws(()=>validatedRpc('collab_inspect_segmented_service_frame',{...args,envelope:{...frames[0],rows:[]}}),{code:'invalid_input'});
});

test('segmented service export writes bounded frames, authenticates every frame on inspection and resumes into a new sink',async()=>{
    const {SegmentedServiceBackup:B}=require('../../src/js/services/collaboration-client.js');
    const {scope,frames,mock,calls,counts}=syntheticServiceFrames(),chunks=[],checkpoints=[];
    const sink={async write(bytes){assert.ok(bytes.length<=B.maxFrame+4);chunks.push(bytes);}};
    const manifest=await B.write(mock,scope,sink,{requestKey:id,checkpoint:c=>checkpoints.push(c)});
    assert.deepEqual(manifest.counts,counts);
    assert.equal(checkpoints.length,frames.length);assert.equal(checkpoints.at(-1).complete,true);
    const file=new Blob(chunks);
    assert.equal((await B.inspect(mock,scope,file)).digest,manifest.digest);
    assert.equal(calls.filter(([name])=>name==='collab_inspect_segmented_service_frame').length,frames.length);
    const prefix=new Blob(chunks.slice(0,4)),resumed=[],before=calls.length;
    assert.equal((await B.write(mock,scope,{write:async b=>resumed.push(b)},{prefix})).digest,manifest.digest);
    const resumeCalls=calls.slice(before);
    assert.equal(resumeCalls.filter(([name])=>name==='collab_begin_segmented_service_export').length,0);
    assert.equal(resumeCalls.find(([name])=>name==='collab_next_segmented_service_export')[1].expected_sequence,3);
    assert.deepEqual(await new Blob(resumed).arrayBuffer(),await file.arrayBuffer());
    await assert.rejects(B.inspect(mock,scope,prefix),{code:'invalid_response'});
    await assert.rejects(B.inspect(mock,scope,file.slice(0,-1)),{code:'invalid_input'});
    await assert.rejects(B.inspect(mock,scope,new Blob([file,chunks[1]])),{code:'invalid_response'});
    const denied={...mock,state:{phase:'ready',accountId:factor}};
    await assert.rejects(B.write(denied,scope,sink,{requestKey:id}),{code:'forbidden'});
});

test('segmented service export stops on uncertain RPC or sink failure and never emits a complete checkpoint',async()=>{
    const {SegmentedServiceBackup:B}=require('../../src/js/services/collaboration-client.js');
    const {scope,frames,mock}=syntheticServiceFrames(),seen=[];
    const broken={...mock,async rpc(name,args){if(name==='collab_next_segmented_service_export'&&args.expected_sequence===2)throw Error('network');return mock.rpc(name,args);}};
    await assert.rejects(B.write(broken,scope,{write:async()=>{}},{requestKey:id,checkpoint:c=>seen.push(c)}),/network/);
    assert.equal(seen.at(-1).sequence,1);assert.ok(seen.every(c=>!c.complete));
    let writes=0;
    await assert.rejects(B.write(mock,scope,{write:async()=>{if(++writes===3)throw Error('disk');}},{requestKey:id}),/disk/);
    await assert.rejects(B.write(mock,scope,{write:async()=>{}},{requestKey:id,cancelled:()=>true}),{code:'backup_cancelled'});
    const wrong={...mock,async rpc(name,args){if(name==='collab_inspect_segmented_service_frame')return {};return mock.rpc(name,args);}};
    const prefix=new Blob([new TextEncoder().encode(B.magic),B.frameBytes(frames[0])]);
    await assert.rejects(B.write(wrong,scope,{write:async()=>{}},{prefix}),{code:'invalid_response'});
});


test('segmented restore intake authenticates exact EOF, reuses the stage identity and never reports publication',async()=>{
    const {SegmentedServiceBackup:B}=require('../../src/js/services/collaboration-client.js');
    const {scope,frames,keys}=syntheticServiceFrames(),chunks=[new TextEncoder().encode(B.magic),...frames.map(f=>B.frameBytes(f))],file=new Blob(chunks);
    const counts=Object.fromEntries(keys.map(k=>[k,0]));let next=0,state='receiving',last=null,confirmations=0,starts=0;
    const stageId='82000000-0000-4000-8000-000000000091';
    const status=()=>({format:'zscore-service-restore-stage',version:2,session_id:stageId,backup_id:challenge,organization_id:factor,service_id:challenge,state,next_sequence:next,last_digest:last.digest,manifest_digest:state==='receiving'?null:last.digest,counts:{...counts},source_created_at:frames[0].created_at});
    const mock={state:{phase:'ready',accountId:id},async rpc(name,p){
        if(name==='collab_confirm_segmented_service_restore'){assert.equal(state,'sealed');assert.equal(p.manifest_digest,last.digest);confirmations++;state='staged';return status();}
        const f=p.envelope;assert.deepEqual(f,frames[f.sequence]);
        if(name==='collab_begin_segmented_service_restore'){assert.equal(p.request_key,id);starts++;}
        else{assert.equal(name,'collab_append_segmented_service_restore');assert.equal(p.target_session,stageId);}
        if(f.sequence>=next){assert.equal(f.sequence,next);next++;last=f;if(f.kind==='segment')counts[f.dataset]+=f.row_count;if(f.kind==='manifest')state='sealed';}
        return status();
    }};
    await assert.rejects(B.stage(mock,scope,new Blob(chunks.slice(0,4)),{requestKey:id}),{code:'invalid_response'});
    assert.equal(confirmations,0);assert.equal(next,3);
    await assert.rejects(B.stage(mock,scope,new Blob([file,chunks[1]]),{requestKey:id}),{code:'invalid_response'});
    assert.equal(state,'sealed');assert.equal(confirmations,0);
    const result=await B.stage(mock,scope,file,{requestKey:id});
    assert.equal(result.state,'staged');assert.equal(result.session_id,stageId);assert.equal(confirmations,1);assert.equal(starts,3);
    assert.deepEqual(result.counts,frames.at(-1).counts);
    assert.ok(!Object.hasOwn(result,'published'));
});


test('segmented restore plan preserves additional rows, checks exact totals and revision, and never publishes',async()=>{
    const {SegmentedServiceBackup:B}=require('../../src/js/services/collaboration-client.js');
    const {scope,keys,counts,frames}=syntheticServiceFrames();
    const session='82000000-0000-4000-8000-000000000091',planId='82000000-0000-4000-8000-000000000092';
    const stage={state:'staged',session_id:session,organization_id:factor,service_id:challenge,manifest_digest:frames.at(-1).digest,counts};
    const tables=Object.fromEntries(keys.map(k=>[k,{missing:0,matching:0,conflicts:0,additional:0,dependency_errors:0}]));
    const base={format:'zscore-service-restore-plan',version:2,plan_id:planId,session_id:session,organization_id:factor,service_id:challenge,manifest_digest:stage.manifest_digest,target_revision:id,phase:'stage',next_step:1,previous_digest:null,digest:'a'.repeat(64),tables,missing:0,matching:0,conflicts:0,additional:0,dependency_errors:0,eligible:false};
    const doneTables=structuredClone(tables);doneTables.lots.matching=64;doneTables.lots.missing=1;doneTables.contributions.matching=2;doneTables.lots.additional=3;
    const done={...base,phase:'done',next_step:2,previous_digest:base.digest,digest:'b'.repeat(64),tables:doneTables,missing:1,matching:66,additional:3,eligible:true};
    const seen=[];
    const mock={state:{phase:'ready',accountId:id},async rpc(name,p){
        seen.push(name);if(name==='collab_begin_segmented_restore_plan')return base;
        assert.equal(name,'collab_next_segmented_restore_plan');assert.equal(p.expected_step,1);assert.equal(p.previous_digest,base.digest);return done;
    }};
    assert.deepEqual(await B.plan(mock,scope,stage,{requestKey:id}),done);
    assert.deepEqual(seen,['collab_begin_segmented_restore_plan','collab_next_segmented_restore_plan']);
    const initial=B.planStatus(base,scope,stage);
    assert.throws(()=>B.planStatus({...done,target_revision:factor},scope,stage,initial),{code:'invalid_response'});
    assert.throws(()=>B.planStatus({...done,matching:67},scope,stage,initial),{code:'invalid_response'});
    assert.throws(()=>B.planStatus({...done,eligible:false},scope,stage,initial),{code:'invalid_response'});
    const conflict={...done,tables:{...doneTables,lots:{...doneTables.lots,missing:0,conflicts:1}},missing:0,conflicts:1,eligible:false};
    assert.equal(B.planStatus(conflict,scope,stage,initial).eligible,false);
});


test('segmented publication requires a complete matching safety plan and explicit confirmation, reconciles the original request',async()=>{
    const {SegmentedServiceBackup:B,validatedRpc}=require('../../src/js/services/collaboration-client.js');
    const {scope,keys,frames}=syntheticServiceFrames(),sourceId='82000000-0000-4000-8000-000000000091',safetyId='82000000-0000-4000-8000-000000000092',pId='82000000-0000-4000-8000-000000000093',spId='82000000-0000-4000-8000-000000000094';
    const mkStage=(sid,n)=>({state:'staged',session_id:sid,organization_id:factor,service_id:challenge,manifest_digest:frames.at(-1).digest,counts:Object.fromEntries(keys.map(k=>[k,k==='lots'?n:0]))});
    const mkPlan=(stage,pid,missing,matching,additional,digest)=>{
        const tables=Object.fromEntries(keys.map(k=>[k,{missing:k==='lots'?missing:0,matching:k==='lots'?matching:0,conflicts:0,additional:k==='lots'?additional:0,dependency_errors:0}]));
        return {format:'zscore-service-restore-plan',version:2,plan_id:pid,session_id:stage.session_id,organization_id:factor,service_id:challenge,manifest_digest:stage.manifest_digest,target_revision:id,phase:'done',next_step:10,previous_digest:'f'.repeat(64),digest,tables,missing,matching,additional,conflicts:0,dependency_errors:0,eligible:true};
    };
    const stage=mkStage(sourceId,2),safeStage=mkStage(safetyId,2),p=mkPlan(stage,pId,1,1,1,'a'.repeat(64)),sp=mkPlan(safeStage,spId,0,2,0,'b'.repeat(64));
    const receipt={format:'zscore-service-restore-publication',version:2,organization_id:factor,service_id:challenge,request_id:id,session_id:sourceId,plan_id:pId,plan_digest:p.digest,manifest_digest:p.manifest_digest,
        safety_session_id:safetyId,safety_plan_id:spId,safety_plan_digest:sp.digest,previous_revision:id,published_revision:factor,inserted:1,tables:Object.fromEntries(keys.map(k=>[k,k==='lots'?1:0])),created_at:'2026-12-06T00:00:00Z'};
    const calls=[];let lost=true;
    const mock={state:{phase:'ready',accountId:id},async rpc(name,args){validatedRpc(name,args);calls.push(name);if(name==='collab_publish_segmented_restore'&&lost){lost=false;throw Error('lost response');}return receipt;}};
    await assert.rejects(B.publish(mock,scope,stage,p,safeStage,sp,{requestKey:id}),{code:'invalid_input'});
    await assert.rejects(B.publish(mock,scope,stage,p,safeStage,{...sp,target_revision:factor},{requestKey:id,confirmed:true}),{code:'invalid_input'});
    const nonExact=mkPlan(safeStage,spId,0,2,1,'b'.repeat(64));
    await assert.rejects(B.publish(mock,scope,stage,p,safeStage,nonExact,{requestKey:id,confirmed:true}),{code:'invalid_input'});
    assert.equal(calls.length,0);
    await assert.rejects(B.publish(mock,scope,stage,p,safeStage,sp,{requestKey:id,confirmed:true}),/lost response/);
    assert.deepEqual(await B.publicationStatus(mock,scope,stage,p,safeStage,sp,{requestKey:id}),receipt);
    assert.deepEqual(calls,['collab_publish_segmented_restore','collab_segmented_restore_publication_receipt']);
    assert.deepEqual(await B.publish(mock,scope,stage,p,safeStage,sp,{requestKey:id,confirmed:true}),receipt);
    const params=B.publicationParams(scope,stage,p,safeStage,sp,id);
    assert.throws(()=>B.publicationReceipt({...receipt,inserted:2},scope,params,p),{code:'invalid_response'});
    assert.throws(()=>B.publicationReceipt({...receipt,request_id:factor},scope,params,p),{code:'invalid_response'});
    assert.throws(()=>B.publicationReceipt({...receipt,safety_plan_digest:'c'.repeat(64)},scope,params,p),{code:'invalid_response'});
    const absent={...mock,rpc:async()=>null};
    assert.equal(await B.publicationStatus(absent,scope,stage,p,safeStage,sp,{requestKey:id}),null);
});


test('multi-operation encrypted queue persists FIFO across reopen, rejects wrong scope and password, and retains uncertain requests',async()=>{
    const {DurableClinicalQueue:Q}=require('../../src/js/services/collaboration-client.js');
    const {indexedDB,IDBKeyRange}=require('fake-indexeddb');
    const oldDB=global.indexedDB,oldRange=global.IDBKeyRange;global.indexedDB=indexedDB;global.IDBKeyRange=IDBKeyRange;
    const scope={kind:'organization',accountId:id,organizationId:factor,serviceId:challenge},lot='82000000-0000-4000-8000-000000000095',password='synthetic queue phrase 123';
    const make=(key,operation='submit',reason=null)=>({account:id,org:factor,service:challenge,lot,name:'collab_change_shared_contribution',payload:{target_org:factor,target_service:challenge,target_contribution:lot,operation,expected_revision:1,new_observation:null,reason,request_key:key}});
    const a=make(crypto.randomUUID()),b=make(crypto.randomUUID(),'refuse','synthetic refusal'),c=make(crypto.randomUUID(),'archive','synthetic archive');
    try{
        let first,second;
        await Q.using(async store=>{
            first=await Q.enqueue(store,scope,lot,a,password);second=await Q.enqueue(store,scope,lot,b,password);
            assert.equal(first.sequence,1);assert.equal(second.sequence,2);
            assert.equal((await Q.enqueue(store,scope,lot,a,password)).token,first.token);
            await assert.rejects(Q.enqueue(store,scope,lot,{...a,payload:{...a.payload,expected_revision:2}},password),{code:'pending_request'});
            await assert.rejects(Q.enqueue(store,scope,lot,c,'different synthetic password'),{code:'recovery_invalid'});
            await assert.rejects(Q.enqueue(store,scope,lot,{...c,payload:{...c.payload,target_service:factor}},password),{code:'forbidden'});
            assert.equal(await Q.status(store,{...scope,accountId:factor},lot),false);
            const slot=await Q.slot(scope,lot),raw=await store.peek(slot);
            assert.deepEqual(Object.keys(raw).sort(),['blob','requestHash','scope','sequence','token']);
            const bytes=await raw.blob.text();assert.ok(!bytes.includes(a.payload.target_contribution)&&!bytes.includes(password));
        });
        await Q.using(async store=>{
            assert.deepEqual((await Q.peek(store,scope,lot,password)).item,a);
            const calls=[];let mode='network';
            const mock={state:{phase:'ready',accountId:id},async rpc(name,p){calls.push(p.request_key);if(mode==='network')throw Error('lost response');return {request:p.request_key,confirmed:mode==='ok'};}};
            const verify=(r,item)=>r.confirmed===true&&r.request===item.payload.request_key;
            await assert.rejects(Q.replayNext(store,mock,scope,lot,password,{verify}),{code:'invalid_input'});
            await assert.rejects(Q.replayNext(store,mock,scope,lot,password,{confirmed:true,verify}),/lost response/);
            mode='invalid';await assert.rejects(Q.replayNext(store,mock,scope,lot,password,{confirmed:true,verify}),{code:'invalid_response'});
            assert.deepEqual((await Q.peek(store,scope,lot,password)).item,a);
            mode='ok';assert.equal((await Q.replayNext(store,mock,scope,lot,password,{confirmed:true,verify})).removed,true);
            assert.deepEqual(calls,[a.payload.request_key,a.payload.request_key,a.payload.request_key]);
            assert.deepEqual((await Q.peek(store,scope,lot,password)).item,b);
            assert.equal(await store.removeHead(await Q.slot(scope,lot),first.sequence,first.token,first.requestHash),false);
            assert.equal((await Q.replayNext(store,mock,scope,lot,password,{confirmed:true,verify})).requestKey,b.payload.request_key);
            assert.equal(await Q.status(store,scope,lot),false);
            assert.equal((await Q.enqueue(store,scope,lot,c,password)).sequence,3);
        });
    }finally{global.indexedDB=oldDB;global.IDBKeyRange=oldRange;}
});

test('concurrent first queue writers cannot mix passphrases and cannot silently drop the losing request',async()=>{
    const {DurableClinicalQueue:Q}=require('../../src/js/services/collaboration-client.js');
    const {indexedDB,IDBKeyRange}=require('fake-indexeddb');
    const oldDB=global.indexedDB,oldRange=global.IDBKeyRange;global.indexedDB=indexedDB;global.IDBKeyRange=IDBKeyRange;
    const scope={kind:'organization',accountId:id,organizationId:factor,serviceId:challenge},lot='82000000-0000-4000-8000-000000000096';
    const make=()=>({account:id,org:factor,service:challenge,lot,name:'collab_change_shared_contribution',payload:{target_org:factor,target_service:challenge,target_contribution:lot,operation:'submit',expected_revision:1,new_observation:null,reason:null,request_key:crypto.randomUUID()}});
    const items=[make(),make()],phrases=['first synthetic phrase','second synthetic phrase'];
    try{
        const settled=await Promise.allSettled(items.map((item,i)=>Q.using(store=>Q.enqueue(store,scope,lot,item,phrases[i]))));
        assert.equal(settled.filter(x=>x.status==='fulfilled').length,1);
        const i=settled.findIndex(x=>x.status==='fulfilled');
        assert.ok(['queue_changed','recovery_invalid'].includes(settled[1-i].reason.code));
        await Q.using(async store=>{
            assert.deepEqual((await Q.peek(store,scope,lot,phrases[i])).item,items[i]);
            await assert.rejects(Q.peek(store,scope,lot,phrases[1-i]),{code:'recovery_invalid'});
            assert.equal((await Q.enqueue(store,scope,lot,items[1-i],phrases[i])).sequence,2);
        });
    }finally{global.indexedDB=oldDB;global.IDBKeyRange=oldRange;}
});


test('native segmented save closes only after final manifest and aborts on write, close or scope failure',async()=>{
    const {SegmentedServiceBackup:B}=require('../../src/js/services/collaboration-client.js');
    const {scope,frames,mock}=syntheticServiceFrames();
    const fixture=(failure=null)=>{
        let writes=0;const calls=[],chunks=[];
        const handle={async createWritable(options){assert.deepEqual(options,{keepExistingData:false});calls.push('open');return {
            async write(bytes){calls.push('write');if(failure==='write'&&++writes===3)throw Error('disk');chunks.push(bytes);},
            async close(){calls.push('close');if(failure==='close')throw Error('close failed');},
            async abort(){calls.push('abort');}
        };}};
        return {handle,calls,chunks};
    };
    const good=fixture();
    const manifest=await B.writeFile(mock,scope,good.handle,{requestKey:id});
    assert.equal(manifest.digest,frames.at(-1).digest);
    assert.equal(good.calls.at(-1),'close');assert.ok(!good.calls.includes('abort'));
    assert.equal((await B.inspect(mock,scope,new Blob(good.chunks))).digest,manifest.digest);
    for(const failure of ['write','close']){
        const bad=fixture(failure);
        await assert.rejects(B.writeFile(mock,scope,bad.handle,{requestKey:id}),/disk|close failed/);
        assert.equal(bad.calls.at(-1),'abort');
        if(failure==='write')assert.ok(!bad.calls.includes('close'));
    }
    const cancelled=fixture();let stop=false;
    await assert.rejects(B.writeFile(mock,scope,cancelled.handle,{requestKey:id,cancelled:()=>stop,progress:()=>{stop=true;}}),{code:'backup_cancelled'});
    assert.equal(cancelled.calls.at(-1),'abort');assert.ok(!cancelled.calls.includes('close'));
    const denied=fixture();
    await assert.rejects(B.writeFile({...mock,state:{phase:'ready',accountId:factor}},scope,denied.handle,{requestKey:id}),{code:'forbidden'});
    assert.equal(denied.calls.length,0);
});


test('queue replay refuses changed preview and revoked authorization before transport',async()=>{
    const {DurableClinicalQueue:Q}=require('../../src/js/services/collaboration-client.js');
    const {indexedDB,IDBKeyRange}=require('fake-indexeddb');
    const oldDB=global.indexedDB,oldRange=global.IDBKeyRange;global.indexedDB=indexedDB;global.IDBKeyRange=IDBKeyRange;
    const scope={kind:'organization',accountId:id,organizationId:factor,serviceId:challenge},lot='82000000-0000-4000-8000-000000000097',password='synthetic queue phrase 123';
    const item={account:id,org:factor,service:challenge,lot,name:'collab_change_shared_contribution',payload:{target_org:factor,target_service:challenge,target_contribution:lot,operation:'submit',expected_revision:1,new_observation:null,reason:null,request_key:crypto.randomUUID()}};
    try{await Q.using(async store=>{
        const saved=await Q.enqueue(store,scope,lot,item,password);let calls=0;
        const mock={state:{phase:'ready',accountId:id},async rpc(){calls++;return {};}};
        const options={confirmed:true,verify:()=>true};
        await assert.rejects(Q.replayNext(store,mock,scope,lot,password,{...options,expectedToken:crypto.randomUUID()}),{code:'queue_changed'});
        await assert.rejects(Q.replayNext(store,mock,scope,lot,password,{...options,expectedToken:saved.token,authorize:()=>false}),{code:'forbidden'});
        assert.equal(calls,0);assert.equal((await Q.peek(store,scope,lot,password)).token,saved.token);
    });}finally{global.indexedDB=oldDB;global.IDBKeyRange=oldRange;}
});


test('segmented stage cancellation loops bounded purges and never reports incomplete cleanup as complete',async()=>{
    const {SegmentedServiceBackup:B}=require('../../src/js/services/collaboration-client.js'),{scope}=syntheticServiceFrames();
    const progress=[];let calls=0;
    const mock={state:{phase:'ready',accountId:id},async rpc(name,p){assert.equal(name,'collab_cancel_segmented_service_restore');assert.equal(p.target_session,id);calls++;return {session_id:id,removed_rows:calls===3?1:256,removed_frames:0,remaining:calls<3};}};
    assert.deepEqual(await B.cancelStage(mock,scope,id,{maxSteps:2,progress:p=>progress.push(p)}),{rows:512,frames:0,remaining:true});
    assert.deepEqual(await B.cancelStage(mock,scope,id),{rows:1,frames:0,remaining:false});
    assert.equal(calls,3);assert.equal(progress.length,2);
    const stuck={...mock,rpc:async()=>({session_id:id,removed_rows:0,removed_frames:0,remaining:true})};
    await assert.rejects(B.cancelStage(stuck,scope,id),{code:'invalid_response'});
    let stop=false;calls=0;
    await assert.rejects(B.cancelStage(mock,scope,id,{cancelled:()=>stop,progress:()=>{stop=true;}}),{code:'backup_cancelled'});
    assert.equal(calls,1);
});

test('notification contract rejects cross-scope, arbitrary clinical fields and unauthorized review counts',()=>{
    const {safeServiceNotifications:S,validatedRpc}=require('../../src/js/services/collaboration-client.js'),{scope}=syntheticServiceFrames();
    const params={target_org:factor,target_service:challenge,from_date:'2026-12-01',page_size:1};
    const item={kind:'contribution_validated',object_id:id,revision:2,created_at:'2026-12-05T10:00:00Z'};
    const result={organization_id:factor,service_id:challenge,account_id:id,from_date:params.from_date,truncated:false,items:[item],pending_transfers:null,pending_contributions:null};
    assert.deepEqual(validatedRpc('collab_service_notification_feed',params),params);
    assert.deepEqual(S(result,scope,params,false),result);
    assert.throws(()=>S({...result,account_id:factor},scope,params,false),{code:'invalid_response'});
    assert.throws(()=>S({...result,pending_transfers:2},scope,params,false),{code:'invalid_response'});
    assert.throws(()=>S({...result,items:[{...item,reason:'private text'}]},scope,params,false),{code:'invalid_response'});
    assert.throws(()=>S({...result,items:[{...item,kind:'arbitrary_message'}]},scope,params,false),{code:'invalid_response'});
    assert.throws(()=>S({...result,items:[{...item,created_at:'2026-11-30T00:00:00Z'}]},scope,params,false),{code:'invalid_response'});
    assert.deepEqual(S({...result,pending_transfers:2,pending_contributions:3},scope,params,true).pending_transfers,2);
});


test('restore checkpoint preserves original identities across reopen and interrupted cancellation without storing archive data',async()=>{
    const {SegmentedRestoreCheckpoint:C}=require('../../src/js/services/collaboration-client.js');
    const {scope,frames}=syntheticServiceFrames(),manifest=frames.at(-1);
    const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
    const locks={async request(k,o,fn){assert.equal(o.mode,'exclusive');return fn();}};
    const options={storage,locks};let first;
    await C.run(scope,manifest,(saved,update)=>{first=saved;update({session:id});},options);
    await C.run(scope,manifest,(saved,update)=>{assert.equal(saved.stageKey,first.stageKey);assert.equal(saved.planKey,first.planKey);assert.equal(saved.session,id);update({cancelling:true});},options);
    await C.run(scope,manifest,(saved,update,clear)=>{assert.equal(saved.cancelling,true);assert.throws(()=>update({cancelling:false}),{code:'recovery_invalid'});clear();},options);
    assert.equal(map.size,0);
    await C.run(scope,manifest,(saved)=>{assert.notEqual(saved.stageKey,first.stageKey);},options);
    assert.ok(!JSON.stringify([...map]).includes(scope.accountId));
    await assert.rejects(C.run(scope,manifest,()=>assert.fail('must not stage'),{storage:{...storage,setItem(){throw Error('quota');}},locks}),{code:'recovery_storage'});
});

test('segmented safety reread authenticates actual bytes and rejects a different manifest',async()=>{
    const {SegmentedServiceBackup:B}=require('../../src/js/services/collaboration-client.js');
    const {scope,frames,mock}=syntheticServiceFrames();
    const chunks=[new TextEncoder().encode(B.magic),...frames.map(f=>B.frameBytes(f))],file=new Blob(chunks);
    const expected=frames.at(-1);
    assert.equal((await B.verifySafetyFile(mock,scope,file,expected)).digest,expected.digest);
    await assert.rejects(B.verifySafetyFile(mock,scope,file,{...expected,digest:'a'.repeat(64)}),{code:'invalid_input'});
    await assert.rejects(B.verifySafetyFile(mock,scope,new Blob(chunks.slice(0,-1)),expected),{code:'invalid_response'});
});


test('ordinary queue write reserves an empty head and retains a confirmed reply if local cleanup fails',async()=>{
    const {DurableClinicalQueue:Q}=require('../../src/js/services/collaboration-client.js');
    const {indexedDB,IDBKeyRange}=require('fake-indexeddb');
    const oldDB=global.indexedDB,oldRange=global.IDBKeyRange;global.indexedDB=indexedDB;global.IDBKeyRange=IDBKeyRange;
    const scope={kind:'organization',accountId:id,organizationId:factor,serviceId:challenge},lot=crypto.randomUUID(),secret='synthetic queue passphrase';
    const make=()=>({account:id,org:factor,service:challenge,lot,name:'collab_change_shared_contribution',payload:{target_org:factor,target_service:challenge,target_contribution:lot,operation:'submit',expected_revision:1,new_observation:null,reason:null,request_key:crypto.randomUUID()}});
    const a=make(),b=make();
    try{
        await Q.using(async store=>{
            const head=await Q.enqueue(store,scope,lot,a,secret,{requireEmpty:true});
            await assert.rejects(Q.enqueue(store,scope,lot,b,secret,{requireEmpty:true}),{code:'pending_request'});
            const failing={peek:store.peek.bind(store),async removeHead(){throw Error('storage failure');}};
            const calls=[],client={state:{phase:'ready',accountId:id},async rpc(n,p){calls.push(p.request_key);return {confirmed:true};}};
            const res=await Q.replayNext(failing,client,scope,lot,secret,{confirmed:true,expectedToken:head.token,verify:r=>r.confirmed});
            assert.equal(res.removed,false);assert.deepEqual(calls,[a.payload.request_key]);assert.equal(res.response.confirmed,true);
            assert.equal((await Q.peek(store,scope,lot,secret)).item.payload.request_key,a.payload.request_key);
            assert.equal((await Q.replayNext(store,client,scope,lot,secret,{confirmed:true,expectedToken:head.token,verify:r=>r.confirmed})).removed,true);
            assert.equal(await Q.status(store,scope,lot),false);
        });
    }finally{global.indexedDB=oldDB;global.IDBKeyRange=oldRange;}
});


test('scoped transition transport preserves encrypted legacy request identity and has no unbound fallback',async()=>{
    const {scopedClinicalTransport:T}=require('../../src/js/services/collaboration-client.js');
    const scope={kind:'organization',accountId:id,organizationId:factor,serviceId:challenge},lot=crypto.randomUUID();
    const item={account:id,org:factor,service:challenge,lot,name:'collab_change_shared_contribution',payload:{target_org:factor,target_service:challenge,target_contribution:id,operation:'submit',expected_revision:1,new_observation:null,reason:null,request_key:crypto.randomUUID()}};
    const calls=[],client={async rpc(name,args){calls.push([name,args]);throw Error('candidate unavailable');}};
    await assert.rejects(T(client,scope,lot,item),/candidate unavailable/);
    assert.deepEqual(calls,[['collab_change_shared_contribution_in_lot',{...item.payload,target_lot:lot}]]);
    assert.equal(item.payload.target_lot,undefined);
    await assert.rejects(T(client,scope,id,item),{code:'forbidden'});assert.equal(calls.length,1);
});

test('publication journal survives reopen, rejects changed intent and requires matching receipt before removal',async()=>{
    const {SegmentedPublicationJournal:J}=require('../../src/js/services/collaboration-client.js');
    const {scope,keys}=syntheticServiceFrames();
    const refs={target_session:crypto.randomUUID(),target_plan:crypto.randomUUID(),expected_digest:'a'.repeat(64),target_safety_session:crypto.randomUUID(),target_safety_plan:crypto.randomUUID(),expected_safety_digest:'b'.repeat(64),request_key:crypto.randomUUID()};
    const record={refs,manifest:'c'.repeat(64),revision:id,counts:Object.fromEntries(keys.map(k=>[k,k==='lots'?1:0]))};
    const receipt={format:'zscore-service-restore-publication',version:2,organization_id:scope.organizationId,service_id:scope.serviceId,request_id:refs.request_key,session_id:refs.target_session,plan_id:refs.target_plan,plan_digest:refs.expected_digest,manifest_digest:record.manifest,safety_session_id:refs.target_safety_session,safety_plan_id:refs.target_safety_plan,safety_plan_digest:refs.expected_safety_digest,previous_revision:id,published_revision:factor,inserted:1,tables:record.counts,created_at:'2026-12-06T00:00:00Z'};
    const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)},locks={async request(k,o,fn){return fn();}};
    const opts={storage,locks};let calls=[],lost=true;
    const client={state:{phase:'ready',accountId:scope.accountId},async rpc(n,p){calls.push([n,p]);if(lost){lost=false;throw Error('lost');}return receipt;}};
    await assert.rejects(J.run(scope,async(saved,reserve)=>{assert.equal(saved,null);await J.request(client,scope,reserve(record),{publish:true,confirmed:true});},opts),/lost/);
    await J.run(scope,async(saved,reserve,ack)=>{assert.deepEqual(saved,record);assert.throws(()=>reserve({...record,refs:{...refs,request_key:id}}),{code:'pending_request'});assert.throws(()=>ack({...receipt,inserted:2}),{code:'invalid_response'});assert.deepEqual(await J.request(client,scope,saved),receipt);ack(receipt);},opts);
    assert.equal(map.size,0);assert.deepEqual(calls.map(x=>x[0]),['collab_publish_segmented_restore','collab_segmented_restore_publication_receipt']);
});


test('paged notification response keeps own read state, cursor, review bounds and no clinical fields',()=>{
    const {safeServiceNotificationPage:P,validatedRpc:V}=require('../../src/js/services/collaboration-client.js');
    const scope={kind:'organization',accountId:id,organizationId:factor,serviceId:challenge};
    const params={target_org:factor,target_service:challenge,from_date:'2026-12-01',page_size:1,after_kind:null,after_object:null,after_revision:null};
    const item={kind:'contribution_validated',object_id:id,revision:3,created_at:'2026-12-06T00:00:00Z',read:false};
    const data={organization_id:factor,service_id:challenge,account_id:id,from_date:params.from_date,truncated:true,items:[item],pending_transfers:null,pending_contributions:null,only_unread:true,unread_count:2};
    assert.deepEqual(V('collab_service_notification_page',params),params);
    assert.equal(P(data,scope,params,false).items[0].read,false);
    assert.throws(()=>V('collab_service_notification_page',{...params,after_kind:item.kind}),{code:'invalid_input'});
    assert.throws(()=>P(data,scope,{...params,after_kind:item.kind,after_object:item.object_id,after_revision:item.revision},false),{code:'invalid_response'});
    assert.throws(()=>P({...data,items:[{...item,read:true}]},scope,params,false),{code:'invalid_response'});
    assert.throws(()=>P({...data,items:[{...item,observation:{}}]},scope,params,false),{code:'invalid_response'});
    assert.throws(()=>P({...data,unread_count:0},scope,params,false),{code:'invalid_response'});
    assert.throws(()=>P({...data,pending_contributions:1},scope,params,false),{code:'invalid_response'});
    assert.throws(()=>P({...data,account_id:factor},scope,params,false),{code:'invalid_response'});
    const mark={target_org:factor,target_service:challenge,event_kind:item.kind,event_object:id,event_revision:3,mark_read:true};
    assert.deepEqual(V('collab_set_service_notification_read',mark),mark);
    assert.throws(()=>V('collab_set_service_notification_read',{...mark,mark_read:'true'}),{code:'invalid_input'});
    assert.deepEqual(V('collab_my_pending_invitation_count',{}),{});
    assert.throws(()=>V('collab_my_pending_invitation_count',{email:'other@example.invalid'}),{code:'invalid_input'});
});

test('terminal abandonment requires explicit confirmation and exact scoped outcome before journal cleanup',async()=>{
    const {SegmentedPublicationJournal:J,validatedRpc:V}=require('../../src/js/services/collaboration-client.js');
    const {scope,keys}=syntheticServiceFrames();
    const refs={target_session:crypto.randomUUID(),target_plan:crypto.randomUUID(),expected_digest:'a'.repeat(64),target_safety_session:crypto.randomUUID(),target_safety_plan:crypto.randomUUID(),expected_safety_digest:'b'.repeat(64),request_key:crypto.randomUUID()};
    const record={refs,manifest:'c'.repeat(64),revision:id,counts:Object.fromEntries(keys.map(k=>[k,0]))};
    const terminal={format:'zscore-service-restore-abandoned',version:2,organization_id:scope.organizationId,service_id:scope.serviceId,account_id:scope.accountId,refs,created_at:'2026-12-07T00:00:00Z'};
    const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)},locks={async request(k,o,fn){return fn();}};
    const opts={storage,locks};let result=null,calls=0;
    const client={state:{phase:'ready',accountId:scope.accountId},async rpc(n,p){assert.equal(n,'collab_segmented_restore_terminal');V(n,p);calls++;return result;}};
    await J.run(scope,async(saved,reserve,ack)=>{reserve(record);await assert.rejects(J.terminal(client,scope,record,{abandon:true}),{code:'invalid_input'});assert.equal(calls,0);assert.equal(await J.terminal(client,scope,record),null);assert.throws(()=>ack(null),{code:'invalid_response'});},opts);
    assert.equal(map.size,1);
    await J.run(scope,async(saved,reserve,ack)=>{assert.deepEqual(saved,record);assert.throws(()=>ack({...terminal,account_id:crypto.randomUUID()}),{code:'invalid_response'});assert.throws(()=>ack({...terminal,refs:{...refs,request_key:crypto.randomUUID()}}),{code:'invalid_response'});result=terminal;assert.deepEqual(await J.terminal(client,scope,saved,{abandon:true,confirmed:true}),terminal);ack(terminal);},opts);
    assert.equal(map.size,0);
});

test('H25 detail filter RPC accepts only bounded dates and exact filter fields',()=>{
 const p={target_org:id,target_service:factor,from_date:'2026-12-01',to_date:'2026-12-08',target_lot:null,target_member:id,current_status:'validated',event_action:'validate'};
 assert.deepEqual(validatedRpc('collab_service_activity_detail',p),p);
 for(const bad of [{...p,actor_id:id},{...p,event_action:'edit'},{...p,current_status:'draft'},{...p,to_date:'2028-01-01'}])assert.throws(()=>validatedRpc('collab_service_activity_detail',bad),{code:'invalid_input'});
});

test('email OTP supports all provider lengths with leading zeros, TOTP and nonce stay strict',async()=>{
 for(const purpose of ['signup','recovery'])for(const n of [6,7,8,9,10]){
  const {client,calls}=fixture();const token='0'+'1'.repeat(n-1);
  await client.verifyEmailCode('test@example.invalid',token,purpose);
  assert.equal(calls.find(x=>x[0]==='otp')[1].token,token);
  assert.equal(calls.find(x=>x[0]==='otp')[1].type,purpose==='signup'?'email':'recovery');
 }
 for(const code of ['12345','12345678901','12 3456','12345a','１２３４５６',123456]){
  const {client,calls}=fixture();await assert.rejects(client.verifyEmailCode('test@example.invalid',code,'signup'),{code:'invalid_input'});assert.equal(calls.length,0);
 }
 const {client,calls}=fixture();await client.signIn('test@example.invalid','test-password');
 for(const n of [7,8,9,10])await assert.rejects(client.verifyTotp(factor,'1'.repeat(n)),{code:'invalid_input'});
 assert.equal(calls.filter(x=>x[0]==='verify').length,0);
 await client.verifyTotp(factor,'012345');assert.equal(client.state.phase,'ready');
 for(const n of [7,9,10])await assert.rejects(client.changePassword('new-test-password','1'.repeat(n)),{code:'invalid_input'});
});

test('email change rejects AAL1, binds exact account and pending addresses, retains partial confirmation then revokes sessions',async()=>{
 const a=fixture();await a.client.signIn('old@example.invalid','test-password');await assert.rejects(a.client.requestEmailChange('new@example.invalid'),{code:'mfa_required'});assert(!a.calls.some(x=>x[0]==='update'));
 const {client,sdk,calls}=fixture({aal:'aal2'});let email='old@example.invalid',pending=null,first=false;
 sdk.auth.getUser=async()=>ok({user:{id,email,new_email:pending,email_confirmed_at:'now',is_anonymous:false}});
 sdk.auth.updateUser=async p=>{calls.push(['update',p]);pending=p.email;return ok({});};
 sdk.auth.verifyOtp=async p=>{calls.push(['otp',p]);if(!first){first=true;return ok({user:null,session:null});}email=pending;pending=null;return ok({user:{id}});};
 await client.signIn(email,'test-password');await assert.rejects(client.requestEmailChange(email),{code:'invalid_input'});
 const ctx=await client.requestEmailChange('new@example.invalid');assert.equal(ctx.current,email);assert.equal(ctx.pending,'new@example.invalid');
 await assert.rejects(client.requestEmailChange('other@example.invalid'),{code:'email_change_uncertain'});
 await assert.rejects(client.confirmEmailChange('old','12345678',{...ctx,accountId:factor}),{code:'email_change_uncertain'});
 await assert.rejects(client.confirmEmailChange('old','12345',ctx),{code:'invalid_input'});assert.equal(calls.filter(x=>x[0]==='otp').length,0);
 assert.equal((await client.confirmEmailChange('old','01234567',ctx)).completed,false);assert.equal(client.state.phase,'ready');
 assert.equal((await client.confirmEmailChange('new','0123456789',ctx)).completed,true);assert.equal(client.state.phase,'signed_out');assert.deepEqual(calls.at(-1),['logout',{scope:'global'}]);
});

test('session backup schedule is opt-in, scope bound, no traffic before due or after stop',async()=>{
 const {AutomaticServiceBackup}=require('../../src/js/services/collaboration-client.js');
 const scope={kind:'organization',accountId:id,organizationId:factor,serviceId:challenge};
 let calls=0;const directory={kind:'directory',getFileHandle:async()=>{calls++;throw Error('unexpected file access');}};
 const job=new AutomaticServiceBackup(scope,directory,24,1000);
 const locks={request:async()=>{calls++;return null;}},client={state:{phase:'ready',accountId:id}};
 assert.equal(await job.tick(client,{active:()=>true,clock:()=>999,locks}),null);
 assert.equal(await job.tick(client,{active:()=>false,clock:()=>1000,locks}),null);
 assert.equal(await job.tick({state:{phase:'ready',accountId:factor}},{active:()=>true,clock:()=>1000,locks}),null);
 assert.equal(calls,0);job.stop();assert.equal(await job.tick(client,{active:()=>true,clock:()=>1000,locks}),null);assert.equal(calls,0);
 assert.throws(()=>new AutomaticServiceBackup(scope,directory,0),{code:'invalid_input'});
});

test('TOTP enrollment accepts SDK SVGo XML/comment preamble and encodes QR locally',async()=>{const svg='<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="3" height="3" fill="black"/></svg>',xml='<?xml version="1.0"?>\n<!-- Generated by SVGo -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n'+svg;for(const input of [svg,'data:image/svg+xml;utf-8,'+xml,'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml)]){const {client,sdk}=fixture();sdk.auth.mfa.listFactors=async()=>ok({totp:[]});sdk.auth.mfa.enroll=async()=>ok({id:factor,totp:{secret:'AAAAAAAAAAAAAAAA',qr_code:input}});await client.signIn('test@example.invalid','test-password');const enrolled=await client.enrollTotp();assert.equal(enrolled.qr,'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg));}for(const input of ['https://example.invalid/qr','<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///secret">]>'+svg]){const {client,sdk}=fixture();sdk.auth.mfa.listFactors=async()=>ok({totp:[]});sdk.auth.mfa.enroll=async()=>ok({id:factor,totp:{secret:'AAAAAAAAAAAAAAAA',qr_code:input}});await client.signIn('test@example.invalid','test-password');assert.equal((await client.enrollTotp()).qr,undefined);}});


test('password change preserves server reauthentication errors, requires verified MFA, and sends no nonce unless supplied',async()=>{const {client,sdk,calls}=fixture({aal:'aal2'});let sends=0;sdk.auth.reauthenticate=async()=>{sends++;return ok({});};sdk.auth.updateUser=async p=>{calls.push(['update',p]);return p.nonce==='01234567'?ok({}):{error:{code:p.nonce?'reauthentication_not_valid':'reauthentication_needed'}};};await client.signIn('test@example.invalid','test-password');await assert.rejects(client.changePassword('new-test-password'),{code:'reauthentication_needed'});assert.equal(client.state.phase,'ready');assert.equal(sends,0);assert.equal('nonce' in calls.find(c=>c[0]==='update')[1],false);await client.requestReauthentication();assert.equal(sends,1);await assert.rejects(client.changePassword('new-test-password','11111111'),{code:'reauthentication_not_valid'});assert.equal(client.state.phase,'ready');await client.changePassword('new-test-password','01234567');assert.equal(client.state.phase,'signed_out');assert.deepEqual(calls.filter(c=>c[0]==='logout').map(c=>c[1]),[{scope:'global'}]);const a=fixture();let blocked=0;a.sdk.auth.reauthenticate=async()=>{blocked++;return ok({});};await a.client.signIn('test@example.invalid','test-password');await assert.rejects(a.client.requestReauthentication(),{code:'mfa_required'});assert.equal(blocked,0);});

test('password recovery reauthentication keeps the same verified-factor gate as password update',async()=>{const {client,sdk}=fixture();let sent=0;sdk.auth.reauthenticate=async()=>{sent++;return ok({});};await client.verifyEmailCode('test@example.invalid','123456','recovery');await assert.rejects(client.requestReauthentication(),{code:'mfa_required'});assert.equal(sent,0);await client.verifyTotp(factor,'123456');await client.requestReauthentication();assert.equal(sent,1);assert.equal(client.state.phase,'recovery');});


test('account password minimum eight accepts numeric and weak values without composition rules',async()=>{const {client,calls}=fixture();await assert.rejects(client.signUp('test@example.invalid','1234567','fr'),{code:'invalid_input'});for(const p of ['00000000','12345678','abcdefgh','A1!abcde1234']){await client.signUp('test@example.invalid',p,'fr');assert.equal(calls.filter(c=>c[0]==='signup').at(-1)[1].password,p);}const a=fixture({aal:'aal2'});await a.client.signIn('test@example.invalid','legacy');await assert.rejects(a.client.changePassword('1234567'),{code:'invalid_input'});await a.client.changePassword('00000000');assert.equal(a.calls.find(c=>c[0]==='update')[1].password,'00000000');});


test('optional MFA: confirmed account without factors may collaborate and change password without AAL2',async()=>{const {client,sdk,calls}=fixture();sdk.auth.mfa.listFactors=async()=>ok({all:[],totp:[]});sdk.auth.reauthenticate=async()=>ok({});await client.signIn('test@example.invalid','12345678');assert.deepEqual(client.state,{phase:'ready',accountId:id,aal:'aal1'});await client.rpc('collab_platform_is_admin');await client.requestReauthentication();await client.changePassword('12345678');assert.equal(client.state.phase,'signed_out');assert(calls.some(c=>c[0]==='rpc'));});
test('optional MFA does not bypass an enrolled factor and checks fresh state on each RPC',async()=>{const {client,sdk,calls}=fixture();let factors=[];sdk.auth.mfa.listFactors=async()=>ok({all:factors,totp:factors});await client.signIn('test@example.invalid','12345678');factors=[{id:factor,status:'verified'}];await assert.rejects(client.rpc('collab_platform_is_admin'),{code:'mfa_required'});assert(!calls.some(c=>c[0]==='rpc'));});


test('dashboard account email comes from confirmed provider identity and clears on sign-out',async()=>{const {client,sdk}=fixture({aal:'aal2'});sdk.auth.getUser=async()=>ok({user:{id,email:'verified@example.invalid',email_confirmed_at:'now',is_anonymous:false}});await client.signIn('input@example.invalid','test-password');assert.equal(client.accountEmail,'verified@example.invalid');await client.signOut();assert.equal(client.accountEmail,null);});


// Browser storage is injected; only the official SDK's account session key is durable.
function durableFixture(backing,{aal='aal1',verified=false,network=false,revoked=false,logoutOk=false}={}){
 const calls=[];let options,created=0;const account={id,email:'test@example.invalid',email_confirmed_at:'now',is_anonymous:false};
 const session={access_token:'synthetic-access',refresh_token:'synthetic-refresh',user:account};
 const ok=data=>({data,error:null});
 const sdk={auth:{
   signInWithPassword:async()=>{calls.push('signin');options.storage?.setItem(options.storageKey,JSON.stringify(session));return ok({session});},
   getSession:async()=>{calls.push('getSession');const raw=options.storage?.getItem(options.storageKey);return ok({session:raw?JSON.parse(raw):null});},
   refreshSession:async()=>{calls.push('refreshSession');if(network)return {error:{name:'AuthRetryableFetchError'}};if(revoked)return {error:{code:'refresh_token_not_found'}};return ok({session});},
   getUser:async()=>{calls.push('getUser');return ok({user:account});},
   verifyOtp:async()=>{calls.push('otp');options.storage?.setItem(options.storageKey,JSON.stringify(session));return ok({session});},
   signOut:async()=>{calls.push('logout');if(logoutOk){options.storage?.removeItem(options.storageKey);return ok({});}return {error:{message:'synthetic remote failure'}};},
   stopAutoRefresh:()=>{},
   mfa:{getAuthenticatorAssuranceLevel:async()=>ok({currentLevel:aal}),listFactors:async()=>ok({all:verified?[{id:factor,status:'verified'}]:[],totp:verified?[{id:factor,status:'verified'}]:[]})}
 },rpc:async()=>{calls.push('rpc');return ok(true);}};
 const client=new CollaborationClient({publishableKey:'sb_publishable_synthetic_only_1234567890',authStorage:backing,createClient:(_url,_key,o)=>{created++;options=o.auth;return sdk;}});
 return {client,calls,get options(){return options;},get created(){return created;}};
}
function fakeAuthStorage(){const data=new Map();return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};}
test('browser login persists only scoped SDK session, restores via server and renews on reload',async()=>{
 const storage=fakeAuthStorage();storage.setItem('unrelated-personal-data','keep');
 const a=durableFixture(storage);await a.client.signIn('test@example.invalid','12345678');
 assert.equal(a.options.persistSession,true);assert.equal(a.options.autoRefreshToken,true);assert.equal(a.options.detectSessionInUrl,false);
 assert(a.client.hasStoredSession);a.options.storage.setItem('unrelated-personal-data','do not overwrite');assert.equal(storage.getItem('unrelated-personal-data'),'keep');
 const b=durableFixture(storage);assert.equal(b.client.state.phase,'signed_out');await b.client.restoreSession();assert.equal(b.client.state.phase,'ready');assert.deepEqual(b.calls.slice(0,3),['getSession','refreshSession','getUser']);await b.client.rpc('collab_platform_is_admin');
 await assert.rejects(b.client.signOut(),{code:'remote_signout_unconfirmed'});assert.equal(b.client.hasStoredSession,false);assert.equal(storage.getItem('unrelated-personal-data'),'keep');
 b.options.storage.setItem(b.options.storageKey,'late refresh');assert.equal(b.client.hasStoredSession,false);
 assert.equal((await durableFixture(storage).client.restoreSession()).phase,'signed_out');
});
test('restoration rejects revoked sessions and honors MFA, temporary network failure preserves only stored tokens',async()=>{
 const storage=fakeAuthStorage(),a=durableFixture(storage);await a.client.signIn('test@example.invalid','12345678');
 const offline=durableFixture(storage,{network:true});await assert.rejects(offline.client.restoreSession(),{code:'network_unavailable'});assert.equal(offline.client.state.phase,'signed_out');assert(offline.client.hasStoredSession);
 const mfa=durableFixture(storage,{verified:true});await mfa.client.restoreSession();assert.equal(mfa.client.state.phase,'mfa_required');await assert.rejects(mfa.client.rpc('collab_platform_is_admin'),{code:'mfa_required'});
 const revoked=durableFixture(storage,{revoked:true});await assert.rejects(revoked.client.restoreSession(),{code:'authentication_failed'});assert.equal(revoked.client.hasStoredSession,false);
});
test('recovery OTP session is never durable; signup OTP may be restored only after server verification',async()=>{
 const storage=fakeAuthStorage(),recovery=durableFixture(storage);await recovery.client.verifyEmailCode('test@example.invalid','123456','recovery');assert.equal(recovery.options.persistSession,false);assert.equal(recovery.client.state.phase,'recovery');assert.equal(recovery.client.hasStoredSession,false);await assert.rejects(recovery.client.rpc('collab_platform_is_admin'),{code:'mfa_required'});
 const signup=durableFixture(storage);await signup.client.verifyEmailCode('test@example.invalid','123456','signup');assert.equal(signup.options.persistSession,true);assert.equal(signup.client.hasStoredSession,true);
});


test('bounded dashboard metadata reads share a single fresh identity check, deny mutations and preserve MFA gate',async()=>{const {client,sdk,calls}=fixture({aal:'aal2'});let checks=0;const user=sdk.auth.getUser;sdk.auth.getUser=async()=>{checks++;return user();};await client.signIn('test@example.invalid','test-password');checks=0;const reads=[['collab_list_my_organizations',{after_id:null,page_size:100}],['collab_my_quota_summary',{target_org:null}],['collab_platform_is_admin',{}]];assert.deepEqual(await client.rpcReadGroup(reads),[{success:true},{success:true},{success:true}]);assert.equal(checks,1);assert.equal(calls.filter(c=>c[0]==='rpc').length,3);await assert.rejects(client.rpcReadGroup([['collab_create_service',{}]]),{code:'unsupported_operation'});assert.equal(calls.filter(c=>c[0]==='rpc').length,3);const m=fixture();await m.client.signIn('test@example.invalid','test-password');await assert.rejects(m.client.rpcReadGroup(reads),{code:'mfa_required'});assert.equal(m.calls.filter(c=>c[0]==='rpc').length,0);});


test('confirmed logout parks the durable SDK without persisted tokens and reuses it for a later verified login',async()=>{const backing=fakeAuthStorage(),a=durableFixture(backing,{logoutOk:true});await a.client.signIn('test@example.invalid','12345678');assert.equal(a.created,1);await a.client.signOut();assert.equal(a.client.hasStoredSession,false);assert.equal(a.client.state.phase,'signed_out');a.options.storage.setItem(a.options.storageKey,'late refresh');assert.equal(a.client.hasStoredSession,false);await a.client.signIn('test@example.invalid','12345678');assert.equal(a.created,1);assert.equal(a.client.state.phase,'ready');assert(a.client.hasStoredSession);});


test('new scoped collaboration reads reject identity overrides, unbounded pages and invalid ownership email',()=>{const {validatedRpc:V}=require('../../src/js/services/collaboration-client.js');const org='81000000-0000-4000-8000-000000000001';assert.deepEqual(V('collab_my_pending_invitation_details',{after_id:null,page_size:25}),{after_id:null,page_size:25});assert.throws(()=>V('collab_my_pending_invitation_details',{after_id:null,page_size:26}),{code:'invalid_input'});assert.throws(()=>V('collab_my_pending_invitation_details',{after_id:null,page_size:25,email:'other@example.invalid'}),{code:'invalid_input'});assert.deepEqual(V('collab_member_directory',{target_org:org,after_user:null,page_size:25}),{target_org:org,after_user:null,page_size:25});assert.throws(()=>V('collab_find_ownership_candidate',{target_org:org,recipient:'invalid'}),{code:'invalid_input'});});


test('numbered admin RPC requests are strictly scoped and bounded',()=>{const {validatedRpc:V}=require('../../src/js/services/collaboration-client.js'),org='81000000-0000-4000-8000-000000000001';assert.deepEqual(V('collab_member_directory_page',{target_org:org,requested_page:2}),{target_org:org,requested_page:2});for(const page of [0,-1,1.5,2147483648])assert.throws(()=>V('collab_member_directory_page',{target_org:org,requested_page:page}),{code:'invalid_input'});assert.throws(()=>V('collab_invitation_numbered_page',{target_org:org,requested_page:1,history:'false'}),{code:'invalid_input'});});


test('metadata and filter RPC contracts accept optional fields without allowing identity overrides',()=>{const {validatedRpc:V}=require('../../src/js/services/collaboration-client.js'),id='81000000-0000-4000-8000-000000000001';assert.deepEqual(V('collab_filtered_member_page',{target_org:id,requested_page:1,search_text:'',filter_role:'owner',filter_status:null,filter_service:null}),{target_org:id,requested_page:1,search_text:'',filter_role:'owner',filter_status:null,filter_service:null});assert.throws(()=>V('collab_update_my_display_name',{new_name:'Name',user_id:id}),{code:'invalid_input'});assert.throws(()=>V('collab_decline_invitation',{invitation_id:id,recipient:'other@example.invalid'}),{code:'invalid_input'});});


test('multi-assignment payloads reject duplicate services and disallowed states',()=>{const {validatedRpc:V}=require('../../src/js/services/collaboration-client.js'),id='81000000-0000-4000-8000-000000000001',row={service_id:id,role:'reader',status:'active',expected_revision:0},args={target_org:id,target_user:id,changes:[row],reason:'Test',request_key:id};assert.deepEqual(V('collab_change_service_members_batch',args),args);assert.throws(()=>V('collab_change_service_members_batch',{...args,changes:[row,row]}),{code:'invalid_input'});assert.throws(()=>V('collab_change_service_members_batch',{...args,changes:[{...row,status:'revoked'}]}),{code:'invalid_input'});});


test('verified factor removal challenges a current factor before unenrollment and revokes sessions',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/services/collaboration-client.js'),'utf8'),m=s.slice(s.indexOf('    async removeVerifiedTotp('),s.indexOf('    async cancelEnrollment('));assert.ok(m.indexOf('sdk.auth.mfa.verify(')<m.indexOf('sdk.auth.mfa.unenroll('));assert.ok(m.includes("sdk.auth.signOut({scope:'global'})"));assert.ok(m.includes("this.#state.aal==='aal2'"));});


test('business email uses one explicit authenticated request and never retries ambiguous delivery',async t=>{const {client,sdk}=fixture({aal:'aal2'});await client.signIn('test@example.invalid','test-password');sdk.auth.getSession=async()=>ok({session:{user:{id},access_token:'synthetic-session-token'}});let count=0,mode='sent';const token='ab'.repeat(32);const mocked=t.mock.method(globalThis,'fetch',async (url,options)=>{count++;assert.equal(url,'https://gvzblriartwetmjbrmid.supabase.co/functions/v1/collaboration-invitation-email');assert.equal(options.method,'POST');assert.equal(options.headers.authorization,'Bearer synthetic-session-token');assert.equal(options.headers.apikey,'sb_publishable_synthetic_only_1234567890');assert.equal(options.redirect,'error');assert.deepEqual(JSON.parse(options.body),{invitation_id:id,token_hex:token,preferred_language:'fr'});if(mode==='network')throw new Error('synthetic network failure');if(mode==='forbidden')return new Response('{}',{status:403});return new Response(JSON.stringify({status:mode}),{status:200});});t.mock.method(console,'warn',()=>{});assert.equal(await client.sendInvitationEmail(id,token,'fr'),'sent');mode='network';assert.equal(await client.sendInvitationEmail(id,token,'fr'),'unknown');assert.equal(count,2);mode='forbidden';assert.equal(await client.sendInvitationEmail(id,token,'fr'),'forbidden');assert.equal(count,3);mode='unavailable';assert.equal(await client.sendInvitationEmail(id,token,'fr'),'unavailable');assert.equal(count,4);sdk.auth.getSession=async()=>ok({session:{user:{id:factor},access_token:'synthetic-other-session'}});await assert.rejects(client.sendInvitationEmail(id,token,'fr'),{code:'unverified_session'});assert.equal(count,4);});


test('recent invitation history uses a separately scoped RPC',()=>{assert.deepEqual(validatedRpc('collab_invitation_recent_history_page',{target_org:id,requested_page:2}),{target_org:id,requested_page:2});for(const bad of [{requested_page:0},{target_org:null},{history:true}])assert.throws(()=>validatedRpc('collab_invitation_recent_history_page',{target_org:id,requested_page:1,...bad}),{code:'invalid_input'});});


test('versioned recovery RPC contracts accept only explicit restored states and bounded unique assignments',()=>{const {validatedRpc:V}=require('../../src/js/services/collaboration-client.js');const args={target_org:id,target_user:factor,new_role:'member',new_status:'active',expected_revision:2,reason:'Correction',request_key:challenge};assert.deepEqual(V('collab_restore_org_member',args),args);assert.throws(()=>V('collab_restore_org_member',{...args,new_status:'revoked'}),{code:'invalid_input'});const row={service_id:id,role:'reader',status:'revoked',expected_revision:2},batch={target_org:id,target_user:factor,changes:[row],reason:'Correction',request_key:challenge};assert.deepEqual(V('collab_change_service_members_management_batch',batch),batch);assert.throws(()=>V('collab_change_service_members_management_batch',{...batch,changes:[{...row,expected_revision:0}]}),{code:'invalid_input'});assert.throws(()=>V('collab_change_service_members_management_batch',{...batch,changes:[row,row]}),{code:'invalid_input'});});


test('atomic member edit accepts combined restore and assignments and snapshots draft payload',()=>{const args={target_org:id,target_user:factor,expected_org_revision:2,org_change:{role:'member',status:'active',reason:'Restore'},changes:[{service_id:id,role:'reader',status:'active',expected_revision:1}],assignment_reason:'Assign',request_key:challenge};const v=validatedRpc('collab_apply_member_edit',args);assert.deepEqual(v,args);args.changes[0].role='manager';assert.equal(v.changes[0].role,'reader');assert.throws(()=>validatedRpc('collab_apply_member_edit',{...args,org_change:{...args.org_change,status:'revoked'}}));assert.throws(()=>validatedRpc('collab_apply_member_edit',{...args,assignment_reason:null}));});


test('verified account email snapshot is memory only and fresh email context uses one provider identity read',async()=>{const {client,sdk}=fixture({aal:'aal2'});let checks=0;sdk.auth.getUser=async()=>{checks++;return ok({user:{id,email:'current@example.invalid',new_email:'pending@example.invalid',email_confirmed_at:'now',is_anonymous:false}});};await client.signIn('current@example.invalid','test-password');assert.equal(client.emailContextSnapshot.pending,'pending@example.invalid');checks=0;assert.equal((await client.emailChangeContext()).current,'current@example.invalid');assert.equal(checks,1);await client.signOut();assert.equal(client.emailContextSnapshot,null);});


test('atomic suspension permits only explicit inactive service states',()=>{const args={target_org:id,target_user:factor,expected_org_revision:3,org_change:{role:'member',status:'suspended',reason:'Suspend member'},changes:[{service_id:id,role:'reader',status:'suspended',expected_revision:2}],assignment_reason:'Suspend access',request_key:challenge};assert.deepEqual(validatedRpc('collab_apply_member_edit',args),args);assert.throws(()=>validatedRpc('collab_apply_member_edit',{...args,changes:[{...args.changes[0],status:'active'}]}));});


test('integrated member RPC snapshots explicit permission drafts and rejects inactive or mismatched grants',()=>{const p={read_own:true,read_all:false,contribute:false,review:false,export:false,restore:false},args={target_org:id,target_user:factor,expected_org_revision:1,org_change:null,changes:[],clinical_changes:[{service_id:id,expected_service_revision:2,expected_revision:0,permissions:p}],assignment_reason:'Synthetic permissions',request_key:challenge};const v=validatedRpc('collab_apply_member_edit_v2',args);assert.deepEqual(v,args);p.read_own=false;assert.equal(v.clinical_changes[0].permissions.read_own,true);assert.throws(()=>validatedRpc('collab_apply_member_edit_v2',{...args,assignment_reason:null}));assert.throws(()=>validatedRpc('collab_apply_member_edit_v2',{...args,org_change:{role:'member',status:'suspended',reason:'Suspend'}}));assert.throws(()=>validatedRpc('collab_apply_member_edit_v2',{...args,changes:[{service_id:id,role:'reader',status:'active',expected_revision:3}]}));assert.throws(()=>validatedRpc('collab_apply_member_edit_v2',{...args,clinical_changes:[{...args.clinical_changes[0],permissions:{...p,export:true}}]}));});


test('email cancellation binds the current account and exact pending request and verifies provider readback',async()=>{
 const {client,sdk,calls}=fixture({aal:'aal2'});let current='old@example.invalid',pending='typo@example.invalid';
 sdk.auth.getUser=async()=>ok({user:{id,email:current,new_email:pending,email_confirmed_at:'now',is_anonymous:false}});
 sdk.rpc=async(n,p)=>{calls.push(['rpc',n,p]);assert.equal(n,'collab_cancel_my_email_change');assert.deepEqual(p,{expected_current:current,expected_pending:pending});pending=null;return ok(true);};
 sdk.auth.updateUser=async p=>{pending=p.email;return ok({});};
 await client.signIn(current,'test-password');const ctx=await client.emailChangeContext();
 await assert.rejects(client.cancelEmailChange({...ctx,accountId:factor}),{code:'email_change_uncertain'});
 await assert.rejects(client.cancelEmailChange({...ctx,pending:'another@example.invalid'}),{code:'email_change_uncertain'});
 assert.equal(calls.filter(x=>x[0]==='rpc').length,0);
 assert.equal((await client.cancelEmailChange(ctx)).pending,null);assert.equal(client.accountEmail,current);
 assert.equal((await client.requestEmailChange('correct@example.invalid')).pending,'correct@example.invalid');
 sdk.rpc=async()=>ok(true);
 await assert.rejects(client.cancelEmailChange(await client.emailChangeContext()),{code:'email_change_uncertain'});
});


test('unverified TOTP cancellation uses only scoped RPC; an uncertain or verified response never falls back to native removal',async()=>{
 const {client,sdk,calls}=fixture({aal:'aal2'});await client.signIn('test@example.invalid','test-password');
 sdk.auth.mfa.enroll=async()=>ok({id:factor,totp:{secret:'ABCDEFGHIJKLMNOP'}});
 sdk.auth.mfa.listFactors=async()=>ok({all:[],totp:[]});
 let native=0;sdk.auth.mfa.unenroll=async()=>{native++;return ok({});};
 await client.enrollTotp();
 sdk.rpc=async(n,p)=>{calls.push(['rpc',n,p]);return {data:null,error:{code:'42501',message:'forbidden'}};};
 await assert.rejects(client.cancelEnrollment());assert.equal(native,0);
 sdk.rpc=async(n,p)=>{assert.equal(n,'collab_cancel_unverified_totp');assert.deepEqual(p,{target_factor:factor});return ok('cancelled');};
 await client.cancelEnrollment();assert.equal(native,0);
 await assert.rejects(client.cancelEnrollment(),{code:'no_enrollment'});
});
test('challenged cancellation preserves native path only for exact still-unverified factor',async()=>{
 const {client,sdk}=fixture({aal:'aal2'});await client.signIn('test@example.invalid','test-password');
 sdk.auth.mfa.listFactors=async()=>ok({all:[],totp:[]});
 sdk.auth.mfa.enroll=async()=>ok({id:factor,totp:{secret:'ABCDEFGHIJKLMNOP'}});
 await client.enrollTotp();let native=0;sdk.auth.mfa.unenroll=async()=>{native++;return ok({});};
 sdk.rpc=async()=>ok('challenged');
 sdk.auth.mfa.listFactors=async()=>ok({all:[{id:factor,status:'verified',factor_type:'totp'}],totp:[]});
 await assert.rejects(client.cancelEnrollment(),{code:'invalid_factor'});assert.equal(native,0);
 sdk.auth.mfa.listFactors=async()=>ok({all:[{id:factor,status:'unverified',factor_type:'totp'}],totp:[]});
 await client.cancelEnrollment();assert.equal(native,1);
});

test('R0.135 grouped service aggregate reads are allowed without extending the mutation allowlist',async()=>{const {client,sdk,calls}=fixture({aal:'aal2'});await client.signIn('test@example.invalid','test-password');const org='81000000-0000-4000-8000-000000000001',service='81000000-0000-4000-8000-000000000002';const reads=[['collab_list_shared_lots',{target_org:org,target_service:service,after_id:null,page_size:25}]];assert.deepEqual(await client.rpcReadGroup(reads),[{success:true}]);await assert.rejects(client.rpcReadGroup([['collab_create_service_backup',{target_org:org,target_service:service}]]),{code:'unsupported_operation'});});


test('foreground RPC proceeds when an unrelated grouped read aborts without weakening the session check',async()=>{
    const {client,sdk}=fixture({aal:'aal2'});
    await client.signIn('test@example.invalid','test-password');
    const allow=[['collab_platform_is_admin',{}]];
    const controller=new AbortController();
    let start;
    const inFlight=new Promise(resolve=>{start=resolve;});
    let verifications=0;
    const getUser=sdk.auth.getUser;
    sdk.auth.getUser=()=>{verifications++;return getUser();};
    sdk.rpc=()=>({
        abortSignal(signal){
            start();
            return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
        }
    });
    const abandoned=client.rpcReadGroup(allow,{signal:controller.signal});
    const observed=assert.rejects(abandoned,{name:'AbortError'});
    await inFlight;
    await assert.rejects(client.rpc('collab_platform_is_admin'),{code:'operation_in_progress'});
    controller.abort();
    await observed;
    assert.equal(client.state.phase,'ready');
    sdk.rpc=async()=>ok(false);
    assert.equal(await client.rpc('collab_platform_is_admin'),false);
    assert.equal(verifications,2);
});

test('cancelling a speculative round during identity verification does not dispatch its RPC',async()=>{
    const {client,sdk,calls}=fixture({aal:'aal2'});
    await client.signIn('test@example.invalid','test-password');
    const checked=await sdk.auth.getUser();
    let finish;
    sdk.auth.getUser=()=>new Promise(resolve=>{finish=()=>resolve(checked);});
    const controller=new AbortController();
    const result=assert.rejects(client.rpcReadGroup([['collab_platform_is_admin',{}]],{signal:controller.signal}),{name:'AbortError'});
    controller.abort();
    finish();
    await result;
    assert.equal(calls.filter(c=>c[0]==='rpc').length,0);
    assert.equal(client.state.phase,'ready');
});

test('R0.157 range response retains unknown historical state and rejects mismatched bounds',()=>{const {safeServiceNotificationRange,validatedRpc}=require('../../src/js/services/collaboration-client.js');const org='81000000-0000-4000-8000-000000000001',service='81000000-0000-4000-8000-000000000002',actor='81000000-0000-4000-8000-000000000003',object='81000000-0000-4000-8000-000000000004';const scope={kind:'organization',organizationId:org,serviceId:service,accountId:actor};const params={target_org:org,target_service:service,from_date:'2026-01-01',to_date:'2026-02-01',page_size:50,after_kind:null,after_object:null,after_revision:null};assert.deepEqual(validatedRpc('collab_service_notification_range',params),params);const response={organization_id:org,service_id:service,account_id:actor,from_date:params.from_date,to_date:params.to_date,read_state_from:'2026-11-15',truncated:false,items:[{kind:'contribution_validated',object_id:object,revision:3,created_at:'2026-01-02T00:00:00Z',read:null}],pending_transfers:null,pending_contributions:null,only_unread:false,unread_count:0};assert.equal(safeServiceNotificationRange(response,scope,params,false).items[0].read,null);assert.throws(()=>safeServiceNotificationRange({...response,items:[{...response.items[0],read:false}]},scope,params,false));assert.throws(()=>safeServiceNotificationRange({...response,to_date:'2026-02-02'},scope,params,false));assert.throws(()=>validatedRpc('collab_service_notification_range',{...params,to_date:'2027-01-02'}));});


test('revision-checked member assignment read can use the bounded verified gate but clinical records and mutations cannot',async()=>{const {client,calls}=fixture({aal:'aal2'});await client.signIn('test@example.invalid','test-password');const org='81000000-0000-4000-8000-000000000001',user='81000000-0000-4000-8000-000000000002';assert.deepEqual(await client.rpcReadGroup([['collab_member_edit_assignment_page_v2',{target_org:org,target_user:user,requested_page:1}]]),[{success:true}]);await assert.rejects(client.rpcReadGroup([['collab_apply_member_edit_v2',{}]]),{code:'unsupported_operation'});await assert.rejects(client.rpcReadGroup([['collab_list_shared_contributions',{}]]),{code:'unsupported_operation'});assert.equal(calls.filter(c=>c[0]==='rpc').length,1);});


test('verified administrative reads share a bounded identity check without extending its age or weakening sensitive operations',async()=>{
 let now=0,checks=0,token='synthetic-one';const {client,sdk}=fixture({aal:'aal2',reuseVerifiedReads:true,readClock:()=>now});const user=sdk.auth.getUser;sdk.auth.getUser=async()=>{checks++;return user();};sdk.auth.getSession=async()=>ok({session:{user:{id},access_token:token,expires_at:Math.floor(Date.now()/1000)+3600}});
 await client.signIn('test@example.invalid','test-password');checks=0;const reads=[['collab_list_my_organizations',{after_id:null,page_size:25}]];
 await client.rpcReadGroup(reads);assert.equal(checks,1);now=10000;await client.rpc('collab_list_my_organizations',reads[0][1]);await client.rpcReadGroup(reads);assert.equal(checks,1);now=15001;await client.rpcReadGroup(reads);assert.equal(checks,2);
 token='synthetic-two';await client.rpcReadGroup(reads);assert.equal(checks,3);await client.rpc('collab_create_service',{target_org:id,service_name:'S',request_key:id});assert.equal(checks,4);await client.rpcReadGroup(reads);assert.equal(checks,5);
 const rpc=sdk.rpc;sdk.rpc=async()=>({error:{code:'42501'}});await assert.rejects(client.rpcReadGroup(reads));sdk.rpc=rpc;await client.rpcReadGroup(reads);assert.equal(checks,6);
 sdk.rpc=async()=>{token='synthetic-three';return ok({success:true});};await assert.rejects(client.rpcReadGroup(reads),{code:'unverified_session'});sdk.rpc=rpc;await client.rpcReadGroup(reads);assert.equal(checks,7);await client.signOut();await assert.rejects(client.rpcReadGroup(reads),{code:'mfa_required'});
});


test('mixed startup group remains freshly verified and seeds subsequent eligible metadata reads',async()=>{
 const {client,sdk,calls}=fixture({aal:'aal2',reuseVerifiedReads:true});let checks=0;const user=sdk.auth.getUser;sdk.auth.getUser=async()=>{checks++;return user();};sdk.auth.getSession=async()=>ok({session:{user:{id},access_token:'synthetic-startup',expires_at:Math.floor(Date.now()/1000)+3600}});
 await client.signIn('test@example.invalid','test-password');checks=0;const eligible=['collab_list_my_organizations',{after_id:null,page_size:25}],mixed=[eligible,['collab_my_quota_summary',{target_org:null}],['collab_platform_is_admin',{}]];
 await client.rpcReadGroup(mixed);assert.equal(checks,1);await client.rpcReadGroup([eligible]);assert.equal(checks,1);await client.rpc('collab_my_display_name');assert.equal(checks,1);await client.rpcReadGroup(mixed);assert.equal(checks,2);await client.rpcReadGroup([eligible]);assert.equal(checks,2);await client.rpc('collab_my_quota_summary',{target_org:null});assert.equal(checks,3);await client.rpcReadGroup([eligible]);assert.equal(checks,4);assert.equal(calls.filter(c=>c[0]==='rpc').length,11);
});


test('selected service metadata grouping includes its independently authorized workspace context, not clinical records',async()=>{const {client,calls}=fixture({aal:'aal2'});await client.signIn('test@example.invalid','test-password');const params={target_org:id,target_service:factor};assert.deepEqual(await client.rpcReadGroup([['collab_service_workspace_context',params],['collab_list_shared_lots',{...params,after_id:null,page_size:25}]]),[{success:true},{success:true}]);await assert.rejects(client.rpcReadGroup([['collab_list_shared_contributions',{}]]),{code:'unsupported_operation'});assert.equal(calls.filter(c=>c[0]==='rpc').length,2);});


test('speculative eligible reads never start a new Auth inspection or extend the verified lease',async()=>{
 let now=0,token='synthetic-one',users=0,factors=0,requests=0;
 const {client,sdk}=fixture({aal:'aal1',reuseVerifiedReads:true,readClock:()=>now});
 const getUser=sdk.auth.getUser;sdk.auth.getUser=async()=>{users++;return getUser();};
 sdk.auth.mfa.listFactors=async()=>{factors++;return ok({all:[]});};
 sdk.auth.getSession=async()=>ok({session:{user:{id},access_token:token,expires_at:Math.floor(Date.now()/1000)+3600}});
 sdk.rpc=()=>{requests++;const response=Promise.resolve(ok(true));response.abortSignal=()=>response;return response;};
 const signal=new AbortController().signal,reads=[['collab_list_my_organizations',{after_id:null,page_size:25}]];
 await client.signIn('test@example.invalid','test-password');assert.equal(client.canReadAhead,false);
 await assert.rejects(client.rpcReadGroup(reads,{signal,leaseOnly:true}),{code:'speculation_deferred'});assert.deepEqual([users,factors,requests],[1,1,0]);
 await client.rpcReadGroup(reads);assert.deepEqual([users,factors,requests],[2,2,1]);assert.equal(client.canReadAhead,true);now=14999;
 await client.rpcReadGroup(reads,{signal,leaseOnly:true});assert.deepEqual([users,factors,requests],[2,2,2]);now=15000;assert.equal(client.canReadAhead,false);
 await assert.rejects(client.rpcReadGroup(reads,{signal,leaseOnly:true}),{code:'speculation_deferred'});assert.deepEqual([users,factors,requests],[2,2,2]);
 await client.rpcReadGroup(reads);assert.deepEqual([users,factors,requests],[3,3,3]);token='synthetic-two';
 await assert.rejects(client.rpcReadGroup(reads,{signal,leaseOnly:true}),{code:'speculation_deferred'});assert.deepEqual([users,factors,requests],[3,3,3]);
 await client.rpcReadGroup(reads);assert.deepEqual([users,factors,requests],[4,4,4]);
 await assert.rejects(client.rpcReadGroup([['collab_platform_is_admin',{}]],{signal,leaseOnly:true}),{code:'unsupported_operation'});assert.deepEqual([users,factors,requests],[4,4,4]);
 const pending=new AbortController();pending.abort();await assert.rejects(client.rpcReadGroup(reads,{signal:pending.signal,leaseOnly:true}),{name:'AbortError'});assert.deepEqual([users,factors,requests],[4,4,4]);assert.equal(client.state.phase,'ready');
});

test('fresh bearer-bound eligible reads reuse the authenticated factor list, never mixed or sensitive checks',async()=>{
 let now=0,users=0,factorReads=0,requests=0,factors=[],token='synthetic-token',rotate=false;
 const {client,sdk}=fixture({aal:'aal1',reuseVerifiedReads:true,readClock:()=>now});
 sdk.auth.getUser=async()=>{users++;if(rotate)token='synthetic-rotated';return ok({user:{id,email_confirmed_at:'now',is_anonymous:false,...(factors===undefined?{}:{factors})}});};
 sdk.auth.mfa.listFactors=async()=>{factorReads++;return ok({all:[]});};
 sdk.auth.getSession=async()=>ok({session:{user:{id},access_token:token,expires_at:Math.floor(Date.now()/1000)+3600}});
 sdk.rpc=async()=>{requests++;return ok(true);};
 const reads=[['collab_list_my_organizations',{after_id:null,page_size:25}]];
 await client.signIn('test@example.invalid','test-password');assert.deepEqual([users,factorReads,requests],[1,1,0]);
 await client.rpcReadGroup(reads);assert.deepEqual([users,factorReads,requests],[2,1,1]);
 now=15000;factors=[{id:factor,status:'unverified'}];await client.rpcReadGroup(reads);assert.deepEqual([users,factorReads,requests],[3,1,2]);
 now=30000;factors=undefined;await client.rpcReadGroup(reads);assert.deepEqual([users,factorReads,requests],[4,2,3]);
 now=45000;factors=[{status:'unknown'}];await client.rpcReadGroup(reads);assert.deepEqual([users,factorReads,requests],[5,3,4]);
 factors=[];await client.rpcReadGroup([['collab_platform_is_admin',{}],...reads]);assert.deepEqual([users,factorReads,requests],[6,4,6]);
 await client.rpc('collab_platform_is_admin');assert.deepEqual([users,factorReads,requests],[7,5,7]);
 rotate=true;await assert.rejects(client.rpcReadGroup(reads),{code:'unverified_session'});assert.equal(requests,7);rotate=false;
 factors=[{id:factor,status:'verified'}];await assert.rejects(client.rpcReadGroup(reads),{code:'mfa_required'});assert.equal(requests,7);assert.equal(client.state.phase,'mfa_required');
});

test('R0.178 abandoned lease-only transport cannot block foreground or publish a late result',async()=>{
 const {client,sdk}=fixture({aal:'aal2',reuseVerifiedReads:true});
 let users=0,started,finish;
 const original=sdk.auth.getUser;sdk.auth.getUser=async()=>{users++;return original();};
 sdk.auth.getSession=async()=>ok({session:{user:{id},access_token:'synthetic',expires_at:Math.floor(Date.now()/1000)+3600}});
 await client.signIn('test@example.invalid','test-password');
 const reads=[['collab_list_my_organizations',{after_id:null,page_size:25}]];
 await client.rpcReadGroup(reads);assert.equal(client.canReadAhead,true);
 const entered=new Promise(resolve=>{started=resolve;});
 const slow=new Promise(resolve=>{finish=resolve;});slow.abortSignal=()=>{started();return slow;};
 sdk.rpc=()=>slow;
 const controller=new AbortController(),abandoned=client.rpcReadGroup(reads,{signal:controller.signal,leaseOnly:true}),observed=assert.rejects(abandoned,{name:'AbortError'});
 await entered;controller.abort();await observed;
 sdk.rpc=async()=>ok('foreground');assert.equal(await client.rpc('collab_platform_is_admin'),'foreground');
 assert.equal(users,3);finish(ok('late'));await slow;assert.equal(client.state.phase,'ready');
});
test('R0.178 cancellation during lease-only bearer check dispatches no background RPC',async()=>{
 const {client,sdk,calls}=fixture({aal:'aal2',reuseVerifiedReads:true});
 const session=()=>ok({session:{user:{id},access_token:'synthetic',expires_at:Math.floor(Date.now()/1000)+3600}});
 sdk.auth.getSession=async()=>session();await client.signIn('test@example.invalid','test-password');
 const reads=[['collab_list_my_organizations',{after_id:null,page_size:25}]];await client.rpcReadGroup(reads);
 let start,finish;const entered=new Promise(r=>{start=r;});sdk.auth.getSession=()=>{start();return new Promise(r=>{finish=r;});};
 const c=new AbortController(),pending=client.rpcReadGroup(reads,{signal:c.signal,leaseOnly:true}),observed=assert.rejects(pending,{name:'AbortError'});await entered;c.abort();await observed;
 sdk.auth.getSession=async()=>session();assert.deepEqual(await client.rpc('collab_platform_is_admin'),{success:true});
 finish(session());await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls.filter(c=>c[0]==='rpc').map(c=>c[1]),['collab_list_my_organizations','collab_platform_is_admin']);
});
test('R0.178 grouped ordinary restore receipts require fresh identity and the exact context, never the lease or uncertain lookup',async()=>{
 const {client,sdk,calls}=fixture({aal:'aal2',reuseVerifiedReads:true});let users=0;
 const original=sdk.auth.getUser;sdk.auth.getUser=async()=>{users++;return original();};
 sdk.auth.getSession=async()=>ok({session:{user:{id},access_token:'synthetic',expires_at:Math.floor(Date.now()/1000)+3600}});
 await client.signIn('test@example.invalid','test-password');
 const params={target_org:factor,target_service:challenge},p={...params,target_request:null,after_request:null,page_size:20},ctx=['collab_service_workspace_context',params],receipt=['collab_service_restore_receipts',p];
 await client.rpcReadGroup([ctx]);assert.equal(users,2);
 await client.rpcReadGroup([ctx,receipt]);assert.equal(users,3);
 await assert.rejects(client.rpcReadGroup([receipt]),{code:'unsupported_operation'});
 await assert.rejects(client.rpcReadGroup([ctx,['collab_service_restore_receipts',{...p,target_request:id}]]),{code:'unsupported_operation'});
 await assert.rejects(client.rpcReadGroup([ctx,['collab_service_restore_receipts',{...p,target_service:id}]]),{code:'unsupported_operation'});
 await assert.rejects(client.rpcReadGroup([ctx,receipt],{signal:new AbortController().signal}),{code:'unsupported_operation'});
 assert.equal(users,3);assert.equal(calls.filter(c=>c[0]==='rpc').length,3);
});
