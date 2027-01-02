'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {CollaborationAccountPanel,RequestKeys,safeRows,safeMemberRows,memberEditOptions,safeServiceRoster,serviceEditOptions,parseInvitationCode,safeInvitationRows,InvitationAttempt,canOfferOwnership,safeOwnershipContext,safeOwnershipOffers,clinicalEditable,safeClinicalContext,checkedPermissions,safeWorkspaceContext,safeSharedLots,canReadLots,safeContributions,safeContributionHistory,contributionControls,boundedFetch}=require('../../src/js/components/collaboration-account.js');
const id='81000000-0000-4000-8000-000000000001';
test('account panel has distinct FR EN AR labels without a client or network initialization',()=>{
    assert.equal(CollaborationAccountPanel.label('fr'),'Compte collaboratif');assert.equal(CollaborationAccountPanel.label('en'),'Collaborative account');assert.equal(CollaborationAccountPanel.label('ar'),'الحساب التعاوني');
});
test('uncertain mutations keep their original request key and reject a changed payload',()=>{
    const keys=new RequestKeys(),a={name:'one'},b={name:'two'};
    const first=keys.get('org',a);assert.equal(keys.get('org',a),first);assert.throws(()=>keys.get('org',b),{code:'pending_request'});
    assert.notEqual(keys.get('other',b),first);keys.complete('org');assert.notEqual(keys.get('org',b),first);
});
test('bounded response shape rejects cross-schema or oversized listing payloads',()=>{
    assert.deepEqual(safeRows([{id,name:'<img src=x>',role:'owner',verification_status:'unverified'}],'org'),[{id,name:'<img src=x>',role:'owner',verification:'unverified'}]);
    assert.throws(()=>safeRows([{id,name:'a',role:'superadmin',verification_status:'verified'}],'org'),{code:'invalid_response'});
    assert.throws(()=>safeRows(Array(26).fill({id,name:'a',role:'reader'}),'service'),{code:'invalid_response'});
});
test('transport accepts only the pinned Auth/RPC origin and forbids caching, cookies and redirects',async()=>{
    let init;const send=boundedFetch(async(url,o)=>{init=o;return 'ok';});
    assert.equal(await send('https://gvzblriartwetmjbrmid.supabase.co/auth/v1/token',{method:'POST'}),'ok');
    assert.equal(init.cache,'no-store');assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');
    await assert.rejects(send('https://elsewhere.invalid/auth/v1/token'),{code:'forbidden_endpoint'});
    await assert.rejects(send('https://gvzblriartwetmjbrmid.supabase.co/storage/v1/object'),{code:'forbidden_endpoint'});
});

test('auth UI retains branded mark, compact inline recovery and resend, password confirmation and no secret persistence',()=>{
 const fs=require('node:fs'),path=require('node:path');const src=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 assert.match(src,/#inline\(form,'password','forgot'/);assert.match(src,/#inline\(form,'code','resend'/);assert.match(src,/confirm\.setCustomValidity/);assert.match(src,/delete data\.confirmPassword/);assert.match(src,/brand-mark collab-mark/);assert.match(src,/Date\.now\(\)\+60000/);assert.ok(src.includes('#orgListCollapsed=false;#mobileOrgListCollapsed=false;'));assert.doesNotMatch(src,/localStorage\.setItem|sessionStorage\.setItem|\.innerHTML\s*=/);
});

test('recovery must load verified factors before rendering password reset, resend retains deadline and the visibility control is accessible',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.match(s,/if\(!this\.#factorsLoaded\)/);assert.match(s,/this\.#resendUntil=cooldown/);assert.match(s,/toggle\.setAttribute\('aria-label'/);assert.match(s,/createElementNS/);});

test('organization members are bounded, ordered, typed and stripped of unneeded fields',()=>{
    const b='81000000-0000-4000-8000-000000000002';
    const row={user_id:id,display_name:'<img src=x>',role:'member',status:'active',revision:1,email:'never displayed'};
    assert.deepEqual(safeMemberRows([row]),[{id,name:'<img src=x>',role:'member',status:'active',revision:1}]);
    for(const invalid of [[row,row],[{...row,user_id:b},row],[{...row,role:'platform_admin'}],[{...row,status:'deleted'}],[{...row,revision:0}],[{...row,revision:'1'}],[{...row,display_name:{}}],Array(26).fill(row)])assert.throws(()=>safeMemberRows(invalid),{code:'invalid_response'});
});
test('administrative member editor rejects owner, self and non-admin actors and supports explicit recovery',()=>{
    const m={id:'81000000-0000-4000-8000-000000000002',role:'member',status:'active',revision:1};
    assert.deepEqual(memberEditOptions('owner',id,m),{roles:['admin','member'],statuses:['active','suspended','revoked']});
    assert.deepEqual(memberEditOptions('admin',id,m).roles,['member']);
    for(const [actor,member] of [['member',m],['admin',{...m,role:'admin'}],['owner',{...m,role:'owner'}],['owner',{...m,id}]])assert.equal(memberEditOptions(actor,id,member),null);
});

test('service roster validates joined roles, null assignment and exact revision',()=>{
    const row={user_id:id,display_name:null,org_role:'member',org_status:'active',service_role:null,service_status:null,service_revision:0};
    assert.deepEqual(safeServiceRoster([row]),[{id,name:'',orgRole:'member',orgStatus:'active',serviceRole:null,serviceStatus:null,revision:0}]);
    assert.equal(safeServiceRoster([{...row,service_role:'reader',service_status:'active',service_revision:1}])[0].revision,1);
    for(const bad of [{service_revision:1},{service_status:'active'},{service_role:'owner',service_status:'active',service_revision:1},{org_role:'platform'},{service_revision:'0'}])assert.throws(()=>safeServiceRoster([{...row,...bad}]),{code:'invalid_response'});
});
test('service editor limits administrative authority, rejects inactive and revoked members',()=>{
    const m={id:'81000000-0000-4000-8000-000000000002',orgRole:'member',orgStatus:'active',serviceRole:null,serviceStatus:null,revision:0};
    assert.deepEqual(serviceEditOptions('admin',id,m),{roles:['reader','contributor','manager'],statuses:['active']});
    assert.equal(serviceEditOptions('admin',id,{...m,orgRole:'admin'}),null);
    assert.equal(serviceEditOptions('admin',id,{...m,id}),null);
    assert.equal(serviceEditOptions('owner',id,{...m,orgStatus:'suspended'}),null);
    assert.equal(serviceEditOptions('owner',id,{...m,serviceRole:'reader',serviceStatus:'revoked',revision:2}),null);
    assert.deepEqual(serviceEditOptions('owner',id,{...m,serviceRole:'reader',serviceStatus:'suspended',revision:2}).statuses,['active','suspended','revoked']);
});

test('business invitation code is strictly parsed without URLs or extra fields',()=>{
    const token='a1'.repeat(32);
    assert.deepEqual(parseInvitationCode(id+'.'+token),{invitation_id:id,token_hex:token});
    for(const value of ['https://example.invalid/?token='+token,id+'.'+token+'.x',id+'.'+token.toUpperCase(),id+'.abc'])assert.throws(()=>parseInvitationCode(value),{code:'invalid_input'});
});
test('invitation history is bounded, sorted, role-scoped and strips secrets',()=>{
    const row={id,recipient:'a@example.invalid',service_id:null,org_role:'member',service_role:null,status:'pending',expires_at:'2026-12-03T12:00:00Z',token_hash:'never'};
    assert.equal(safeInvitationRows([row],'admin')[0].recipient,'a@example.invalid');
    assert.equal(Object.hasOwn(safeInvitationRows([row],'owner')[0],'token_hash'),false);
    for(const bad of [[row,row],[{...row,org_role:'admin'}],[{...row,service_role:'reader'}],[{...row,status:'unknown'}],[{...row,expires_at:'invalid'}]])assert.throws(()=>safeInvitationRows(bad,'admin'),{code:'invalid_response'});
    assert.throws(()=>safeInvitationRows([row],'owner',id),{code:'invalid_response'});
});
test('ambiguous invitation creation retries identical digest and request key, secret is not submitted',async()=>{
    const crypt=require('node:crypto').webcrypto,attempt=new InvitationAttempt(),args={target_org:id,recipient:'a@example.invalid',target_service:null,requested_org_role:'member',requested_service_role:null};
    await attempt.create(args,crypt);let first;
    await assert.rejects(attempt.submit(id,p=>{first=p;throw Object.assign(new Error('network'),{code:'request_failed'});}),{code:'request_failed'});
    assert.equal(attempt.organization,id);
    await assert.rejects(attempt.create(args,crypt),{code:'pending_request'});
    const result=await attempt.submit(id,p=>{assert.deepEqual(p,first);assert.equal(Object.hasOwn(p,'token_hex'),false);return id;});
    assert.equal(require('node:crypto').createHash('sha256').update(Buffer.from(parseInvitationCode(result.code).token_hex,'hex')).digest('hex'),first.digest_hex);
    assert.equal(attempt.organization,null);
});
test('definitive invitation rejection clears the pending attempt',async()=>{
    const attempt=new InvitationAttempt();await attempt.create({target_org:id,recipient:'a@example.invalid'},require('node:crypto').webcrypto);
    await assert.rejects(attempt.submit(id,()=>{throw Object.assign(new Error('denied'),{code:'forbidden'});}),{code:'forbidden'});
    assert.equal(attempt.organization,null);
});

test('ownership offer requires a distinct active administrator and displayed revision',()=>{
    const target='81000000-0000-4000-8000-000000000002',m={id:target,role:'admin',status:'active',revision:2};
    assert.equal(canOfferOwnership('owner',id,m),true);
    for(const bad of [{...m,id},{...m,role:'member'},{...m,status:'suspended'},{...m,revision:0}])assert.equal(canOfferOwnership('owner',id,bad),false);
    assert.equal(canOfferOwnership('admin',id,m),false);
    assert.deepEqual(safeOwnershipContext({owner_revision:3,target_revision:2},2),{owner_revision:3,target_revision:2});
    assert.throws(()=>safeOwnershipContext({owner_revision:3,target_revision:3},2),{code:'revision_conflict'});
    assert.throws(()=>safeOwnershipContext({owner_revision:0,target_revision:2},2),{code:'invalid_response'});
});
test('ownership offer list rejects non-participants, foreign orgs and multiple active offers',()=>{
    const target='81000000-0000-4000-8000-000000000002',org='81000000-0000-4000-8000-000000000003',other='81000000-0000-4000-8000-000000000004';
    const offer={id,organization_id:org,offered_by:id,target_user:target,expires_at:'2026-12-03T12:00:00Z'};
    assert.equal(safeOwnershipOffers([offer],org,target)[0].to,target);
    assert.equal(safeOwnershipOffers([offer],org,id)[0].from,id);
    for(const [rows,o,a] of [[[offer],org,other],[[offer],other,id],[[offer,offer],org,id],[[{...offer,target_user:id}],org,id]])assert.throws(()=>safeOwnershipOffers(rows,o,a),{code:'invalid_response'});
});

test('clinical permission configuration is separate, bounded by role and exact revision',()=>{
    const member={id:'81000000-0000-4000-8000-000000000002',orgRole:'member',orgStatus:'active',serviceStatus:'active',revision:2};
    assert.equal(clinicalEditable('owner',id,member),true);assert.equal(clinicalEditable('admin',id,member),true);
    assert.equal(clinicalEditable('admin',id,{...member,id}),false);
    assert.equal(clinicalEditable('admin',id,{...member,orgRole:'admin'}),false);
    assert.equal(clinicalEditable('owner',id,{...member,serviceStatus:'suspended'}),false);
    const permissions={read_own:false,read_all:false,contribute:false,review:false,export:false,restore:false};
    const ceilings={...permissions,read_own:true,contribute:true};
    const ctx={org_revision:1,service_revision:2,authorization_revision:1,stale:true,permissions,ceilings};
    assert.equal(safeClinicalContext(ctx,2).stale,true);
    assert.throws(()=>safeClinicalContext(ctx,3),{code:'revision_conflict'});
    assert.throws(()=>safeClinicalContext({...ctx,permissions:{...permissions,contribute:true}},2),{code:'invalid_response'});
    assert.deepEqual(checkedPermissions({...permissions,contribute:true},ceilings),{...permissions,contribute:true});
    assert.throws(()=>checkedPermissions({...permissions,review:true},ceilings),{code:'invalid_input'});
    assert.throws(()=>checkedPermissions({...permissions,review:true},{...ceilings,review:true}),{code:'invalid_input'});
});

test('connected workspace rejects mismatched account, organization, service and closed-gate rights',()=>{
    const {WorkspaceScope}=require('../../src/js/services/storage-manager.js');
    const org='81000000-0000-4000-8000-000000000002',service='81000000-0000-4000-8000-000000000003',scope=WorkspaceScope.organization(id,org,service);
    const permissions={read_own:false,read_all:false,contribute:false,review:false,export:false,restore:false};
    const raw={account_id:id,organization_id:org,service_id:service,org_role:'member',service_role:'contributor',synthetic_enabled:false,permissions};
    assert.equal(canReadLots(safeWorkspaceContext(raw,scope)),false);
    for(const bad of [{account_id:org},{organization_id:service},{service_id:org},{permissions:{...permissions,contribute:true}},{synthetic_enabled:'false'}])assert.throws(()=>safeWorkspaceContext({...raw,...bad},scope),{code:'invalid_response'});
    const ctx=safeWorkspaceContext({...raw,synthetic_enabled:true,permissions:{...permissions,contribute:true}},scope);
    assert.equal(canReadLots(ctx),true);assert.equal(Object.isFrozen(ctx.permissions),true);
});
test('shared lots are bounded, ordered, retain identity and reject invalid provenance',()=>{
    const other='81000000-0000-4000-8000-000000000002',row={id,name:'Same name',created_by:id,created_at:'2026-12-01T12:00:00Z',revision:1};
    assert.equal(safeSharedLots([row,{...row,id:other}]).length,2);
    for(const rows of [[row,row],[{...row,id:other},row],[{...row,created_by:'bad'}],[{...row,revision:0}],[{...row,name:''}],[{...row,created_at:'bad'}]])assert.throws(()=>safeSharedLots(rows),{code:'invalid_response'});
    assert.throws(()=>safeSharedLots([row],id),{code:'invalid_response'});
});

test('contribution rows and history reject invalid observations, duplicate IDs and missing revisions',()=>{
    const {observationShape}=require('../../src/js/services/collaboration-client.js');
    const observation={schemaVersion:1,growthProfile:'who',ageMode:'months',measurementDate:'2026-11-01',gender:'F',position:'H',oedema:'n',ageYears:2,ageMonths:0,weight:12000,height:88};
    const raw={id,subject_id:id,visit_id:id,created_by:id,created_at:'2026-11-01T00:00:00Z',updated_at:'2026-11-01T00:00:00Z',revision:1,status:'draft',observation};
    const row=safeContributions([raw],null,observationShape)[0];assert.equal(row.author,id);assert.ok(Object.isFrozen(row.observation));assert.throws(()=>safeContributions([raw,raw],null,observationShape),{code:'invalid_response'});assert.throws(()=>safeContributions([{...raw,observation:{...observation,name:'private'}}],null,observationShape),{code:'invalid_response'});
    const event={revision:1,action:'create',status:'draft',actor_id:id,created_at:raw.created_at,reason:null,observation};assert.equal(safeContributionHistory([event],0,observationShape)[0].revision,1);assert.throws(()=>safeContributionHistory([{...event,revision:2}],0,observationShape),{code:'invalid_response'});assert.throws(()=>safeContributionHistory([{...event,action:'submit'}],0,observationShape),{code:'invalid_response'});
});
test('contribution action presentation follows explicit rights, state and author separation',()=>{
    const ctx={synthetic:true,permissions:{contribute:true,review:true,read_all:true}},other='81000000-0000-4000-8000-000000000002';
    assert.deepEqual(contributionControls(ctx,id,{author:id,status:'draft'}),['edit','submit']);assert.deepEqual(contributionControls(ctx,id,{author:id,status:'submitted'}),[]);assert.deepEqual(contributionControls(ctx,id,{author:other,status:'submitted'}),['request_correction','validate','refuse']);assert.deepEqual(contributionControls(ctx,id,{author:other,status:'validated'}),['archive']);assert.deepEqual(contributionControls({...ctx,synthetic:false},id,{author:other,status:'submitted'}),[]);
});

test('clinical fragment reconstruction preserves text and controls but rejects executable or cross-workspace markup',()=>{
    const {WorkspaceApp}=require('../../src/js/workspace-app.js');
    const html='http://www.w3.org/1999/xhtml',svg='http://www.w3.org/2000/svg';
    const el=(localName,attrs={},children=[],namespaceURI=html)=>({nodeType:1,localName,namespaceURI,attributes:Object.entries(attrs).map(([name,value])=>({name,value,namespaceURI:null})),childNodes:children});
    const text=value=>({nodeType:3,textContent:value});
    const output=tag=>({tag,attrs:{},children:[],setAttribute(k,v){this.attrs[k]=v;},append(v){this.children.push(v);}});
    const doc={createElement:output,createElementNS:(ns,tag)=>output(tag),createTextNode:value=>({text:value}),createDocumentFragment:()=>output('fragment')};
    const copy=(...childNodes)=>WorkspaceApp.copyClinicalNodes({childNodes},doc);
    const raw='<img src=x onerror=alert(1)>';
    const safe=copy(el('form',{id:'collab-entry-form',novalidate:''},[el('input',{type:'text',name:'weight',value:raw}),el('button',{'data-action':'show-info',type:'button'},[el('svg',{viewBox:'0 0 24 24',fill:'none'},[el('path',{d:'M1 1'},[],svg)],svg)]),text(raw)]));
    assert.equal(safe.children[0].children[0].attrs.value,raw);
    assert.equal(safe.children[0].children[2].text,raw);
    for(const bad of [el('script'),el('img',{src:'https://example.invalid'}),el('iframe'),el('form',{action:'https://example.invalid'}),el('input',{form:'single-form'}),el('input',{type:'file'}),el('button',{onclick:'alert(1)'}),el('button',{'data-action':'save'}),el('a',{href:'javascript:alert(1)'}),el('svg',{fill:'url(https://example.invalid)'},[],svg),el('foreignObject',{},[],svg)])assert.throws(()=>copy(bad),/invalid_response/);
});

test('confirmed writes remain acknowledged independently of read-back; lost scope is never refreshed as another account',async()=>{
    const {confirmedWriteRefresh}=require('../../src/js/components/collaboration-account.js');
    let writes=0,reads=0,active=true;
    const write=async()=>{writes++;return {id,revision:1,status:'draft'};};
    const ack=await write();
    const read=async()=>{reads++;throw Object.assign(Error('offline'),{code:'request_failed'});};
    assert.equal(await confirmedWriteRefresh(read,()=>active),'refresh_required');
    assert.equal(writes,1);assert.equal(ack.revision,1);
    assert.equal(await confirmedWriteRefresh(async()=>{reads++;},()=>active),'fresh');
    assert.equal(writes,1);assert.equal(reads,2);
    assert.equal(await confirmedWriteRefresh(async()=>{throw Object.assign(Error('forbidden'),{code:'forbidden'});},()=>active),'scope_changed');
    assert.equal(await confirmedWriteRefresh(async()=>{active=false;},()=>active),'scope_changed');
    const fs=require('node:fs'),path=require('node:path'),src=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    assert.match(src,/#refreshConfirmedContribution\(lot,'savedContribution'\)/);
    assert.equal((src.match(/#refreshConfirmedContribution\(lot,'actionSaved'\)/g)||[]).length,2);
    assert.match(src,/if\(this\.#lotRefreshPending\)\{this\.#p\(body,this\.#t\(this\.#busy\?'writeRefreshing':'writeRefresh'\),'notice'\);return;\}/);
});

test('embedded calendar retains native picker in clinical fragment and isolates its events',()=>{
    const fs=require('node:fs'),path=require('node:path');
    const read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8');
    const w=read('src/js/workspace-app.js'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');
    assert.match(w,/data-calendar-open[^\n]+<svg viewBox=/);
    assert.match(w,/data-calendar-native'&&\(tag!=='input'/);
    assert.match(s,/field\.matches\('\[data-calendar-native\]'\)/);
    assert.match(s,/event\.stopPropagation\(\);ui\.openCalendar\(calendar\)/);
    assert.match(c,/\.calendar-control>\[data-calendar-date\]\{[^}]+padding-right:42px/);
    assert.match(c,/\.calendar-control>\.calendar-toggle\{position:absolute/);
    assert.match(c,/\.calendar-fallback>\.calendar-native\{position:static/);
});

test('uncertain clinical write is frozen and retries only within exact account, organization, service and lot',()=>{
    const {PendingClinicalWrite}=require('../../src/js/components/collaboration-account.js');
    const other='81000000-0000-4000-8000-000000000002',lot='81000000-0000-4000-8000-000000000003';
    const scope={accountId:id,organizationId:other,serviceId:id};
    const args={target_org:other,target_service:id,target_lot:lot,subject_key:id,visit_key:other,observation:{weight:12000}};
    const pending=new PendingClinicalWrite(),item=pending.begin(scope,lot,'collab_create_shared_contribution',args);
    args.observation.weight=15000;
    assert.equal(item.payload.observation.weight,12000);assert.ok(Object.isFrozen(item.payload.observation));assert.ok(Object.isFrozen(item.payload));
    assert.equal(pending.forScope({...scope},lot),item);
    for(const bad of [{accountId:other},{organizationId:id},{serviceId:other}])assert.throws(()=>pending.forScope({...scope,...bad},lot),{code:'forbidden'});
    assert.throws(()=>pending.forScope(scope,other),{code:'forbidden'});
    assert.throws(()=>pending.begin(scope,lot,'collab_create_shared_contribution',args),{code:'pending_request'});
    for(const bad of [{id,revision:2,status:'draft'},{id,revision:1,status:'validated'}])assert.throws(()=>pending.accept(item,bad),{code:'invalid_response'});
    assert.ok(pending.active);
    assert.deepEqual(pending.accept(item,{id,revision:1,status:'draft'}),{id,revision:1,status:'draft'});assert.equal(pending.active,false);
    const second=pending.begin(scope,lot,'collab_change_shared_contribution',{target_org:other,target_service:id,target_contribution:other,operation:'validate',expected_revision:2,new_observation:null,reason:'Synthetic'});
    assert.throws(()=>pending.accept(second,{id,revision:3,status:'validated'}),{code:'invalid_response'});
    assert.throws(()=>pending.accept(second,{id:other,revision:3,status:'refused'}),{code:'invalid_response'});
    pending.clear();assert.throws(()=>pending.forScope(scope,lot),{code:'forbidden'});
});
test('pending clinical writes take precedence over editors and require explicit leave warning',()=>{
    const fs=require('node:fs'),path=require('node:path'),src=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    assert.match(src,/#leaveRisk\(\)\{return this\.#clinicalRequests\.active\?'writeExit'/);
    assert.match(src,/if\(this\.#clinicalRequests\.active\)\{\s*this\.#p\(body,this\.#t\('writeUnknown'\)/);
    assert.match(src,/#clinicalRequests\.accept\(item,await this\.#client\.rpc\(item\.name,item\.payload\)\)/);
    assert.match(src,/#clearLot\(\)\{[^\n]+#clinicalRequests\.clear\(\)/);
});

test('historical observations remain recorded inputs and are not silently recalculated',()=>{
    const fs=require('node:fs'),path=require('node:path'),src=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    assert.match(src,/if\(ev\.observation\)this\.#showStoredObservation\(entry,ev\.observation\)/);
    assert.doesNotMatch(src,/calculate\(ev\.observation\)/);
    assert.match(src,/proof\.isConnected&&this\.#workspace\?\.scope===scope/);
});

test('personal transfer preview is local-only and cleared at workspace changes',()=>{
    const fs=require('node:fs'),path=require('node:path'),src=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    const block=src.slice(src.indexOf('    async #openTransferPreview('),src.indexOf('    #contributionView(body){'));
    assert.match(block,/#freshContext\(\)/);assert.match(block,/state\.page\.prepare\(state\.scope,state\.lot\.id/);
    assert.match(block,/this\.#transferPreview!==state\|\|this\.#workspace\?\.scope!==state\.scope/);
    assert.doesNotMatch(block,/\.rpc\(|localStorage|indexedDB|#clinicalMutation\(/);
    assert.match(src,/#clearLot\(\)\{this\.#transferPreview=null/);
});

test('recovering a pending creation retains the original UUID and cannot overwrite a pending operation',()=>{
    const {PendingClinicalWrite}=require('../../src/js/components/collaboration-account.js'),{recoveryItem}=require('../../src/js/services/collaboration-client.js');
    const scope={kind:'organization',accountId:id,organizationId:id,serviceId:id};
    const observation={schemaVersion:1,growthProfile:'who',ageMode:'months',ageYears:2,ageMonths:3,measurementDate:'2026-11-01',gender:'F',position:'H',oedema:'n',weight:12500,height:88};
    const first=new PendingClinicalWrite(),item=first.begin(scope,id,'collab_create_shared_contribution',{target_org:id,target_service:id,target_lot:id,subject_key:id,visit_key:id,observation});
    const next=new PendingClinicalWrite(),restored=next.restore(scope,id,structuredClone(item),recoveryItem);
    assert.equal(restored.payload.request_key,item.payload.request_key);
    assert.throws(()=>next.restore(scope,id,item,recoveryItem),{code:'pending_request'});
    assert.equal(next.forScope(scope,id),restored);
    next.accept(restored,{id,revision:1,status:'draft'});assert.equal(next.active,false);
    const fs=require('node:fs'),path=require('node:path'),src=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    const block=src.slice(src.indexOf('    async #restoreClinicalRecovery('),src.indexOf('    #contributionView(body){'));
    assert.match(block,/#clinicalRequests\.restore\(/);assert.doesNotMatch(block,/\.rpc\(|#retryClinicalWrite\(|localStorage|indexedDB/);
});

test('transfer inbox checks ownership, exact item ordering and terminal receipt consistency',()=>{
    const {safeTransferRows,safeTransferItems,safeTransferReceipt}=require('../../src/js/components/collaboration-account.js');
    const other='81000000-0000-4000-8000-000000000002',date='2026-12-03T00:00:00Z';
    const raw={id,submitted_by:other,created_at:date,item_count:2,source_kind:'personal_local',source_author:'unverified',status:'partial'};
    assert.throws(()=>safeTransferRows([raw],null,id,false),{code:'invalid_response'});
    const row=safeTransferRows([raw],null,id,true)[0];assert.equal(row.count,2);
    assert.throws(()=>safeTransferRows([raw,raw],null,id,true),{code:'invalid_response'});
    assert.throws(()=>safeTransferRows([{...raw,source_author:'verified'}],null,id,true),{code:'invalid_response'});
    const receipt={id,status:'partial',submitted_by:other,reviewer_id:id,source_author:'unverified',reason:'Synthetic',created_at:date,item_count:2,accepted:[{ordinal:2,contribution_id:id}]};
    assert.equal(safeTransferReceipt(receipt,row).accepted[0].ordinal,2);
    assert.throws(()=>safeTransferReceipt({...receipt,accepted:[]},row),{code:'invalid_response'});
    assert.throws(()=>safeTransferReceipt({...receipt,reviewer_id:other},row),{code:'invalid_response'});
    assert.throws(()=>safeTransferReceipt(null,row),{code:'revision_conflict'});
    assert.equal(safeTransferReceipt(null,{...row,status:'pending'}),null);
    const items=[{ordinal:1,subject_id:id,visit_id:id,observation:{weight:12000}},{ordinal:2,subject_id:id,visit_id:other,observation:{weight:13000}}];
    assert.equal(safeTransferItems(items,row,o=>Number.isFinite(o.weight)).length,2);
    assert.throws(()=>safeTransferItems(items.slice().reverse(),row,()=>true),{code:'invalid_response'});
    assert.throws(()=>safeTransferItems([items[0],{...items[1],visit_id:id}],row,()=>true),{code:'invalid_response'});
    const fs=require('node:fs'),path=require('node:path'),src=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    const block=src.slice(src.indexOf('    async #loadTransferInbox('),src.indexOf('    async #openTransferPreview('));
    assert.match(block,/#freshContext\(\)/);assert.doesNotMatch(block,/collab_review_personal_transfer|collab_submit_personal_transfer|localStorage|indexedDB/);
});

test('transfer writes preserve request and exact selection until validated acknowledgement',()=>{
    const {PendingTransferWrite}=require('../../src/js/components/collaboration-account.js');
    const scope={accountId:id,organizationId:id,serviceId:id},base={target_org:id,target_service:id,target_lot:id,request_key:id};
    const pending=new PendingTransferWrite(),args={...base,items:[{subject_key:id,visit_key:id,observation:{weight:12000}}]};
    const item=pending.begin(scope,id,'collab_submit_personal_transfer',args,1);
    args.items[0].observation.weight=13000;assert.equal(item.payload.items[0].observation.weight,12000);
    assert.ok(Object.isFrozen(item.payload.items[0].observation));assert.equal(pending.forScope(scope,id),item);
    assert.throws(()=>pending.accept(item,{id,status:'pending',item_count:2}),{code:'invalid_response'});
    assert.ok(pending.active);pending.accept(item,{id,status:'pending',item_count:1});assert.ok(!pending.active);
    const review=pending.begin(scope,id,'collab_review_personal_transfer',{...base,target_transfer:id,accepted_ordinals:[2],reason:'Synthetic'},2);
    assert.throws(()=>pending.accept(review,{id,status:'accepted',accepted_count:1,refused_count:1}),{code:'invalid_response'});
    assert.throws(()=>pending.forScope({...scope,accountId:'81000000-0000-4000-8000-000000000002'},id),{code:'forbidden'});
    assert.deepEqual(pending.accept(review,{id,status:'partial',accepted_count:1,refused_count:1}),{id,status:'partial',accepted_count:1,refused_count:1});
});

test('session expiry recovery preserves encrypted creation only in the exact originating scope',async()=>{
    const {SessionCreationRecovery,PendingClinicalWrite}=require('../../src/js/components/collaboration-account.js'),{recoveryItem}=require('../../src/js/services/collaboration-client.js');
    const other='81000000-0000-4000-8000-000000000002',scope={kind:'organization',accountId:id,organizationId:id,serviceId:other};
    const obs={schemaVersion:1,growthProfile:'who',ageMode:'months',ageYears:2,ageMonths:3,measurementDate:'2026-11-01',gender:'F',position:'H',oedema:'n',weight:12500,height:88};
    const pending=new PendingClinicalWrite(),item=pending.begin(scope,id,'collab_create_shared_contribution',{target_org:id,target_service:other,target_lot:id,subject_key:id,visit_key:other,observation:obs});
    const sealed=new SessionCreationRecovery();
    await sealed.seal(scope,id,item,recoveryItem);pending.clear();
    assert.ok(sealed.matches(scope,id));assert.ok(!sealed.matches(scope,other));assert.ok(!JSON.stringify(sealed).includes('12500'));
    await assert.rejects(()=>sealed.open({...scope,accountId:other},id,recoveryItem),{code:'forbidden'});
    await assert.rejects(()=>sealed.open(scope,other,recoveryItem),{code:'forbidden'});
    const restored=await sealed.open(scope,id,recoveryItem);assert.deepEqual(restored,item);
    assert.equal(restored.payload.request_key,item.payload.request_key);
    sealed.discardOtherAccount(other);assert.ok(!sealed.forAccount(id));
    await assert.rejects(()=>sealed.open(scope,id,recoveryItem),{code:'forbidden'});
    sealed.clear();
});

test('activity periods use UTC calendar boundaries and reject malformed or foreign response data',()=>{
    const {activityPeriod,activityBounds,safeActivity}=require('../../src/js/components/collaboration-account.js');
    const now=new Date('2026-12-04T13:00:00Z');
    assert.deepEqual(activityPeriod('week',now),{from:'2026-11-30',to:'2026-12-04'});
    assert.deepEqual(activityPeriod('quarter',now),{from:'2026-10-01',to:'2026-12-04'});
    assert.deepEqual(activityBounds('2026-12-04','2026-12-04'),{from_date:'2026-12-04',to_date:'2026-12-05'});
    for(const args of [['2026-02-30','2026-03-01'],['2026-12-04','2026-12-03'],['2024-01-01','2026-01-01']])assert.throws(()=>activityBounds(...args),{code:'invalid_input'});
    const params={...activityBounds('2026-12-01','2026-12-04'),page_size:25,page_offset:0};
    const result={scope:'self',from_date:params.from_date,to_date:params.to_date,timezone:'UTC',eligible:1,zero:1,first_submissions:0,submissions:0,validations:0,refusals:0,correction_requests:0,rows:[{user_id:id,display_name:'Synthetic',first_submissions:0,submissions:0}]};
    assert.equal(safeActivity(result,params,id,false).zero,1);
    const other='81000000-0000-4000-8000-000000000002';
    for(const bad of [{scope:'service'},{zero:2},{first_submissions:1},{rows:[{...result.rows[0],user_id:other}]},{rows:[{...result.rows[0],observation:{}}]}])assert.throws(()=>safeActivity({...result,...bad},params,id,false),{code:'invalid_response'});
});


test('evidenced creation and correction acknowledgements must match the frozen digest and revision',()=>{
    const {PendingClinicalWrite}=require('../../src/js/components/collaboration-account.js');
    const other='81000000-0000-4000-8000-000000000002',scope={accountId:id,organizationId:id,serviceId:other},p=new PendingClinicalWrite();
    const args={target_org:id,target_service:other,target_lot:id,target_contribution:null,subject_key:id,visit_key:other,expected_revision:0,reason:null,observation:{weight:12500},evidence_text:'fixture',evidence_digest:'a'.repeat(64)};
    assert.throws(()=>p.begin(scope,other,'collab_write_evidenced_observation',args),{code:'forbidden'});
    const first=p.begin(scope,id,'collab_write_evidenced_observation',args);
    const ack={id,revision:1,status:'draft',evidence_digest:args.evidence_digest,verification:'client_unverified'};
    assert.throws(()=>p.accept(first,{...ack,evidence_digest:'b'.repeat(64)}),{code:'invalid_response'});assert.ok(p.active);
    assert.throws(()=>p.accept(first,{...ack,verification:'verified'}),{code:'invalid_response'});p.accept(first,ack);
    const second=p.begin(scope,id,'collab_write_evidenced_observation',{...args,target_contribution:id,subject_key:null,visit_key:null,expected_revision:2,reason:'synthetic'});
    assert.throws(()=>p.accept(second,{...ack,revision:3,status:'validated'}),{code:'invalid_response'});
    p.accept(second,{...ack,revision:3,status:'correction'});assert.equal(p.active,false);
});


test('tab recovery preserves transfer submission and review identity without replacing an unresolved capsule',async()=>{
    const {SessionCreationRecovery,PendingTransferWrite}=require('../../src/js/components/collaboration-account.js'),{sessionRecoveryItem}=require('../../src/js/services/collaboration-client.js');
    const other='81000000-0000-4000-8000-000000000002',subject='81000000-0000-8000-8000-000000000003',visit='81000000-0000-8000-8000-000000000004';
    const scope={kind:'organization',accountId:id,organizationId:id,serviceId:other};
    const obs={schemaVersion:1,growthProfile:'who',ageMode:'months',ageYears:2,ageMonths:3,measurementDate:'2026-11-01',gender:'F',position:'H',oedema:'n',weight:12500,height:88};
    const first=new PendingTransferWrite(),sealed=new SessionCreationRecovery();
    const p=first.begin(scope,id,'collab_submit_personal_transfer',{target_org:id,target_service:other,target_lot:id,request_key:other,items:[{subject_key:subject,visit_key:visit,observation:obs}]},1);
    await sealed.seal(scope,id,p,sessionRecoveryItem);
    assert.ok(sealed.matchesItem(scope,id,p));
    const next=new PendingTransferWrite(),review=next.begin(scope,id,'collab_review_personal_transfer',{target_org:id,target_service:other,target_lot:id,target_transfer:other,accepted_ordinals:[],reason:'Synthetic refusal',request_key:id},1);
    await assert.rejects(()=>sealed.seal(scope,id,review,sessionRecoveryItem),{code:'pending_request'});
    first.clear();const restored=first.restore(scope,id,await sealed.open(scope,id,sessionRecoveryItem),sessionRecoveryItem);
    assert.deepEqual(restored,p);assert.equal(restored.payload.request_key,other);
    await assert.rejects(()=>sealed.open({...scope,serviceId:id},id,sessionRecoveryItem),{code:'forbidden'});
    first.accept(restored,{id,status:'pending',item_count:1});sealed.clear();
    await sealed.seal(scope,id,review,sessionRecoveryItem);next.clear();
    const resumed=next.restore(scope,id,await sealed.open(scope,id,sessionRecoveryItem),sessionRecoveryItem);
    assert.deepEqual(resumed,review);assert.throws(()=>next.accept(resumed,{id:other,status:'accepted',accepted_count:1,refused_count:0}),{code:'invalid_response'});
    next.accept(resumed,{id:other,status:'refused',accepted_count:0,refused_count:1});sealed.clear();
});


test('organization activity adds only authorized action counts, never persons or denied services',()=>{
    const {organizationActivitySummary:S}=require('../../src/js/components/collaboration-account.js');
    const a='81000000-0000-4000-8000-000000000001',b='81000000-0000-4000-8000-000000000002';
    const metrics={first_submissions:2,submissions:3,validations:1,refusals:0,correction_requests:1};
    assert.deepEqual(S([{service:a,metrics},{service:b,metrics:null}]),{accessible:1,total:2,metrics});
    assert.throws(()=>S([{service:a,metrics},{service:a,metrics}]),{code:'invalid_response'});
    assert.throws(()=>S([{service:a,metrics:{...metrics,eligible:5}}]),{code:'invalid_response'});
    assert.throws(()=>S([{service:a,metrics:{...metrics,first_submissions:4}}]),{code:'invalid_response'});
    assert.throws(()=>S([{service:a,metrics:{...metrics,submissions:Number.MAX_SAFE_INTEGER}},{service:b,metrics}]),{code:'invalid_response'});
});

test('queued clinical replay checks current permissions and original authoritative response',()=>{
    const {queueOperationAllowed:A,verifyQueuedReply:V}=require('../../src/js/components/collaboration-account.js');
    const {validateQueueOperation}=require('../../src/js/services/collaboration-client.js');
    const a='81000000-0000-4000-8000-000000000001',o='81000000-0000-4000-8000-000000000002',s='81000000-0000-4000-8000-000000000003';
    const scope={kind:'organization',accountId:a,organizationId:o,serviceId:s},lot=a;
    const item={account:a,org:o,service:s,lot,name:'collab_change_shared_contribution',payload:{target_org:o,target_service:s,target_contribution:a,operation:'validate',expected_revision:2,new_observation:null,reason:'synthetic review',request_key:o}};
    const ctx={synthetic:true,permissions:{contribute:true,read_own:true,review:false,read_all:false}};
    assert.equal(A(ctx,item),false);
    assert.equal(A({...ctx,permissions:{review:true,read_all:true}},item),true);
    assert.equal(A({...ctx,synthetic:false,permissions:{review:true,read_all:true}},item),false);
    assert.equal(V(scope,lot,item,{id:a,revision:3,status:'validated'},validateQueueOperation),true);
    assert.throws(()=>V(scope,lot,item,{id:a,revision:4,status:'validated'},validateQueueOperation),{code:'invalid_response'});
});


test('queued transition verifies exact record membership in current lot before transport',async()=>{
    const {uuidPredecessor:P,checkQueuedLot:C}=require('../../src/js/components/collaboration-account.js');
    const scope={accountId:id,organizationId:id,serviceId:id},lot=id,target='81000000-0000-4000-8000-000000000002';
    assert.equal(P(target),id);assert.equal(P('00000000-0000-0000-0000-000000000000'),null);
    assert.equal(P('81000000-0000-4000-8000-000000000000'),'81000000-0000-4000-7fff-ffffffffffff');
    const item={name:'collab_change_shared_contribution',payload:{target_contribution:target}};
    const row={id:target,subject_id:id,visit_id:id,created_by:id,created_at:'2026-12-06T00:00:00Z',updated_at:'2026-12-06T00:00:00Z',revision:2,status:'submitted',observation:{}};
    let result=[row],active=true;
    const client={async rpc(n,p){assert.equal(n,'collab_list_shared_contributions');assert.deepEqual(p,{target_org:id,target_service:id,target_lot:lot,after_id:id,page_size:1});return result;}};
    assert.equal(await C(client,scope,lot,item,()=>true,()=>active),true);
    result=[];assert.equal(await C(client,scope,lot,item,()=>true,()=>active),false);
    result=[{...row,id:'81000000-0000-4000-8000-000000000003'}];assert.equal(await C(client,scope,lot,item,()=>true,()=>active),false);
    result=[row];active=false;assert.equal(await C(client,scope,lot,item,()=>true,()=>active),false);
});

test('new writes fail closed if either recovery store cannot be inspected',()=>{
    const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    const guard=s.slice(s.indexOf('async #guardNewDurable('),s.indexOf('async #prepareDurable('));
    assert.match(guard,/await this\.#readDurableStatus\(scope,lot\)/);
    assert.match(guard,/if\(!this\.#durableAvailable\)throw coded\('recovery_storage'\)/);
    assert.match(guard,/if\(!this\.#queueAvailable\)throw coded\('recovery_storage'\)/);
});


test('ordinary clinical and transfer paths use queue persistence before dispatch, legacy retries remain separate',()=>{
    const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    const dispatch=s.slice(s.indexOf('async #dispatchNewQueued('),s.indexOf('async #queueReplay('));
    assert.ok(dispatch.indexOf('Q.enqueue(')<dispatch.indexOf('Q.replayNext('));
    assert.match(dispatch,/requireEmpty:true/);assert.match(dispatch,/expectedToken:entry.token/);
    const clinical=s.slice(s.indexOf('async #clinicalMutation('),s.indexOf('async #retryClinicalWrite('));
    assert.match(clinical,/#dispatchNewQueued\(/);assert.doesNotMatch(clinical,/\.rpc\(/);
    const transfers=s.slice(s.indexOf('async #sendTransfer('),s.indexOf('async #retryTransferWrite('));
    assert.equal((transfers.match(/#dispatchNewQueued\(/g)||[]).length,2);assert.doesNotMatch(transfers,/#retryTransferWrite\(/);
});
test('v2 safety action refuses nonempty destination and rereads the saved file without publishing',()=>{
    const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    const save=s.slice(s.indexOf('async #saveSegmentedServiceBackup('),s.indexOf('async #captureServiceBackup('));
    assert.match(save,/await handle.getFile\(\)\)\.size!==0/);
    assert.ok(save.indexOf('helper.writeFile(')<save.indexOf('helper.verifySafetyFile('));
    assert.doesNotMatch(save,/\.publish\(/);
});


test('ordinary queue transport uses bound lot RPC and publication requires an exact safety plan and durable journal',()=>{
    const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    assert.match(s,/dispatch:queued=>window\.CollaborationObservation\.scopedClinicalTransport/);
    assert.match(s,/dispatch:item=>window\.CollaborationObservation\.scopedClinicalTransport/);
    const block=s.slice(s.indexOf('async #segmentedPublication('),s.indexOf('async #cancelSegmentedStage('));
    assert.ok(block.indexOf('reserve(J.expected(')<block.indexOf('J.request('));
    assert.match(block,/collab_segmented_restore_publication_available/);
    assert.match(block,/action==='publish'\)throw coded\('pending_request'\)/);
});


test('service notifications clear on workspace change and render only strict validated feed after current authorization',()=>{
    const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    assert.match(s,/#clearWorkspace\(\)\{[^\n]*#notifications=null/);
    const block=s.slice(s.indexOf('async #loadNotifications('),s.indexOf('#workspaceView(body,nav){'));
    assert.match(block,/const reads=\[this\.#notificationRequest\(scope,days,after\)\],prefetched=this\.#cachedServiceNavigation\(scope,ctx,reads\)/);
    assert.match(block,/prefetched\?\?this\.#readNavigation\(this\.#serviceReadRequest\(scope,ctx,reads\)\)/);
    assert.match(block,/const latest=prefetched\?ctx:await this\.#freshContext\(\)/);
    const context=block.indexOf('const ctx=verified?.scope===scope&&verified.context===this.#workspaceContext?verified.context:await this.#freshContext()');
    assert.ok(context>=0&&context<block.indexOf('prefetched=this.#cachedServiceNavigation'));
    assert.match(block,/safeServiceNotificationPage\(raw,scope,params,review\)/);
    assert.match(block,/review!==\(latest.permissions.review&&latest.permissions.read_all\)/);
    assert.doesNotMatch(block,/innerHTML|\.reason|\.observation/);
});
test('v2 cancellation and legacy restoration check shared publication journal before mutation',()=>{
    const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    const cancel=s.slice(s.indexOf('async #cancelSegmentedStage('),s.indexOf('#segmentedRestoreView(body,b){'));
    assert.ok(cancel.indexOf('SegmentedPublicationJournal.run(')<cancel.indexOf('SegmentedServiceBackup.cancelStage('));
    const legacy=s.slice(s.indexOf('async #restoreServiceBackup('),s.indexOf('async #prepareSegmentedRestore('));
    assert.ok(legacy.indexOf('SegmentedPublicationJournal.run(')<legacy.indexOf("rpc('collab_restore_service_backup'"));
});


test('notification dates are inclusive rolling UTC windows, including month and year boundaries',()=>{
    const {notificationFromDate:from}=require('../../src/js/components/collaboration-account.js');
    const now=new Date('2026-12-06T23:59:59Z');
    assert.equal(from(1,now),'2026-12-06');
    assert.equal(from(7,now),'2026-11-30');
    assert.equal(from(30,now),'2026-11-07');
    assert.equal(from(7,new Date('2027-01-01T00:01:00Z')),'2026-12-26');
    assert.equal(from(30,new Date('2024-03-01T00:01:00Z')),'2024-02-01');
    assert.equal(from(1,new Date('2026-12-07T00:30:00+01:00')),'2026-12-06');
    assert.throws(()=>from(0,now),{code:'invalid_input'});
    assert.throws(()=>from(31,now),{code:'invalid_input'});
    assert.throws(()=>from(7,new Date(NaN)),{code:'invalid_input'});
});

test('H23/H24/H26 local SQL regression guards catch malformed delimiters and fixture privilege omissions',()=>{
    const fs=require('node:fs'),path=require('node:path'),root=path.join(__dirname,'../..');
    const read=p=>fs.readFileSync(path.join(root,p),'utf8');
    // Focused lexical regression, NOT a PostgreSQL parser or SQL execution.
    for(const p of ['supabase/candidates/segmented_restore_publication.sql','supabase/tests/lot_bound_contribution_transition_local.sql','supabase/tests/service_notification_feed_local.sql','supabase/tests/local_transfer_evidence_workflow.sql','supabase/tests/segmented_restore_publication_local.sql']){
        const sql=read(p);
        assert.doesNotMatch(sql,/\b(?:as|do)\s+\$(?!\$|[A-Za-z_][A-Za-z0-9_]*\$)|\bend\$(?!\$|[A-Za-z_][A-Za-z0-9_]*\$)/i,p);
        const tags=sql.match(/\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/g)||[];
        const counts=new Map();for(const tag of tags)counts.set(tag,(counts.get(tag)||0)+1);
        for(const [tag,n] of counts)assert.equal(n%2,0,p+' unpaired '+tag);
    }
    const transfer=read('supabase/tests/local_transfer_evidence_workflow.sql');
    assert.doesNotMatch(transfer,/exception when insufficient_privilege then null;end if;/i);
    assert.match(transfer,/visible_after is distinct from visible_before/);
    assert.match(read('supabase/tests/segmented_restore_publication_local.sql'),/grant execute on function pg_temp\.capture\(uuid,uuid\),pg_temp\.stage_plan\(uuid,uuid,jsonb\) to authenticated;/i);
    const feed=read('supabase/candidates/service_notification_feed.sql');
    assert.match(feed,/today-from_date>29/);
    assert.equal((feed.match(/created_at<\(today\+1\)::timestamp/g)||[]).length,2);
});


test('notification state actions bind current page, account and scope, invite count has no recipient input',()=>{
    const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    const block=s.slice(s.indexOf('async #changeNotificationRead('),s.indexOf('#workspaceView(body,nav){'));
    assert.match(block,/n.feed.items.includes\(item\)/);
    assert.match(block,/this.#notifications!==n\|\|this.#workspace\?\.scope!==scope/);
    assert.match(block,/collab_set_service_notification_read/);assert.match(block,/collab_set_service_notification_preference/);
    assert.ok(block.includes("load([...n.trail,f.items.at(-1)],1)"));
    assert.ok(block.includes("load(n.trail.slice(0,-1),NOTIFICATION_BATCH_SIZE/NOTIFICATION_PAGE_SIZE)"));
    assert.ok(block.includes("#loadNotifications(n.days,after,after?f.only_unread:null,trail,page)"));
    const invite=s.slice(s.indexOf('async #checkMyInvitations('),s.indexOf('#spaces(body){'));
    assert.match(invite,/rpcReadGroup\(\[\['collab_my_pending_invitation_count',\{\}\],\['collab_my_pending_invitation_details'/);
    assert.doesNotMatch(invite,/email|token/);
});


test('organization management overview validates full totals separately from visible page and denied services',()=>{
    const {safeOrganizationOverview:O}=require('../../src/js/components/collaboration-account.js');
    const svc='81000000-0000-4000-8000-000000000002',other='81000000-0000-4000-8000-000000000003';
    const params={target_org:id,from_date:'2026-12-01',to_date:'2026-12-07',after_id:null,page_size:1};
    const metrics={first_submissions:1,submissions:1,validations:0,refusals:0,correction_requests:0,contributions:1,submitted:1,correction:0,validated:0,refused:0,archived:0,lots:1,pending_transfers:0};
    const data={organization_id:id,account_id:id,from_date:params.from_date,to_date:params.to_date,timezone:'UTC',total_services:3,accessible_services:2,active_members:4,pending_invitations:1,metrics:{...metrics,first_submissions:2,submissions:2,contributions:2,submitted:2,lots:2},eligible_people:3,zero_people:1,rows:[{service:svc,metrics}]};
    assert.equal(O(data,params,id,[{id:svc,role:'manager'}]).metrics.contributions,2);
    for(const bad of [{account_id:other},{eligible_people:5},{accessible_services:0},{rows:[{service:other,metrics}]},{metrics:{...metrics,submitted:2}},{metrics:{...data.metrics,observation:{}}}])assert.throws(()=>O({...data,...bad},params,id,[{id:svc,role:'manager'}]),{code:'invalid_response'});
    assert.throws(()=>O(data,params,id,[{id:svc,role:null}]),{code:'invalid_response'});
    const empty={...data,accessible_services:0,metrics:null,eligible_people:null,zero_people:null,rows:[{service:svc,metrics:null}]};
    assert.equal(O(empty,params,id,[{id:svc,role:null}]).metrics,null);
});
test('platform overview only accepts non-clinical exact aggregates bound to the current administrator',()=>{
    const {safePlatformOverview:P}=require('../../src/js/components/collaboration-account.js');
    const report={account_id:id,accounts:4,confirmed_accounts:3,organizations:2,verified:1,unverified:0,suspended:1,services:3,pending_invitations:1,quota_overrides:0,application_relation_bytes:32768};
    assert.deepEqual(P(report,id),report);
    for(const bad of [{confirmed_accounts:5},{organizations:3},{application_relation_bytes:-1},{contributions:4},{account_id:'81000000-0000-4000-8000-000000000002'}])assert.throws(()=>P({...report,...bad},id),{code:'invalid_response'});
});

test('account results use the shared transient notice center and retain input validation',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),b=read('src/js/workspace-bootstrap.js'),c=read('src/css/workspace.css');assert.ok(s.includes("globalThis.ZScoreNotices?.push(this.#t(key)"));assert.ok(s.includes("const key=this.#message;this.#message=''"));assert.ok(!s.includes('collab-toast-floating'));assert.ok(b.includes("this.host.setAttribute('popover','manual')"));assert.ok(b.includes("d.matches(':modal')"));assert.ok(c.includes('.zscore-notice-stack{position:fixed'));assert.ok(s.includes("this.#heading(body,'loginTitle');"));assert.ok(s.includes("confirm.setCustomValidity"));});

test('auth dialogs ignore backdrop presses and use one timed accessible information bubble with compact codes',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');assert.match(s,/if\(!outside\(e\)\)return;e\.preventDefault\(\)/);assert.match(s,/startedOutside&&dialog\.classList\.contains\('collab-dashboard'\)&&window\.matchMedia\('\(max-width: 680px\)'\)\.matches&&!this\.#busy&&!this\.#enrollment&&await this\.#mayLeaveClinical\(\)/);assert.match(s,/setTimeout\(\(\)=>this\.#hideInfo\(\),4000\)/);assert.doesNotMatch(s,/b\.title=this\.#t\(key\);b\.setAttribute\('aria-label',this\.#t\(key\)\);b\.append\(this\.#glyph\(kind\)\)/);assert.match(s,/b\.setAttribute\('aria-describedby',tip\.id\)/);assert.match(s,/\['code','totp'\]\.includes\(key\)\)wrap\.classList\.add\('collab-code-field'\)/);assert.match(s,/this\.#dialog\.append\(tip\)/);assert.match(s,/tip\.showPopover\(\)/);assert.match(s,/this\.#placeBubble\(tip,button\)/);assert.match(s,/vh-b\.height-margin/);assert.match(c,/\.collab-info-tip\.is-detached\{display:block;position:fixed/);assert.match(c,/\.collab-info-fallback\{overflow:visible\}/);assert.doesNotMatch(c,/\.collab-info:hover \.collab-info-tip/);});

test('email change presents both independent code inputs with a single sequential submit and clears confirmations on resend',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');const view=s.slice(s.indexOf('    #emailChangeView(body){'),s.indexOf('    #page(parent,rows,cursor,load){'));assert.match(view,/this\.#headingInfo\(body,'emailChangeTitle','emailChangeHelp'\)/);assert.match(view,/for\(const side of \['old','new'\]\)/);assert.match(view,/input\.pattern='\[0-9\]\{6,10\}'/);assert.match(view,/this\.#client\.confirmEmailChange\(side,codes\[side\],ctx\)/);assert.match(view,/if\(result\.completed\)\{this\.#afterSignout\(\)/);assert.match(view,/this\.#emailConfirmed\.add\(side\)/);assert.match(view,/requestEmailChange\(ctx\.pending\);this\.#emailConfirmed\.clear\(\)/);assert.doesNotMatch(view,/#emailSide|dataset\.emailSide/);assert.match(view,/this\.#link\(resendRow,'resend'/);assert.ok(view.indexOf("this.#resendLabel(resend)")<view.indexOf("for(const side of ['old','new'])"));assert.doesNotMatch(view,/this\.#button\(resendRow/);assert.match(c,/\.collab-email-confirm-row\{display:grid/);assert.match(c,/\.collab-labeled-icon/);});


test('password change reveals the email security code only after an explicit server reauthentication response',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');const v=s.slice(s.indexOf('    #password(body,recovery=false){'),s.indexOf('    #emailChangeView(body){'));assert.match(v,/#headingInfo\(body,'passwordTitle','passwordSecurityHelp'\)/);assert.match(v,/if\(this\.#passwordCodeRequired\)fields\.push\(\['nonce','text','',true,8,'one-time-code'\]\)/);assert.match(v,/\['reauthentication_needed','reauthentication_not_valid'\]\.includes\(e\?\.code\)\)this\.#passwordCodeRequired=true;throw e/);assert.match(v,/if\(this\.#passwordCodeRequired\)\{\s*const receive=this\.#inline\(form,'nonce','reauth'/);assert.match(v,/await this\.#client\.requestReauthentication\(\)/);assert.match(v,/#resendLabel\(receive,'reauth',this\.#passwordCodeUntil\)/);assert.match(s,/#afterSignout\(\)\{this\.#resetPasswordCode\(\)/);assert.match(s,/Code de sécurité reçu par e-mail/);assert.match(s,/Recevoir un code/);});


test('account password strength is advisory, treats predictable and numeric passwords conservatively',()=>{const {accountPasswordStrength:s}=require('../../src/js/components/collaboration-account.js');assert.equal(s(''),0);for(const p of ['12345678','00000000','87654321','password123','Abcd1234Abcd1234','50731928'])assert.equal(s(p),1,p);assert.equal(s('507319284651'),2);assert.equal(s('G7!cR2#kW9@m'),3);const fs=require('node:fs'),path=require('node:path'),src=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.match(src,/if\(\['newPassword','confirmPassword'\]\.includes\(key\)\)input\.minLength=8/);assert.match(src,/password\.minLength=12/);assert.match(src,/strength\.textContent=level\?/);});


test('dashboard identity replaces logo, groups MFA and logout, limits backdrop dismissal to the idle mobile dashboard and adapts organization actions',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');const start=s.indexOf('        if(dashboard){'),end=s.indexOf('        }else{',start),header=s.slice(start,end);assert.match(header,/this\.#client\.accountEmail/);assert.doesNotMatch(header,/#iconButton\(accountLine,'optionalMfa','lockOff'/);assert.match(s,/#button\(security,'activateMfa'/);assert.match(s,/collab-account-open/);assert.match(header,/#iconButton\(accountLine,'logout','logout'/);assert.doesNotMatch(header,/brand-mark|Z-Score Niger/);const spaces=s.slice(s.indexOf('    #spaces(body){'),s.indexOf('    async #loadAccounts'));assert.doesNotMatch(spaces,/optionalMfaHelp|#button\(more,'optionalMfa'/);assert.match(spaces,/#iconButton\(listToolbar,'refresh'/);assert.match(spaces,/listToolbar.prepend\(refresh\)/);assert.match(spaces,/#iconButton\(orgActions,'createOrg'/);assert.match(c,/\.collab-org-actions\{grid-column:2;grid-row:1/);assert.match(c,/\.collab-dashboard-close\{grid-area:1\/3/);assert.doesNotMatch(c,/\.collab-header-actions:has\(\.collab-dashboard-close\)\{display:none\}/);});


test('dashboard separates organization navigation, invitation destination and account security',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),c=fs.readFileSync(path.join(__dirname,'../../src/css/workspace.css'),'utf8');const v=s.slice(s.indexOf('    #spaces(body){'),s.indexOf('    async #loadAccounts'));assert.match(s,/#myInvitationsOpen=false;#treeInbox=false;#treeGroups=new Map\(\);#treeServicesOpen=true;#accountSecurityOpen=false;/);assert.match(v,/this\.#switch\('createOrganization'\)/);assert.doesNotMatch(v,/#form\(organizations,'createOrg'/);assert.match(s,/#createOrganization\(body\)\{[\s\S]*?this\.#form\(body,'createOrg'/);assert.ok(v.indexOf("detailHost.append(section)")<v.indexOf("const invitations="));assert.match(v,/organizations.hidden=collapsed/);assert.ok(v.includes("if(this.#treeInbox)detailHost.append(invitations)"));assert.doesNotMatch(v,/collab-tree-inbox/);assert.ok(v.includes("if(this.#treeInbox)left.hidden=true"));assert.ok(!v.includes('secondary.append(invitations)'));assert.match(v,/this\.#myInvitationsOpen=true;inviteRefresh/);assert.match(v,/#iconButton\(inviteHeaderActions,'refresh','refresh'/);assert.match(v,/#button\(inviteHeaderActions,'inviteAccept'/);assert.ok(v.indexOf("this.#button(inviteHeaderActions,'inviteAccept'")<v.indexOf("this.#iconButton(inviteHeaderActions,'refresh'"));assert.doesNotMatch(v,/this\.#t\('inboxEmpty'\)/);assert.match(v,/this\.#openAccount\(\)/);assert.match(v,/collab-account-open/);assert.doesNotMatch(v,/collab-security-actions/);assert.match(s,/#button\(sessions,'logoutAll'/);assert.doesNotMatch(v,/#button\(invitations,'invitationCheck'/);assert.match(c,/\.collab-inbox-actions \.collab-invitation-refresh\{position:static/);});


test('mobile dashboard provides an explicit non-signout close and dedicated identity layout',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');const start=s.indexOf('        if(dashboard){'),end=s.indexOf('        }else{',start),header=s.slice(start,end);assert.match(header,/#button\(actions,'close',async\(\)=>\{if\(!this\.#busy&&!this\.#enrollment&&await this\.#mayLeaveClinical\(\)\)d\.close\(\);\}\)/);assert.match(header,/collab-dashboard-logout/);assert.doesNotMatch(header,/collab-dashboard-lock/);assert.match(c,/\.collab-account-address\{grid-area:2\/1\/3\/3/);assert.match(c,/\.collab-dashboard-lock\{grid-area:2\/3/);assert.match(c,/\.collab-dashboard-logout\{grid-area:1\/2/);assert.match(c,/\.collab-dashboard-section\{border:1px solid var\(--line\)/);});


test('account panel restores only a stored session on login opening through normal verified auth path',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');const open=s.slice(s.indexOf('    #initClient(){'),s.indexOf('    #t(key)'));assert.match(open,/authStorage=window\.localStorage/);assert.match(open,/this\.#client\.hasStoredSession/);assert.match(open,/await this\.#client\.restoreSession\(\);if\(state\.accountId\)await this\.#afterAuth\(\)/);});


test('collaboration navigation mounts the shared guarded panel as a page while preserving auth dialogs and personal forms',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),a=read('src/js/workspace-app.js'),c=read('src/css/workspace.css');assert.match(a,/references','collaboration','settings'/);assert.match(a,/id="collaboration-page"/);assert.match(a,/this\.accountPanel\?\.parkPage\(\)/);assert.match(a,/this\.accountPanel\.open\(this\.prefs\.language,document\.getElementById\('collaboration-entry-button'\),host\)/);assert.match(a,/!await this\.accountPanel\.leavePage\(\)/);assert.match(s,/this\.#client\.state\.phase==='ready'&&!\['password','emailChange','mfaSetup','joinInvitation','createOrganization','createService','memberEdit','renameOrganization','editServiceMetadata','editProfileName','mfaManage','accountSecurity'\]\.includes\(this\.#view\)/);assert.match(s,/if\(!d\.open\)d\.show\(\)/);assert.match(s,/if\(!d\.open\)d\.showModal\(\)/);assert.match(s,/if\(this\.#busy\|\|this\.#enrollment\|\|this\.#actionDialog\.open\|\|!await this\.#mayLeaveClinical\(\)\|\|this\.#busy\|\|this\.#enrollment\)return false/);assert.match(c,/\.collab-page-mode\[open\]\{position:static/);assert.match(c,/\.collab-page-mode \.collab-body\{overflow:visible;max-height:none/);});


test('desktop and mobile navigation both expose the collaborative page without a redundant account card in settings',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/workspace-app.js'),'utf8');const nav=s.slice(s.indexOf('<nav id="main-nav"'),s.indexOf('</nav></aside>'));assert.match(nav,/'references','collaboration','settings'/);assert.match(nav,/data-page="\$\{p\}"/);const settings=s.slice(s.indexOf('    settingsHTML() {'),s.indexOf('    settingsHTML() {')+3500);assert.doesNotMatch(settings,/#accountButtonHTML|accountButtonHTML\('settings'\)|CollaborationAccountPanel\.label/);assert.match(settings,/settings-preferences/);assert.match(s,/id="collaboration-header-account"/);assert.match(s,/id="collaboration-header-context"/);});


test('organization dashboard separates service management, activity and administrative panes without changing role gates',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),c=fs.readFileSync(path.join(__dirname,'../../src/css/workspace.css'),'utf8');const v=s.slice(s.indexOf('    #spaces(body){'),s.indexOf('    async #loadAccounts'));assert.match(v,/collab-overview-grid/);assert.match(v,/collab-org-card/);assert.match(v,/const canManage=\['owner','admin'\]\.includes\(o.role\)/);assert.match(v,/else if\(canManage&&this\.#orgPane==='activity'\)this\.#organizationActivityView\(pane,o\)/);assert.ok(v.includes("if(this.#directoryKind==='invitations')this.#invitationSection(pane,o);else this.#memberSection(pane,o)"));assert.doesNotMatch(v,/\['invites','tabInvites'/);assert.match(v,/else if\(canManage&&this\.#orgPane==='ownership'\)\{[^\n]*this\.#ownershipSection\(pane,o\)/);assert.match(v,/this\.#switch\('createService'\)/);assert.doesNotMatch(v,/#form\(pane,'createService'/);assert.match(v,/if\(canManage\)\{const edit=this\.#iconButton\(actions,'editServiceMetadata','ellipsis'/);assert.match(v,/this\.#switch\('editServiceMetadata'\)/);assert.doesNotMatch(v,/'serviceMembers'/);assert.ok(v.includes("if(s.role&&!s.archived){const open=this.#el('button',s.name,'collab-service-open collab-service-name-link'"));assert.match(c,/\.collab-org-activity-form\{grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\) auto/);});


test('split organization list and detail, guarded switch, scoped data publication and mobile collapse',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css'),app=read('src/js/workspace-app.js');assert.match(s,/detailHost.append\(section\)/);assert.ok(s.includes("if(this.#busy||!row.isConnected||!await this.#canSwitchOrganization()||this.#busy||!row.isConnected)return"));assert.ok(s.includes("if(this.#org?.id===o.id&&!this.#treeInbox){this.#closeOrganization()"));assert.match(s,/this\.#org=null;this\.#services=\[\];this\.#servicePageData=null;this\.#quota=null;this\.#serviceCursor=null/);assert.match(s,/this\.#org=org;this\.#services=services;this\.#servicePageData=servicePage;this\.#serviceCursor=after;this\.#quota=quota/);assert.match(s,/this\.#inviteDelivery\|\|this\.#inviteAttempt.organization/);assert.match(s,/organizations.hidden=collapsed/);assert.match(s,/this\.#treeNavigateOrg\(key,org\)/);assert.match(s,/this\.#navigateOrgPane\(key,org\)/);assert.match(s,/this\.#selectOrgPane\(key,org\)/);assert.match(c,/\.collab-list-panel,#collaboration-dialog \.collab-detail-host\{overflow-y:auto/);assert.match(c,/\.collab-split-layout,#collaboration-dialog \.collab-split-layout.is-list-collapsed\{grid-template-columns:minmax\(0,1fr\)/);assert.match(app,/mobile-floating-menu/);});


test('mobile organization selector exposes actual selected organization, compact period presets and retains existing floating navigation',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css'),a=read('src/js/workspace-app.js');assert.match(s,/if\(collapsed&&this\.#org\)/);assert.match(s,/this\.#el\('strong',this\.#org.name\)/);assert.match(s,/#periodForm\(section,period/);assert.match(c,/\.collab-org-periods\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);assert.match(c,/\.is-list-collapsed.has-selection \.collab-org-detail-heading\{display:none\}/);assert.match(a,/id="menu-button"[^>]*mobile-floating-menu/);});


test('desktop account controls and active organization occupy the real application header, with responsive reparenting and cleanup',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css'),a=read('src/js/workspace-app.js');assert.match(a,/id="collaboration-header-context"/);assert.match(a,/id="collaboration-header-account"/);assert.match(s,/slot.append\(top\);this\.#desktopTop=top/);assert.match(s,/this\.#el\('strong',this\.#org.name,'collab-header-org-name'\)/);assert.match(s,/d.prepend\(this\.#desktopTop\);this\.#desktopTop=null/);assert.match(s,/this\.#present\(\);if\(!overlay\)\{this\.#syncDesktopHeader\(\)/);assert.match(s,/this\.#desktopTop\?\.querySelectorAll\('button,input,select'\)/);assert.match(s,/this\.#clearDesktopHeader\(\);this\.#pageHost\?/);assert.match(s,/window.matchMedia\('\(min-width: 761px\)'\)/);assert.match(c,/\.collab-header-account \.collab-header-profile\{display:flex/);assert.match(a,/mobile-floating-menu/);});


test('desktop account opens a single dialog and logout keeps a non-shrinking SVG',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),c=fs.readFileSync(path.join(__dirname,'../../src/css/workspace.css'),'utf8');assert.ok(s.includes("accountOpen.setAttribute('aria-haspopup','dialog')"));assert.ok(s.includes("this.#openAccountTab('editProfileName')"));assert.ok(c.includes('.collab-account-open svg{width:17px;height:17px;flex:0 0 17px}'));assert.ok(c.includes('grid-template-columns:repeat(4,minmax(0,1fr))'));assert.ok(c.includes('#collaboration-header-account .collab-account-open{order:1}'));});


test('session preparation is initiated at app boot; account actions retain the underlying page; cached pane navigation does not require a new read',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),a=read('src/js/workspace-app.js'),c=read('src/css/workspace.css');assert.match(a,/this\.ensureCollaborationPanel\(\)\?\.prepare\(this\.prefs\.language\)/);assert.match(s,/if\(this\.#startup\)return this\.#startup/);assert.match(s,/const startup=this\.prepare\(lang\);this\.#syncPageEntry\(\);this\.#paintRestoringLanding\(\);\s*await startup/);assert.match(s,/this\.#actionDialog\.id='collaboration-action-dialog'/);assert.match(s,/\['password','emailChange','mfaSetup','joinInvitation','createOrganization','createService','memberEdit','renameOrganization','editServiceMetadata','editProfileName','mfaManage','accountSecurity'\]\.includes\(this\.#view\)/);assert.match(s,/if\(d===this\.#actionDialog\)\{if\(!d\.open\)d\.showModal\(\);return;/);assert.match(s,/this\.#orgPane=key;/);assert.match(s,/if\(this\.#paneReading\|\|this\.#paneLoaded\(key\)\)\{this\.#updateOrgPane\(\);return;/);assert.match(s,/this\.#paneReading=true;this\.#updateOrgPane\(\)/);assert.match(s,/quiet:true,paneOnly:true/);assert.match(s,/this\.#org=org;/);assert.ok(s.includes("if(window.matchMedia('(max-width: 760px)').matches&&this.#pageHost?.isConnected)return this.#mobileOrgListCollapsed"));assert.match(c,/#collaboration-action-dialog\.collab-auth-compact/);});


test('compact organization panel shows membership count and action dialogs omit duplicate account controls',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),v=s.slice(s.indexOf('    #spaces(body){'),s.indexOf('    async #loadAccounts'));assert.match(v,/orgsAndInvitations/);assert.match(v,/this\.#orgs.length.toLocaleString/);assert.match(v,/if\(collapsed\)left.append\(listToolbar\);else listHead.append\(listToolbar\)/);assert.doesNotMatch(v,/dashboardNoOrg|dashboardOrgHelp|dashboardCheckInvite|dashboardSelectedOrg|collab-dashboard-note/);assert.match(s,/!this\.#enrollment&&!\['mfaSetup','password','emailChange','joinInvitation','createOrganization','createService','memberEdit','renameOrganization','editServiceMetadata','editProfileName','mfaManage','accountSecurity'\].includes\(this\.#view\)/);assert.match(s,/this\.#view='mfaSetup';this\.#render\(\);/);assert.match(s,/this\.#actionDialog.close\(\);this\.#actionDialog.replaceChildren\(\);this\.#view='spaces'/);});


test('organization list can collapse without a selection; creation and invitation use guarded dialogs; voluntary signout confirms first',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 const spaces=s.slice(s.indexOf('    #spaces(body){'),s.indexOf('    async #loadAccounts'));
 assert.ok(spaces.includes('const collapsed=this.#listCollapsed();'));
 assert.ok(spaces.includes("this.#switch('createOrganization')"));
 assert.ok(!spaces.includes("this.#form(organizations,'createOrg'"));
 const create=s.slice(s.indexOf('    #createOrganization(body){'),s.indexOf('    #joinInvitation(body){'));
 assert.ok(create.includes("this.#form(body,'createOrg'"));
 assert.ok(create.includes("['name','text','',true,150],['profile','text','',true,100]"));
 assert.ok(create.includes("this.#button(actions,'cancelAction',()=>this.#switch('spaces'))"));
 assert.ok(create.includes("this.#mutate('collab_create_organization'"));
 const logout=s.slice(s.indexOf('    async #signOutLocal(){'),s.indexOf('    #heading(body,title,intro)'));
 assert.ok(logout.includes("if(this.#busy||!await this.#confirm('logoutLocalConfirm')||!await this.#mayLeaveClinical())return;"));
 assert.ok(logout.indexOf('await this.#confirm')<logout.indexOf('this.#sessionRecovery.clear()'));
 assert.ok(s.includes("!['mfaSetup','password','emailChange','joinInvitation','createOrganization','createService','memberEdit','renameOrganization','editServiceMetadata','editProfileName','mfaManage','accountSecurity'].includes(this.#view)"));
 assert.ok(s.includes("!await this.#confirm('logoutConfirm')||!await this.#mayLeaveClinical()"));assert.ok(s.includes("this.#client.signOut({allDevices:true})"));
});


test('mobile collaboration uses a compact email menu and independent organization disclosure without hiding desktop controls',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');
 assert.ok(s.includes('#mobileOrgListCollapsed=false'));
 assert.ok(s.includes("if(window.matchMedia('(max-width: 760px)').matches&&this.#pageHost?.isConnected)return this.#mobileOrgListCollapsed"));
 assert.ok(s.includes('this.#mobileOrgListCollapsed=!this.#mobileOrgListCollapsed'));
 assert.ok(s.includes("listMenu.setAttribute('aria-controls','collab-organization-list')"));
 assert.ok(s.includes("listMenu.setAttribute('aria-expanded',String(listOpen))"));
 assert.ok(s.includes("this.#button(security,'activateMfa'"));
 assert.ok(s.includes("this.#t('mfaActiveMenu')"));
 assert.ok(s.indexOf("this.#button(security,'activateMfa'")<s.indexOf("this.#button(sessions,'logoutAll'"));assert.ok(c.includes('.collab-top>.collab-account-open{grid-area:1/1'));assert.ok(c.includes('.collab-account-tabs>.btn{flex-direction:column'));
 const mobile=c.slice(c.indexOf('/* Mobile collaboration: one compact account row'));
 assert.ok(mobile.includes('grid-template-columns:minmax(0,1fr) 40px auto'));
 assert.ok(mobile.includes('.collab-header-profile{display:flex'));
 assert.ok(mobile.includes('.collab-security-label{display:none}'));
 assert.ok(mobile.includes('grid-template-columns:minmax(0,1fr);justify-items:stretch'));
 assert.ok(mobile.includes('width:100%;min-width:0;max-width:none;height:auto;min-height:42px'));
 assert.ok(mobile.includes('overflow-wrap:normal;word-break:normal'));
 assert.ok(mobile.includes('.is-list-collapsed>.collab-list-panel{display:none}'));
 assert.ok(mobile.includes('.is-list-collapsed.has-selection .collab-org-detail-heading{display:flex}'));
});


test('compact organization details switch between invitations and members; service creation is modal and footer stays at bottom',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');
 const v=s.slice(s.indexOf('    #spaces(body){'),s.indexOf('    async #loadAccounts'));
 assert.ok(s.includes("['members','membersInvitations','people']"));assert.ok(v.includes('this.#organizationTree(orgList,this.#org,serviceMode)'));assert.ok(!v.includes("['invites','tabInvites'"));
 assert.ok(v.includes("if(this.#directoryKind==='invitations')this.#invitationSection(pane,o);else this.#memberSection(pane,o)"));
 assert.ok(v.includes("this.#switch('createService')"));assert.ok(!v.includes("'firstService'"));assert.ok(!v.includes('this.#quotaLine(serviceTitle'));
 assert.ok(v.includes('q.services_created.toLocaleString'));assert.ok(v.includes('q.services_limit.toLocaleString'));
 const create=s.slice(s.indexOf('    #createService(body){'),s.indexOf('    #createOrganization(body){'));
 assert.ok(create.includes("this.#mutate('collab_create_service_described'"));assert.ok(create.includes("this.#button(actions,'cancelAction'"));assert.ok(create.includes("['owner','admin'].includes"));
 assert.ok(s.includes("this.#button(headActions,'inviteCollaborator'"));assert.ok(s.includes("this.#inviteAttempt.create("));
 assert.ok(s.includes("if(!this.#inviteOpen)await this.#loadInvitations(org,null)"));assert.ok(c.includes('main:has(#collaboration-page)>.compact-footer'));
});


test('organization member table and compact invitation form retain scoped actions and avoid exposing other accounts email',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');
 const m=s.slice(s.indexOf('    #memberSection(section,org){'),s.indexOf('    async #loadInvitations'));
 assert.ok(m.includes("['memberIdentityColumn','memberRoleColumn','memberDestination','memberActionsColumn']"));assert.ok(m.includes("th.scope='col'"));assert.ok(m.includes("email=m.email||(own?this.#client.accountEmail:null)"));assert.ok(!m.includes("collab-member-filter"));assert.ok(m.includes("if(canEdit||canAssign)"));assert.ok(m.includes("this.#iconButton(actions,'manageMember','ellipsis'"));assert.ok(m.includes("canManageServiceAssignments(org.role,this.#client.state.accountId,m"));
 const invite=s.slice(s.indexOf('    #invitationSection(section,org){'),s.indexOf('    #createService(body){'));
 assert.ok(invite.includes("this.#info('inviteLost')"));assert.ok(!invite.includes("this.#p(area,this.#t('inviteLost')"));assert.ok(invite.includes("this.#inviteAttempt.create("));assert.ok(invite.includes("serviceSelect.disabled=select.value==='orgOnly'"));
 assert.ok(c.includes('grid-template-columns:minmax(0,2.1fr) minmax(0,.8fr) minmax(0,1fr) minmax(0,1fr) auto auto'));assert.ok(c.includes('@container collab-invite (min-width:800px)'));assert.ok(c.includes('.collab-invite-form>.collab-field[hidden]{display:none!important}'));
});


test('invitation actions share the header and responsive form row; mobile member text remains unbroken',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');
 const v=s.slice(s.indexOf('    #invitationSection(section,org){'),s.indexOf('    #createService(body){'));
 assert.ok(v.indexOf("this.#button(headActions,'inviteCollaborator'")<v.indexOf("this.#iconButton(headActions,'refresh'"));
 assert.ok(v.includes("!this.#inviteDelivery&&!this.#inviteAttempt.organization"));
 assert.ok(v.includes("this.#form(area,'inviteShort'"));
 assert.ok(v.includes("form.classList.toggle('has-service-role',!serviceSelect.disabled)"));
 assert.ok(v.includes("serviceSelect.parentElement.hidden=serviceSelect.disabled"));
 assert.ok(c.includes('.collab-invite-form>.collab-field{grid-column:1/-1}'));
 assert.ok(c.includes('.collab-invite-form>.collab-submit{grid-column:1}'));
 assert.ok(c.includes('.collab-invite-form>.collab-invite-cancel{grid-column:2}'));
 assert.ok(c.includes('width:max-content;min-width:100%;table-layout:auto'));
 assert.ok(c.includes('white-space:nowrap;overflow-wrap:normal;word-break:normal'));
 assert.ok(s.includes("tableWrap.setAttribute('role','region')"));
});


test('invitation delivery masks temporarily, copies only confirmed codes, reports clipboard failure and shares manual MFA copy row',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');
 const v=s.slice(s.indexOf('    async #copySecretText(value)'),s.indexOf('    #createService(body){'));
 assert.ok(v.includes('await navigator.clipboard.writeText(value);return true;}catch{return false;}'));
 assert.ok(v.indexOf('this.#inviteAttempt.submit(')<v.indexOf('await this.#copySecretText(delivery.code)'));
 assert.ok(v.includes("if(this.#inviteCopyState!=='copied'&&!await this.#confirm"));
 assert.ok(v.includes("code.textContent=hidden?'••••••••••••••••':value"));
 assert.ok(v.includes("if(!this.#inviteDelivery)this.#iconButton(headActions,'refresh'"));
 assert.ok(v.includes('this.#secretCopyRow(area,delivery.code,{delivery})'));
 assert.ok(s.includes('this.#secretCopyRow(manual,this.#enrollment.secret,{iconOnly:unified})'));
 assert.ok(v.includes("this.#notifyInvitation(ok?'secretCopied':'secretCopyFailed',!ok)"));
 assert.ok(v.includes("this.#notify(ok?'secretCopied':'secretCopyFailed',ok?'success':'error')"));
 const b=read('src/js/workspace-bootstrap.js');
 assert.ok(b.includes("message.setAttribute('role',item.kind==='error'?'alert':'status')"));
 assert.ok(b.includes("message.setAttribute('aria-atomic','true')"));
 assert.ok(c.includes('grid-template-columns:minmax(0,1fr) auto auto'));
});


test('received invitation and member directory responses are bounded and contain only admissible metadata',()=>{
 const {safeMemberDirectory:D,safeInboxRows:I}=require('../../src/js/components/collaboration-account.js');
 const org='81000000-0000-4000-8000-000000000001',svc='81000000-0000-4000-8000-000000000002',person='81000000-0000-4000-8000-000000000003',inv='81000000-0000-4000-8000-000000000004';
 const member={user_id:person,display_name:'Synthetic',role:'member',status:'active',revision:1,email:'person@example.invalid',services:[{id:svc,name:'Synthetic service',role:'reader'}]};
 assert.equal(D([member])[0].services[0].name,'Synthetic service');
 assert.equal(D([{...member,status:'revoked',services:[]}])[0].email,member.email);
 for(const v of [{...member,email:'invalid'},{...member,services:[...member.services,...member.services]},{...member,status:'revoked'},{...member,services:[{...member.services[0],role:'owner'}]}])assert.throws(()=>D([v]),{code:'invalid_response'});
 const item={id:inv,organization_id:org,organization_name:'Synthetic org',service_id:svc,service_name:'Synthetic service',inviter_name:'Synthetic inviter',org_role:'member',service_role:'reader',expires_at:'2027-01-01T00:00:00Z'};
 assert.equal(I([item])[0].orgName,'Synthetic org');assert.throws(()=>I([item],inv),{code:'invalid_response'});
 for(const v of [{...item,token_hash:'secret'},{...item,service_name:null},{...item,org_role:'owner'}])assert.throws(()=>I([v]),{code:'invalid_response'});
});


test('per-member editor is scoped to revision-checked assignment pages and integrates clinical controls into the common modal',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');const m=s.slice(s.indexOf('    #memberSection(section,org){'),s.indexOf('    async #loadInvitations'));assert.ok(!m.includes('collab-member-filter'));assert.ok(m.includes("this.#switch('memberEdit')"));assert.ok(m.includes('collab_member_edit_assignment_page_v2'));assert.ok(m.includes('safeIntegratedAssignmentRows(rows,target.member.revision)'));assert.ok(m.includes('expected_org_revision:m.revision'));assert.ok(m.includes("collab_apply_member_edit"));assert.ok(m.includes('this.#inlineClinical(row,target,r)'));assert.ok(m.includes('clinical_changes'));assert.ok(m.includes("this.#button(actions,'cancel',()=>{if(!this.#busy&&this.#memberEditorCurrent(target))this.#switch('spaces');})"));assert.ok(s.includes("else if(this.#view==='memberEdit')this.#memberEditor(body)"));});
test('invitation history partitions terminal or locally expired invitations without mutating source',()=>{const {partitionInvitations:p}=require('../../src/js/components/collaboration-account.js');const now=Date.parse('2026-12-08T00:00:00Z'),future='2026-12-09T00:00:00Z',past='2026-12-07T00:00:00Z';const rows=[{id:1,status:'pending',expiresAt:future},{id:2,status:'pending',expiresAt:past},{id:3,status:'accepted',expiresAt:future},{id:4,status:'revoked',expiresAt:future}];const g=p(rows,now);assert.deepEqual(g.pending.map(x=>x.id),[1]);assert.deepEqual(g.history.map(x=>x.status),['expired','accepted','revoked']);assert.equal(rows[1].status,'pending');});


test('one member action opens administrative and multiple assignment forms without individual assignment editor',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');const m=s.slice(s.indexOf('    #memberSection(section,org){'),s.indexOf('    async #loadInvitations'));assert.ok(m.includes("this.#iconButton(actions,'manageMember','ellipsis'"));assert.ok(m.includes("tab('memberModification','admin'"));assert.ok(m.includes("tab('memberAssignments','services'"));assert.ok(!m.includes("'batchBack'"));assert.ok(!m.includes("'batchDetail'"));assert.ok(m.includes("collab_apply_member_edit"));assert.ok(s.includes("identity.append(memberName,email,organization);top.append(summary,identity)"));assert.ok(m.includes("this.#info(m.role==='owner'?'assignmentOwnerInfo':'assignmentInfo')"));assert.ok(m.includes('this.#inlineClinical(row,target,r)'));assert.ok(m.includes("expected_org_revision:m.revision"));assert.ok(!m.includes("this.#button(body,'offerOwner'"));});


test('numbered admin pages validate exact size, last page and empty results',()=>{const {safeNumberedPage:P,numberedPageLinks:L}=require('../../src/js/components/collaboration-account.js'),parse=x=>x;assert.deepEqual(P({page:4,total:17,rows:[1,2]},99,parse),{page:4,total:17,rows:[1,2]});assert.deepEqual(P({page:1,total:0,rows:[]},5,parse).rows,[]);assert.throws(()=>P({page:2,total:6,rows:[1,2]},2,parse),{code:'invalid_response'});assert.throws(()=>P({page:1,total:6,rows:[1]},2,parse),{code:'invalid_response'});assert.deepEqual(L(1,20),[1,2,3,4]);assert.deepEqual(L(5,50),[1,null,4,5,6,null,10]);});


test('metadata actions and scoped member filtering keep separate guarded dialogs and server paging',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes("this.#client.rpc('collab_rename_organization'"));assert.ok(s.includes("expected_name:org.name"));assert.ok(s.includes("this.#client.rpc('collab_edit_service_metadata'"));assert.ok(s.includes("this.#mutate('collab_create_service_described'"));assert.ok(s.includes("this.#client.rpc('collab_update_my_display_name'"));assert.ok(s.includes("this.#adminRequest(org,'collab_member_management_page'"));assert.ok(s.includes("search_text:f?.search??''"));assert.ok(s.includes("filter_role:f?.role??null"));assert.ok(s.includes("filter_status:f?.status??null"));assert.ok(s.includes("filter_service:f?.service??null"));assert.ok(s.includes("this.#client.rpc('collab_decline_invitation'"));assert.ok(s.includes("await this.#confirm('declineConfirm')"));});


test('service catalog and assignment matrix preserve bounded page and revision semantics',()=>{const {safeServiceCatalogPageRows:S,safeAssignmentMatrixRows:A}=require('../../src/js/components/collaboration-account.js'),id='81000000-0000-4000-8000-000000000001';assert.equal(S([{id,name:'Example',description:'',role:null,member_count:2}])[0].memberCount,2);assert.throws(()=>S([{id,name:'Example',description:'',role:null,member_count:-1}]),{code:'invalid_response'});assert.equal(A([{id,name:'Example',role:null,status:null,revision:0}])[0].revision,0);assert.throws(()=>A([{id,name:'Example',role:'reader',status:'active',revision:0}]),{code:'invalid_response'});});


test('archived services cannot open workspaces or enter a batch and retain explicit reactivation',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes("check.disabled=this.#busy||r.archived"));assert.ok(s.includes("if(s.role&&!s.archived){const open=this.#el('button',s.name,'collab-service-open collab-service-name-link'"));assert.ok(s.includes("this.#client.rpc('collab_set_service_archive'"));assert.ok(s.includes("service.archived?'reactivateServiceConfirm':'archiveServiceConfirm'"));});


test('service picker pages preserve a selected service without retaining an unbounded catalogue',()=>{
 const {servicePickerOptions:pick}=require('../../src/js/components/collaboration-account.js');
 const rows=Array.from({length:5},(_,i)=>({id:String(26+i),name:'Service '+(26+i),archived:i===2})),selected={id:'1',name:'First',archived:false};
 assert.deepEqual(pick(rows,selected,true).map(x=>x.id),['1','26','27','29','30']);
 assert.deepEqual(pick(rows,selected,false).map(x=>x.id),['1','26','27','28','29','30']);
 assert.equal(pick(rows,rows[0],true).length,4);
 assert.equal(pick(rows,{id:'28',archived:false},true).some(x=>x.id==='28'),false);
 assert.equal(pick(rows,{id:'2',archived:true},true).some(x=>x.id==='2'),false);
});


test('archived invitation destination requires explicit reselection rather than organization fallback',()=>{
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 assert.ok(source.includes('select.required=activeOnly'));
 assert.ok(source.includes("invalid.value='';invalid.disabled=true;select.append(invalid);select.value=''"));
 assert.ok(source.includes("d.inviteScope==='orgOnly'?null:picker.getSelected()"));
});


test('invitation results are transient and service ellipsis opens the metadata editor directly',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes("delivery.emailStatus=status;this.#notifyInvitation(mailKeys[status]"));assert.ok(!s.includes("if(mailStatus)this.#p"));assert.ok(s.includes("globalThis.ZScoreNotices?.push(this.#t(key)"));assert.ok(s.includes("this.#iconButton(actions,'editServiceMetadata','ellipsis'"));assert.ok(!s.includes("this.#el('details','','collab-service-menu')"));const editor=s.slice(s.indexOf('    #metadataEditor(body){'),s.indexOf('    #createService(body){'));assert.ok(editor.includes("collab_set_service_archive"));assert.ok(editor.includes("expected_archived:!!service.archived"));assert.ok(!editor.includes("'serviceMembers'"));});


test('recent invitation history validates chronology across pages and rejects duplicates or pending rows',()=>{const {safeRecentInvitationHistory:read}=require('../../src/js/components/collaboration-account.js');const a={id:'81000000-0000-4000-8000-000000000001',recipient:'a@example.invalid',service_id:null,org_role:'member',service_role:null,status:'revoked',created_at:'2026-12-09T18:00:00Z',expires_at:'2026-12-11T18:00:00Z'},b={...a,id:'81000000-0000-4000-8000-000000000002',created_at:'2026-12-09T17:00:00Z'};assert.deepEqual(read([a,b],'owner').map(x=>x.id),[a.id,b.id]);assert.throws(()=>read([b,a],'owner'),{code:'invalid_response'});assert.throws(()=>read([a,a],'owner'),{code:'invalid_response'});assert.throws(()=>read([{...a,status:'pending'}],'owner'),{code:'invalid_response'});assert.deepEqual(read([{...b,created_at:a.created_at},a],'owner').map(x=>x.id),[b.id,a.id]);});
test('invitation creation and copy display stacked transient notices without occupying row space',()=>{const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes("this.#notifyInvitation('inviteEmailShare',false,18000)"));assert.ok(s.includes("this.#notifyInvitation(ok?'secretCopied':'secretCopyFailed',!ok)"));assert.ok(!s.includes('collab-secret-copy-status'));assert.ok(s.includes("this.#button(deliveryHead,'inviteEmailSend'"));assert.ok(!s.includes("this.#p(area,this.#t('inviteEmailShare')"));const {NoticeQueue}=require('../../src/js/workspace-bootstrap.js');const q=new NoticeQueue();for(let i=0;i<5;i++)q.push('notice '+i);assert.equal(q.live().length,3);});


test('active authenticator management only exposes verified removal and cancel, with optional enrollment kept in the account menu',()=>{const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');const manage=s.slice(s.indexOf('    #manageMfa(body){'),s.indexOf('    #mfa(body,state){'));assert.ok(manage.includes("this.#heading(body,'manageMfa');"));assert.ok(!manage.includes('mfaManageHelp'));assert.ok(!manage.includes('mfaAddFactor'));assert.ok(!manage.includes('enrollTotp'));assert.ok(manage.includes("this.#button(row,'mfaRemoveFactor'"));assert.ok(manage.includes('this.#client.removeVerifiedTotp(target,d.mfaProofFactor,d.totp)'));assert.ok(manage.includes("await this.#confirm('mfaRemoveConfirm')"));assert.ok(manage.includes("this.#button(body,'cancel'"));assert.ok(s.includes("else this.#button(security,'activateMfa'"));assert.ok(s.includes("this.#run(()=>this.#startOptionalMfa()"));});

test('shared notice queue deduplicates, bounds, expires and clears scopes without persistence',()=>{
 const {NoticeQueue}=require('../../src/js/workspace-bootstrap.js');let now=1000;const q=new NoticeQueue(()=>now);
 const a=q.push('Copied',{kind:'success',scope:'invitation'});const b=q.push('Copied',{kind:'success',scope:'invitation'});
 assert.notEqual(a,b);assert.equal(q.live().length,1);
 q.push('Warning',{kind:'warning',scope:'invitation',duration:18000});const c=q.push('Saved',{scope:'app'});q.push('Failure',{kind:'error',scope:'collaboration'});
 assert.equal(q.live().length,3);assert.ok(!q.live().some(n=>n.id===b));q.dismiss(c);assert.equal(q.live().length,2);
 now+=10000;assert.deepEqual(q.live().map(n=>n.message),['Warning']);q.clear('invitation');assert.deepEqual(q.live(),[]);
});
test('service cards omit missing service role but keep authorization checks and actual descriptions',()=>{const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes("identity.append(name);if(s.description){const desc=this.#el('span',s.description"));assert.ok(s.includes("if(s.role)meta.append(this.#el('span',this.#t(s.role)"));assert.ok(s.includes("if(s.role&&!s.archived){const open=this.#el('button',s.name,'collab-service-open collab-service-name-link'"));});
test('workspace and collaboration share notices without removing durable clinical recovery warnings',()=>{const fs=require('node:fs'),p=require('node:path'),read=x=>fs.readFileSync(p.join(__dirname,'../../'+x),'utf8'),w=read('src/js/workspace-app.js'),c=read('src/js/components/collaboration-account.js');assert.ok(c.includes("globalThis.ZScoreNotices?.push"));assert.ok(c.includes("this.#p(body,this.#t('writeUnknown'),'notice')"));assert.ok(c.includes("this.#p(body,this.#t('transferUnknown'),'notice')"));assert.ok(w.includes('formError(prefix,error)'));const {WorkspaceApp}=require('../../src/js/workspace-app.js');
    const saved=globalThis.ZScoreNotices,doc=globalThis.document,events=[];
    try{
        globalThis.ZScoreNotices={push:(message,options)=>events.push({message,...options})};
        globalThis.document={getElementById:()=>null};
        const app=Object.create(WorkspaceApp.prototype);
        app.t=key=>key==='fentonWeightInvalid'?'Poids invalide':key;
        app.formError('single',new Error('fentonWeightInvalid: private detail'));
        assert.deepEqual(events,[{message:'Poids invalide',kind:'error',scope:'validation-single'}]);
    }finally{
        if(saved===undefined)delete globalThis.ZScoreNotices;else globalThis.ZScoreNotices=saved;
        if(doc===undefined)delete globalThis.document;else globalThis.document=doc;
    }
    assert.ok(w.includes('updateSaveStatus()'));});


test('organization settings keep refresh in the heading and move explanations into existing accessible information controls',()=>{const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');const v=s.slice(s.indexOf("else if(canManage&&this.#orgPane==='ownership')"),s.indexOf("else if(canManage&&this.#orgPane==='ownership')")+1200);assert.ok(v.includes("this.#iconButton(head,'refresh','refresh'"));assert.ok(v.includes("identity.append(this.#info('verificationNotAvailable'))"));assert.ok(!v.includes("this.#p(info,this.#t('verificationNotAvailable')"));const transfer=s.slice(s.indexOf('    #ownershipSection(section,org){'),s.indexOf('    async #openWorkspace'));assert.ok(transfer.includes("this.#info('ownerOfferHelp')"));assert.ok(!transfer.includes("this.#p(area,this.#t('ownerOfferHelp')"));assert.ok(transfer.indexOf('row.append(actions)')<transfer.indexOf("this.#p(row,this.#t('ownerFrom')"));assert.ok(transfer.indexOf("this.#p(row,this.#t('expires')")<transfer.indexOf("this.#p(row,this.#t('ownerWait')"));assert.ok(transfer.includes("this.#button(actions,'ownerCancel'"));assert.ok(transfer.includes("actor===offer.to&&org.role==='admin'"));assert.ok(transfer.includes("collab_resolve_ownership"));});


test('service workspace removes redundant headings but preserves role and clinical gate',()=>{const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),v=s.slice(s.indexOf('    #workspaceView(body,nav){'),s.indexOf('    #params(){'));assert.ok(v.includes("this.#info('workspaceSafetyInfo')"));assert.ok(!v.includes("this.#heading(body,'workspace','workspaceConnected')"));assert.ok(v.includes('else if(!canReadLots(ctx))'));assert.ok(v.includes('if(ctx.permissions.contribute)'));assert.ok(s.includes("dashboard=current.phase==='ready'&&(this.#view==='spaces'||serviceWorkspace)"));assert.ok(s.includes("this.#button(advanced,service.archived?'reactivateService':'archiveService'"));assert.ok(s.includes("expected_archived:!!service.archived"));});


test('owner can manage own active service assignments without changing protected organization ownership',()=>{const {canManageServiceAssignments:can}=require('../../src/js/components/collaboration-account.js');const owner={id,role:'owner',status:'active'},other={id:'81000000-0000-4000-8000-000000000099',role:'member',status:'active'};assert.equal(memberEditOptions('owner',id,owner),null);assert.equal(can('owner',id,owner,true),true);assert.equal(can('owner',id,owner,false),false);assert.equal(can('owner',id,{...owner,status:'suspended'},true),false);assert.equal(can('admin',other.id,owner,true),false);assert.equal(can('admin',id,other,true),true);assert.equal(can('admin',id,{...other,id},true),false);assert.equal(can('member',id,other,true),false);assert.ok(serviceEditOptions('owner',id,{id,orgRole:'owner',orgStatus:'active',serviceRole:null,serviceStatus:null,revision:0}));});
test('membership status styling and archived assignments keep actionable controls and explanations',()=>{const fs=require('node:fs'),p=require('node:path'),read=x=>fs.readFileSync(p.join(__dirname,'../../'+x),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');assert.ok(s.includes('row.dataset.status=m.status'));assert.ok(s.includes("r.dataset.status=s.archived?'archived':'active'"));assert.ok(s.includes("check.disabled=this.#busy||r.archived"));assert.ok(s.includes("this.#t('assignmentPageBlocked')"));assert.ok(s.includes("assignmentOwnerInfo"));assert.ok(c.includes('.collab-member-table-row[data-status=suspended]>td'));assert.ok(c.includes('.collab-member-table-row[data-status=revoked]>td'));assert.ok(c.includes('.collab-service-card[data-status=archived]'));assert.ok(c.includes('.collab-service-archive-action.is-reactivate{background:var(--accent)'));assert.ok(s.includes('await this.#refreshAssignmentServices(org);await this.#loadMembers(org,cursor)'));const member=s.slice(s.indexOf('    #memberSection(section,org){'),s.indexOf('    async #loadInvitations'));assert.ok(!member.includes('offerOwner'));assert.ok(s.slice(s.indexOf('    #ownershipSection(section,org){')).includes('collab_find_ownership_candidate'));});


test('revoked membership retains verified email and explicit restore keeps the previous organizational role',()=>{const {safeMemberDirectory:D}=require('../../src/js/components/collaboration-account.js'),other='81000000-0000-4000-8000-000000000099';for(const status of ['suspended','revoked'])assert.equal(D([{user_id:other,display_name:'Synthetic',role:'member',status,revision:2,email:'person@example.invalid',services:[]}])[0].email,'person@example.invalid');assert.deepEqual(memberEditOptions('owner',id,{id:other,role:'member',status:'revoked'}),{roles:['member'],statuses:['active','suspended','revoked']});assert.equal(memberEditOptions('admin',id,{id:other,role:'admin',status:'revoked'}),null);});


test('member draft counts organization and service changes together without counting reasons',()=>{const {memberDraftCount:C}=require('../../src/js/components/collaboration-account.js');const d={member:{role:'member',status:'revoked'},draftRole:'member',draftStatus:'revoked',changes:new Map()};assert.equal(C(d),0);d.draftStatus='active';d.changes.set('service',{});assert.equal(C(d),2);d.draftStatus='revoked';assert.equal(C(d),1);});
test('history is separate and pending invitations hide zero pagination',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes("['history','tabHistory','history']"));assert.ok(s.includes('if(this.#inviteTotal)this.#numberedPage'));assert.ok(s.includes("target.batchPages.get(page)??"));assert.ok(s.includes("collab_apply_member_edit"));assert.ok(s.includes("memberDraftCount(target)"));});


test('collaboration warms only bounded administrative reads and does not clear member drafts on tab changes',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes('if(this.#warmFlight)await this.#warmFlight;if(this.#aheadFlight)await this.#aheadFlight;}finally{releaseGrace();}this.#perf('));assert.ok(s.includes("this.#warmSteps.add(step='directory')"));assert.ok(s.includes("this.#warmSteps.add(step='history')"));assert.ok(s.includes('this.#client.state.accountId===account'));assert.ok(s.includes("target.mode=mode;target.service=null"));assert.ok(!s.includes("target.changes.clear();target.mode=mode"));assert.ok(s.includes('this.#client.emailContextSnapshot'));const read=s.slice(s.indexOf('    async #loadInvitations('),s.indexOf('    async #copySecretText'));assert.ok(!read.includes('collab_invitation_recent_history_page'));});


test('integrated clinical permissions use projected ceilings and never silently restore stale grants',()=>{const {memberClinicalProjection:P,memberClinicalDraftValid:V,memberDraftCount:C,safeIntegratedAssignmentRows:R,memberClinicalEntries:E}=require('../../src/js/components/collaboration-account.js');const id='81000000-0000-4000-8000-000000000001',none={read_own:false,read_all:false,contribute:false,review:false,export:false,restore:false},raw={id,name:'Synthetic',role:'manager',status:'active',revision:2,archived:false,clinical_org_revision:1,clinical_revision:4,clinical_permissions:{...none,read_all:true,review:true},clinical_stale:false};const [row]=R([raw],1);const d={member:{role:'member',status:'active'},draftRole:'member',draftStatus:'active',changes:new Map(),clinicalRows:new Map([[id,row]]),clinicalChanges:new Map()};assert.equal(P(d,row).baseline.review,true);assert.equal(P(d,row).baseline.read_own,true);d.clinicalChanges.set(id,{read_own:true});assert.equal(E(d).length,0);d.changes.set(id,{service_id:id,role:'reader',status:'active',expected_revision:2});assert.deepEqual(P(d,row).baseline,none);assert.equal(P(d,row).ceilings.review,false);assert.equal(E(d)[0].permissions.review,false);assert.equal(E(d)[0].permissions.read_own,true);assert.equal(V(d),true);assert.equal(C(d),2);d.clinicalChanges.set(id,{read_all:true,review:true});assert.equal(V(d),false);d.clinicalChanges.set(id,{read_own:true});assert.equal(V(d),true);d.draftStatus='suspended';assert.equal(V(d),false);assert.throws(()=>R([raw],2),{code:'revision_conflict'});assert.throws(()=>R([{...raw,clinical_stale:true}],1),{code:'invalid_response'});});
test('compact inline permission disclosure and resizable reasons are scoped to member editor',()=>{const fs=require('node:fs'),p=require('node:path'),read=x=>fs.readFileSync(p.join(__dirname,'../../'+x),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');assert.ok(s.includes("this.#el('div','','collab-inline-clinical')"));assert.ok(s.includes("summary.setAttribute('aria-expanded',String(open))"));assert.ok(s.includes('clinicalExpanded:new Set()'));assert.ok(s.includes('clinicalChanges:new Map()'));assert.ok(s.includes("this.#el('textarea','','collab-member-reason')"));assert.ok(s.includes("this.#mutate('collab_apply_member_edit_v2'"));assert.ok(c.includes('.collab-clinical-check>input[type=checkbox]{appearance:auto;width:18px;height:18px'));assert.ok(c.includes('resize:vertical'));assert.ok(c.includes('.collab-member-wide'));});


test('return from workspace and confirmed membership mutations rewarm invalidated administrative snapshots without fetching unchanged histories',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes("this.#dialog.querySelector('.collab-heading')?.focus({preventScroll:true});this.#scheduleWarm()"));assert.ok(s.includes("this.#historyPages.clear();this.#warmSteps.delete('history')"));assert.ok(s.includes("this.#orgActivity=null;this.#warmSteps.delete('activity')"));assert.ok(s.includes("['invitations','members','assignments'].filter(k=>!this.#historyPages.has(k))"));assert.ok(s.includes("this.#historyPages.delete('invitations');this.#warmSteps.delete('history')"));});


test('transport explicitly permits both integrated member v2 RPCs but no arbitrary numbered endpoints',async()=>{
    const origin='https://gvzblriartwetmjbrmid.supabase.co',calls=[];
    const send=boundedFetch(async(url,init)=>{calls.push(url);assert.equal(init.credentials,'omit');return 'ok';});
    for(const name of ['collab_member_edit_assignment_page_v2','collab_apply_member_edit_v2'])assert.equal(await send(origin+'/rest/v1/rpc/'+name,{method:'POST'}),'ok');
    for(const name of ['collab_apply_member_edit_v3','unlisted_v2','collab_apply_member_edit_v2/extra'])await assert.rejects(send(origin+'/rest/v1/rpc/'+name),{code:'forbidden_endpoint'});
    assert.equal(calls.length,2);
});


test('member editor uses scoped compact bilingual-direction layout, unique per-service info and reset actions outside disclosure',()=>{const fs=require('node:fs'),p=require('node:path'),read=x=>fs.readFileSync(p.join(__dirname,'../../'+x),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css'),i=s.slice(s.indexOf('    #inlineClinical('),s.indexOf('    #batchAssignments('));assert.ok(i.includes("this.#info('clinicalEditorInfo','info',r.id)"));assert.ok(i.includes('content.append(actions);details.append(content);section.append(details)'));assert.ok(i.includes("this.#button(actions,'clinicalDraftReset'"));assert.ok(i.includes('collab-clinical-footer-actions'));assert.ok(!i.includes("this.#t('clinicalClosed')"));assert.ok(i.includes("input.setAttribute('aria-label',this.#t(key))"));assert.ok(s.includes("target.draftStatus,'memberStatusLabel'"));assert.ok(s.includes("this.#t('assignmentStatusLabel'),'collab-batch-field'"));assert.ok(c.includes('width:min(1080px,calc(100% - 24px))'));assert.ok(c.includes('minmax(0,1fr) minmax(180px,26%)'));assert.ok(c.includes('flex-wrap:wrap;gap:0 12px'));assert.ok(c.includes('min-height:30px;gap:4px'));});

test('organization role navigation, independent account quota and shared date formats',()=>{const {organizationPanes:p,accountCanCreateOrganization:c,collaborationDateFormat:f,collaborationDateDisplay:d,collaborationDateParse:v}=require('../../src/js/components/collaboration-account.js');assert.deepEqual(p('member'),['services','activity']);assert.deepEqual(p('manager'),[]);for(const r of ['owner','admin'])assert.deepEqual(p(r),['services','activity','members','ownership','history']);assert.equal(c({organizations_limit:2,organizations_created:1},'member'),false);assert.equal(c({organizations_limit:2,organizations_created:1},'admin'),true);assert.equal(c({organizations_limit:1,organizations_created:1},null),false);assert.equal(f('fr','auto'),'dmy');assert.equal(f('ar','mdy'),'mdy');assert.equal(d('2026-12-10','dmy'),'10/12/2026');assert.equal(v('10/12/2026','dmy'),'2026-12-10');assert.equal(v('12/10/2026','mdy'),'2026-12-10');assert.equal(v('١٠/١٢/٢٠٢٦','dmy'),'2026-12-10');assert.throws(()=>v('31/02/2026','dmy'));});
test('professional panels compact filters, scoped member reads and normal page flow',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),c=fs.readFileSync(p.join(__dirname,'../../src/css/workspace.css'),'utf8');const v=s.slice(s.indexOf('    async #loadMemberActivity('),s.indexOf('    #organizationActivityRequest('));assert.ok(v.includes("ctx.orgRole!=='member'"));assert.ok(v.includes("ctx.serviceRole==='manager'"));assert.ok(v.includes("'collab_service_activity'"));assert.ok(!v.includes('collab_organization_management_overview'));assert.ok(s.includes("!organizationPanes(org.role).includes(key)"));assert.ok(s.includes("collab-service-tabs"));assert.ok(s.includes("collab-service-activity-filter-fields"));assert.ok(s.includes("localStorage.getItem('zscore-ui-v2')"));assert.ok(c.includes('collab-dashboard.collab-professional[open]{height:auto'));});


test('workspace keeps receipt identifiers and notification revisions, paginates trends locally and uses a compact lot modal',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes('item.revision.toLocaleString(this.#lang)'));assert.ok(s.includes('row.request_key+\' · \'+row.receipt.backup_id'));assert.ok(s.includes("this.#localActivityTable(details"));assert.ok(s.includes("const size=6;let page=1"));assert.ok(s.includes("this.#el('dialog','','collab-lot-modal')"));assert.ok(s.includes("create.showModal()"));assert.ok(s.includes("this.#button(actions,'cancel',()=>{if(!this.#busy)create.close();})"));});

test('functional role presets remain explicit drafts, respect user overrides and never restore or grant backups automatically',()=>{const {serviceRoleDefaults:D,applyServiceRoleDefaults:A,memberClinicalEntries:E,memberClinicalProjection:P,memberClinicalDraftValid:V}=require('../../src/js/components/collaboration-account.js');const id='81000000-0000-4000-8000-000000000001',none={read_own:false,read_all:false,contribute:false,review:false,export:false,restore:false};assert.deepEqual(D('reader'),{...none,read_own:true,read_all:true});assert.deepEqual(D('contributor'),{...none,read_own:true,contribute:true});assert.deepEqual(D('manager'),{...none,read_own:true,read_all:true,contribute:true,review:true});const r={id,role:null,status:null,revision:0,archived:false,clinicalPermissions:none,clinicalRevision:0,clinicalStale:false};const d={member:{role:'member',status:'active'},draftRole:'member',draftStatus:'active',changes:new Map(),clinicalRows:new Map([[id,r]]),clinicalChanges:new Map()};assert.equal(A(d,r),false);d.changes.set(id,{role:'reader',status:'active'});assert.equal(A(d,r),true);assert.deepEqual(E(d)[0].permissions,D('reader'));d.changes.set(id,{role:'contributor',status:'active'});A(d,r);assert.equal(E(d)[0].permissions.contribute,true);delete d.clinicalChanges.get(id).contribute;assert.equal(E(d)[0].permissions.contribute,false);assert.equal(V(d),true);d.changes.set(id,{role:'manager',status:'active'});A(d,r);assert.equal(E(d)[0].permissions.review,true);assert.equal(E(d)[0].permissions.export,false);d.changes.set(id,{role:'manager',status:'suspended'});assert.equal(A(d,r),false);assert.equal(E(d).length,0);const existing={...r,role:'manager',status:'active',revision:3,clinicalRevision:2,clinicalPermissions:{...none,read_own:true}};d.changes.clear();d.clinicalRows.set(id,existing);assert.equal(P(d,existing).baseline.contribute,false);assert.equal(E(d).length,0);A(d,existing,true);assert.equal(E(d)[0].permissions.contribute,true);d.clinicalChanges.clear();assert.equal(E(d).length,0);});
test('organization activity keeps compact aggregate cards and a unified service table with distinct event and workload groups',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),c=fs.readFileSync(p.join(__dirname,'../../src/css/workspace.css'),'utf8'),v=s.slice(s.indexOf('    #organizationActivityView(body,org){'),s.indexOf('    async #checkMyInvitations('));assert.ok(!v.includes('v.eligible_people'));assert.ok(!v.includes('v.zero_people'));assert.ok(v.includes('this.#dataTable(tableHost'));assert.ok(v.includes("const keys=[...activity,...workload]"));assert.ok(v.includes("['activityPeriodTitle',activity.length],['activityCurrent',workload.length]"));assert.ok(!v.includes('collab-org-activity-switch'));assert.ok(!v.includes('collab-list-row'));assert.ok(c.includes('collab-org-activity-dashboard>.collab-metric-grid'));assert.ok(s.includes("this.#info('serviceRoleDefaultsHelp','info',r.id)"));});

test('effective permission dependencies and ceilings prevent contradictory states',()=>{const {serviceRoleDefaults:D,projectedClinicalCeilings:C,editClinicalPermission:E,clinicalDraftAgainstBaseline:B}=require('../../src/js/components/collaboration-account.js');const manager=C('member','manager'),reader=C('member','reader'),contributor=C('member','contributor');assert.equal(reader.contribute,false);assert.equal(contributor.read_all,false);assert.equal(manager.export,false);assert.equal(C('owner','manager').export,true);const m=D('manager'),off=E(m,'read_all',false,manager);assert.equal(off.read_own,true);assert.equal(off.review,false);assert.equal(E(off,'review',true,manager).read_all,true);assert.equal(E(m,'read_own',false,manager).read_all,false);assert.equal(E(D('contributor'),'review',true,contributor).review,false);assert.deepEqual(B(m,m),{});});
test('service workspace uses the organization shell and hides permissions beyond ceilings',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),c=fs.readFileSync(p.join(__dirname,'../../src/css/workspace.css'),'utf8');assert.ok(s.includes("if(serviceMode&&serviceNav)this.#workspaceView(pane,serviceNav);else if(!serviceMode)this.#renderOrgPane"));assert.ok(s.includes("if(!await this.#canSwitchOrganization()||this.#busy||this.#org!==org)return"));assert.ok(s.includes("else if(serviceWorkspace)this.#spaces(body)"));assert.ok(s.includes("label.hidden=!allowed"));assert.ok(s.includes("p.active&&p.ceilings[key]"));assert.ok(c.includes('.collab-clinical-check[hidden]'));});


test('unified account retains the underlying view and keeps independent secured actions',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes('this.#accountReturn=this.#view;'));assert.ok(s.includes('this.#view=target;this.#message=\'\';this.#render()'));assert.ok(s.includes("if(this.#busy||!this.#accountReturn"));assert.ok(s.includes("this.#emailConfirmed.clear();this.#resetPasswordCode()"));assert.ok(s.includes("this.#client.cancelEnrollment();this.#enrollment=null;this.#view='accountSecurity'"));assert.ok(s.includes("button.disabled=this.#busy;"));assert.ok(s.includes("await this.#client.cancelEnrollment();this.#enrollment=null;this.#prepareAccountTab(view)"));assert.ok(s.includes("this.#client.signOut({allDevices:true})"));assert.ok(s.includes("if(!this.#accountReturn)this.#switch('spaces');"));assert.ok(s.includes("this.#client.cancelEmailChange(ctx)"));assert.ok(!s.includes("if(this.#accountReturn)this.#alternate(body,null,'back',()=>this.#openAccountTab('editProfileName'))"));assert.ok(s.includes("this.#confirm('logoutConfirm')"));});


test('account header uses a verified scoped profile or email fallback and MFA keeps two numbered steps with secured actions',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');assert.ok(s.includes("snapshot?.account===this.#client.state.accountId"));assert.ok(s.includes("if(name){const initials="));assert.ok(s.includes("this.#glyph('chevron')"));assert.ok(s.includes("heading(left,1,'accountMfaStep1')"));assert.ok(s.includes("heading(right,2,'accountMfaStep2')"));assert.ok(s.includes("this.#client.verifyTotp(this.#enrollment.id,d.totp)"));assert.ok(s.includes("this.#client.cancelEnrollment()"));assert.ok(c.includes("height:min(580px,calc(100dvh - 24px))"));assert.ok(c.includes("height:min(640px,calc(100dvh - 16px))"));});


test('compact account email and MFA steps preserve submit ownership and real cancellation',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes("rightColumn.append(actions)"));assert.ok(s.includes("submit.setAttribute('form',form.id)"));assert.ok(s.includes("(progressHeader||form).append(resendRow)"));assert.ok(s.includes("this.#iconButton(field,'secretCopy','clipboard'"));assert.ok(!s.includes("this.#p(left,this.#t('accountMfaScan')"));});

test('shared confirmation localized keywords and monotonic countdown never accept early or incorrect input',()=>{
 const {confirmationRequirements:r,confirmationReady:ready}=require('../../src/js/workspace-bootstrap.js');
 for(const [lang,yes,del] of [['fr','OUI','SUPPRIMER'],['en','YES','DELETE'],['ar','نعم','حذف']]){
  assert.equal(r(lang,{keyword:'yes',countdown:3}).word,yes);assert.equal(r(lang,{keyword:'delete',countdown:3}).word,del);
  assert.equal(ready(del,del,2999,3000),false);assert.equal(ready(del,yes,3000,3000),false);assert.equal(ready(del,' '+del+' ',3000,3000),true);
 }
 assert.equal(ready('','',0,0),true);assert.equal(ready('','',NaN,0),false);assert.throws(()=>r('fr',{countdown:-1}));assert.throws(()=>r('fr',{keyword:'arbitrary'}));
});
test('all explicit application confirmations use the shared dialog, and history categories reuse cached server pages',()=>{
 const fs=require('node:fs'),p=require('node:path'),read=x=>fs.readFileSync(p.join(__dirname,'../../'+x),'utf8'),c=read('src/js/components/collaboration-account.js'),a=read('src/js/workspace-app.js');
 assert.doesNotMatch(c,/\bwindow\.confirm\(/);assert.doesNotMatch(a,/\bwindow\.confirm\(/);assert.ok(c.includes("this.#confirm('inviteCreateConfirm'"));assert.ok(c.includes("this.#confirm('inviteJoinConfirm'"));
 assert.ok(c.includes("for(const kind of [this.#historyKind])"));assert.ok(c.includes("option.addEventListener('click',()=>void this.#treeNavigateOrg(key,org,kind))"));assert.ok(c.includes("trigger.setAttribute('aria-controls',menu.id)"));assert.ok(c.includes("option.setAttribute('role','menuitemradio')"));assert.doesNotMatch(c,/collab-history-tabs/);assert.ok(a.includes("keyword:'delete',countdown:3"));
});

test('R0.116 directory overlay and organization deselection preserve role gates and avoid server mutations',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');const close=s.slice(s.indexOf('    #closeOrganization(){'),s.indexOf('    async #canSwitchOrganization(){'));assert.ok(close.includes('this.#org=null'));assert.ok(close.includes('this.#clearWorkspace()'));assert.ok(!close.includes('.rpc('));assert.ok(s.includes('left.hidden=collapsed'));assert.ok(s.includes('collab-header-org-toggle'));assert.ok(s.includes('data-directory-kind'));assert.ok(s.includes('preserveHistory=false'));assert.ok(c.includes('.is-list-collapsed>.collab-list-panel[hidden]{display:none!important}'));assert.ok(c.includes('.collab-directory-filter-popover:popover-open{display:grid}'));});

test('R0.117 directory toolbar uses responsive labels and two filter footer controls',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');assert.ok(s.includes("orgMembersShort:'Membres'"));assert.ok(s.includes("directoryTabShort:'Membres / invitations'"));assert.ok(s.includes("filterTrigger.setAttribute('aria-label',this.#t('memberFilterButton'))"));assert.ok(!s.includes("this.#button(filterActions,'cancelAction'"));assert.ok(s.includes("this.#button(filterHead,'close',()=>this.#closeHistoryMenu(true))"));assert.ok(c.includes('.collab-members-heading .collab-count-pill{flex:none'));assert.ok(c.includes('>.collab-history-chevron{grid-column:2;grid-row:2'));});

test('R0.118 stable member editor, local draft discard and collapsed service advanced actions',()=>{const fs=require('node:fs'),p=require('node:path'),read=x=>fs.readFileSync(p.join(__dirname,'../../'+x),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');const actions=s.slice(s.indexOf('    #memberDraftActions('),s.indexOf('    async #saveMemberDraft('));assert.ok(actions.includes('body.after(actions)'));assert.ok(!actions.includes('memberDraftDiscard'));assert.ok(s.includes("top.append(summary,identity)"));assert.ok(s.includes("this.#el('details','','collab-service-advanced')"));assert.ok(s.includes('advanced.open=!!target.advancedOpen'));assert.ok(s.includes('submit.disabled=this.#busy||!name||!changed'));assert.ok(c.includes('height:min(580px,calc(100dvh - 24px))'));assert.ok(s.includes('this.#pageHost=null;this.#orgListCollapsed=false;this.#mobileOrgListCollapsed=false;'));});

test('R0.119 authenticated dialogs have compact headers, fixed account footer and guarded invitation actions',()=>{const fs=require('node:fs'),p=require('node:path'),read=x=>fs.readFileSync(p.join(__dirname,'../../'+x),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');assert.ok(s.includes("key==='inviteCode'?'inviteCodeHint':'passwordHint'"));assert.ok(s.includes("top.append(h,identity)"));assert.ok(s.includes("this.#button(footer,'close',()=>this.#closeAccount())"));assert.ok(s.includes("this.#button(rowActions,'inviteAcceptShort'"));assert.ok(s.includes("this.#button(rowActions,'declineInvitation'"));assert.ok(s.includes("parseInvitationCode(d.inviteCode)"));assert.ok(c.includes('height:min(560px,calc(100dvh - 24px))'));});

test('R0.121 compact organization creation and service context at inline end',()=>{const fs=require('node:fs'),p=require('node:path'),read=x=>fs.readFileSync(p.join(__dirname,'../../'+x),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');const f=s.slice(s.indexOf('    #createOrganization(body){'),s.indexOf('    #joinInvitation(body){'));assert.ok(!f.includes("this.#heading(body,'createOrg')"));assert.ok(f.includes("form.classList.add('collab-metadata-form')"));assert.ok(f.includes("this.#button(actions,'cancelAction'"));assert.ok(s.includes("context.append(org,status);top.append(summary,context)"));assert.ok(c.includes('text-align:end;justify-items:end'));});

test('R0.122 scoped dashboard separates events, workload and context, and keeps received transfer detail guarded',()=>{const fs=require('node:fs'),p=require('node:path'),read=x=>fs.readFileSync(p.join(__dirname,'../../'+x),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');assert.ok(s.includes("this.#periodForm(section,period,p=>this.#loadOrganizationActivity(org,p,null),'org',null,head)"));assert.ok(s.includes("const keys=[...activity,...workload]"));assert.ok(s.includes("const states=[["));assert.ok(s.includes("this.#activityStatusBar(counts,tones)"));assert.ok(s.includes("collab-activity-unified"));assert.ok(s.includes("w.scope.accountId===this.#client.state.accountId"));assert.ok(s.includes("dialog.dataset.transferDetail='true'"));assert.ok(s.includes("this.#decideTransfer(box,row,accepted,reason.value)"));assert.ok(c.includes('.collab-transfer-detail-modal[open]'));});

 test('R0.123 collaborative timestamps follow date and timezone preferences without changing instants',()=>{const {collaborationTimestamp:f}=require('../../src/js/components/collaboration-account.js');const v='2026-12-10T23:30:00Z';assert.equal(f(v,'fr','dmy','Africa/Niamey'),'11/12/2026 00:30 UTC+01:00');assert.equal(f(v,'en','mdy','America/New_York'),'12/10/2026 18:30 UTC-05:00');assert.equal(f(v,'ar','iso','Asia/Kolkata'),'2026-12-11 05:00 UTC+05:30');assert.equal(f(v,'fr','dmy','Africa/Niamey',false),'11/12/2026');assert.equal(f(null,'fr','dmy','UTC'),'—');});

test('R0.126 stacked status proportions are exact, empty data stays empty and colors retain their status index',()=>{const {collaborationStatusSegments:f}=require('../../src/js/components/collaboration-account.js');assert.deepEqual(f([0,0,0,0,0]),[]);assert.deepEqual(f([0,0,12,0,0]),[{index:2,start:0,length:100}]);const segments=f([14,5,11,2,4]);assert.equal(segments.length,5);assert.equal(segments[0].start,0);assert.equal(segments.at(-1).start+segments.at(-1).length,100);assert.ok(segments.every((p,i)=>!i||p.start===segments[i-1].start+segments[i-1].length));assert.throws(()=>f([1,-1]),{code:'invalid_response'});});

test('R0.125 activity context shares the current summary row and period heading remains accessible without a second visible title',()=>{const fs=require('node:fs'),p=require('node:path'),read=x=>fs.readFileSync(p.join(__dirname,'../../'+x),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css'),v=s.slice(s.indexOf('    #organizationActivityView(body,org){'),s.indexOf('    async #checkMyInvitations('));assert.ok(v.includes('current.append(metadata)'));assert.ok(v.includes("events.setAttribute('aria-label',this.#t('activityPeriodTitle'))"));assert.ok(!v.includes("this.#sectionTitle(section,'activityPeriodTitle')"));assert.ok(v.includes("['activityContextMembers',v.active_members]"));assert.ok(s.includes("activityContextMembers:'Membres actifs'"));assert.ok(c.includes('grid-template-columns:minmax(0,1.12fr) minmax(0,1fr) minmax(0,.9fr)'));});

test('R0.126 organization context is always visible and contribution distribution uses a stacked bar without fetching additional data',()=>{const fs=require('node:fs'),p=require('node:path'),read=x=>fs.readFileSync(p.join(__dirname,'../../'+x),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css'),v=s.slice(s.indexOf('    #activityStatusBar(counts,tones){'),s.indexOf('    async #checkMyInvitations('));assert.ok(v.includes("this.#el('section','','collab-activity-context')"));assert.ok(v.includes("this.#sectionTitle(metadata,'activityOrgContext')"));assert.ok(!v.includes('summaryExpanded'));assert.ok(v.includes('collaborationStatusSegments(counts)'));assert.ok(v.includes('part.style.flexGrow=String(p.length)'));assert.ok(!v.includes('activityDonut'));assert.ok(c.includes('.collab-activity-status-chart .collab-activity-status-track{width:100%'));});

test('R0.127 compact organization dashboard keeps status data and hides secondary administrative metrics only in presentation',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),v=s.slice(s.indexOf('    #organizationActivityView(body,org){'),s.indexOf('    async #checkMyInvitations('));assert.ok(!v.includes('eligible_people'));assert.ok(!v.includes('zero_people'));assert.ok(v.includes("this.#info('activityCoveredHelp')"));assert.ok(v.includes("['activityNonDraft','contributions']"));assert.ok(v.includes("['activityServiceSplit','distribution']"));assert.ok(v.includes("this.#el('button','','collab-service-status-detail collab-service-status-trigger')"));assert.ok(v.includes("statusDetail(row.metrics,service.name,row.service):fmt"));assert.ok(v.includes("row.metrics?"));assert.ok(s.includes("'eligible_people','zero_people','rows'"));});

test('R0.128 status details use a floating dialog outside the table and information glyphs share a borderless style',()=>{const fs=require('node:fs'),p=require('node:path'),read=x=>fs.readFileSync(p.join(__dirname,'../../'+x),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css'),v=s.slice(s.indexOf('        const statusDetail=(m,name,id)=>{'),s.indexOf('        const byService='));assert.ok(v.includes("tableHost.append(panel)"));assert.ok(v.includes("panel.setAttribute('role','dialog')"));assert.ok(v.includes("trigger.setAttribute('aria-expanded','true')"));assert.ok(v.includes("this.#historyMenu={menu:panel,trigger,layered}"));assert.ok(v.includes("e.key==='Escape'"));assert.ok(!v.includes("this.#t('activityStatusDetail')"));assert.ok(!v.includes('this.#client.rpc'));assert.ok(s.includes("collab-icon-button collab-info-button"));assert.match(c,/collab-info>button\.collab-icon-button\.collab-info-button\{[^}]*border:0;[^}]*background:transparent/);assert.match(c,/collab-info>button\.collab-icon-button\.collab-info-button svg\{width:15px;height:15px\}/);});

test('R0.129 native service disclosure, three-row local numbered paging and compact status header',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),c=fs.readFileSync(p.join(__dirname,'../../src/css/workspace.css'),'utf8'),v=s.slice(s.indexOf('        const statusDetail=(m,name,id)=>{'),s.indexOf('    async #checkMyInvitations(')),{numberedPageLinks:L}=require('../../src/js/components/collaboration-account.js');assert.deepEqual(L(1,20,3),[1,2,3,4,5,6,7]);assert.deepEqual(L(7,20,3),[1,2,3,4,5,6,7]);assert.deepEqual(L(4,25,3),[1,null,3,4,5,null,9]);assert.ok(v.includes("this.#el('details','','collab-org-activity-services')"));assert.ok(v.includes("this.#el('summary',this.#t('activityTableTitle')"));assert.ok(v.includes('a.detailsOpen=byService.open'));assert.ok(v.includes('const size=3;'));assert.ok(v.includes("},size,true,null,'org-activity-services')"));assert.ok(v.includes('panel.focus({preventScroll:true})'));assert.ok(v.includes("this.#el('span',name,'collab-service-status-name')"));assert.ok(!v.includes("this.#button(top,'close'"));assert.ok(c.includes('display:list-item;list-style:revert'));});

test('R0.130 service activity moves refresh and safety help into its dashboard and removes only duplicated desktop context',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),c=fs.readFileSync(p.join(__dirname,'../../src/css/workspace.css'),'utf8'),v=s.slice(s.indexOf('    #workspaceView(body,nav){'),s.indexOf('    #params(){')),a=s.slice(s.indexOf('    #activityView(body){'),s.indexOf('    async #loadNotifications('));assert.ok(v.includes("head.classList.add('collab-activity-context-heading')"));assert.ok(v.includes("document.getElementById('collaboration-header-context')"));assert.ok(v.includes("if(!activityOnly&&!lotsOnly&&!contextInDestination)roles.append(this.#info('workspaceSafetyInfo'))"));assert.ok(a.includes("this.#sectionTitle(stats,'activity','serviceActivityIntro')"));assert.ok(a.includes('this.#loadActivity(a.period,a.offset,a.detail?.filters??null,a.rankPage)'));assert.ok(s.includes("labels[lang].activityIntro+' '+labels[lang].workspaceSafetyInfo"));assert.ok(c.includes('#collaboration-dialog.collab-page-mode .collab-activity-context-heading{display:none}'));});

test('R0.131 professional activity shares a filtered event scope, real daily series and collective-only ranking',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),v=s.slice(s.indexOf('    async #loadActivity(period'),s.indexOf('    async #loadNotifications('));assert.ok(v.includes('this.#assignActivityDetail(a,selected,data,captions,prior?.detail)'));assert.ok(v.includes("if(a.report.scope!==(group?'service':'self'))throw coded('forbidden')"));assert.ok(v.includes('const source=a.detail?.report.metrics??r'));assert.ok(v.includes("key==='resubmissions'?m.submissions-m.first_submissions:m[key]"));assert.ok(v.includes("if(r.scope!=='service')return"));assert.ok(v.includes("const size=5,total=r.eligible"));assert.ok(v.includes("this.#localActivityTable(details"));assert.ok(v.includes("days.map((d,j)=>"));assert.ok(v.includes("'service-detail',form=>this.#serviceActivityFilters(form,a),heading"));});

test('R0.132 professional activity places exact totals in trend legend and uses independent native disclosures',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),c=fs.readFileSync(p.join(__dirname,'../../src/css/workspace.css'),'utf8'),v=s.slice(s.indexOf('    #serviceActivityTrend('),s.indexOf('    async #loadNotifications('));assert.ok(v.includes("fmt(value(source,key)),'collab-trend-total'"));assert.ok(v.includes("this.#el('details','','collab-service-activity-disclosure collab-service-activity-trend')"));assert.ok(v.includes("this.#el('details','','collab-service-activity-disclosure collab-service-daily')"));assert.ok(!v.includes("this.#metrics(stats"));assert.ok(v.includes('r.zero/r.eligible*100'));assert.ok(c.includes('@container (min-width:780px)'));assert.ok(c.includes('max-height:none;min-height:0;aspect-ratio:600/216'));});

test('R0.133 service tabs update the professional pane, keep authorization reads and remove duplicate help',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),v=s.slice(s.indexOf('    #serviceActivityTrend('),s.indexOf('    async #loadNotifications('));assert.ok(!v.includes("legend.append(this.#info('activityDetailHelp'))"));assert.ok(!v.includes("this.#t('serviceNoEvents')"));assert.ok(v.includes("this.#info('serviceRankingHelp')"));assert.ok(s.includes("workspaceOnly&&!this.#message&&this.#updateProfessionalPane()"));assert.ok(s.includes("await this.#reloadWorkspaceLots();"));assert.ok(s.includes("const ctx=await this.#freshContext();"));assert.ok(s.includes("this.#sectionTitle(area,'sharedLots');title.title=this.#t('workspaceSafetyInfo')"));});

test('R0.134 compact tooltip copy, intrinsic legend counters and asymmetric daily columns',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),c=fs.readFileSync(p.join(__dirname,'../../src/css/workspace.css'),'utf8');assert.ok(s.includes("caption.append(document.createTextNode(this.#t(label)+'\\u00a0'),total)"));const line=s.split('\n').find(l=>l.includes("serviceRankingHelp:"));assert.ok(line.includes("Object.assign(labels[lang],copy);"));assert.ok(!line.includes("workspaceSafetyInfo"));assert.ok(c.includes("grid-template-columns:minmax(0,55fr) minmax(0,45fr)"));assert.ok(c.includes(":nth-child(5){width:10%}"));});

test('R0.135 volatile read-ahead deduplicates, expires, rejects scope changes and discards invalidated in-flight results',async()=>{const {NavigationReadAhead}=require('../../src/js/components/collaboration-account.js');let now=1000,allowed=true,calls=0;const a=new NavigationReadAhead(()=>now),current=()=>allowed,read=async()=>{calls++;return ['page'];};const x=a.start('org/member/2',current,read);assert.equal(a.find('org/member/2',current),x);assert.equal(a.start('org/member/2',current,read),x);assert.deepEqual(await x,['page']);assert.equal(calls,1);now+=12001;assert.equal(a.find('org/member/2',current),null);const y=a.start('org/member/2',current,read);await y;allowed=false;assert.equal(a.find('org/member/2',current),null);allowed=true;let release;const z=a.start('org/history/2',current,()=>new Promise(r=>{release=r;}));await Promise.resolve();a.clear();release([]);await assert.rejects(z,{code:'forbidden'});assert.equal(a.find('org/history/2',current),null);});
test('R0.135 grouped professional activity and daily six-row pagination preserve scoped checks',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes('const size=6;let page=1;'));assert.ok(s.includes('if(rows.length>size)this.#numberedPage'));assert.ok(s.includes('this.#readNavigation(this.#serviceReadRequest(scope,ctx,reads))'));assert.ok(s.includes('JSON.stringify(latest)!==JSON.stringify(ctx)'));assert.ok(s.includes('this.#loadActivityRank(a,offset,n)'));assert.ok(s.includes('if(!navigationRead)this.#invalidateNavigationAhead()'));assert.ok(s.includes('p=>this.#historyPageRequest(org,kind,p)'));assert.ok(s.includes('p=>this.#memberPageRequest(org,p)'));assert.ok(s.includes('p=>this.#invitationPageRequest(org,p)'));});

test('R0.135 professional cursor navigation keeps the service shell and avoids rebuilding the initial context',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes('()=>this.#reloadWorkspaceLots(after),{quiet:true,workspaceOnly:true,navigationRead:true,navigationRequest:request(),loadingHost:area,retainTable:true,serviceTab:true}'));assert.ok(s.includes('this.#loadNotifications(n.days,after,after?f.only_unread:null,trail,page)'));assert.ok(s.includes('this.#aheadFlight||!request.current()'));assert.ok(s.includes("await this.#openWorkspace(org,service,null,a.period)"));});

test('R0.136 foreground drains speculative client reads before invoking the action and warm paths exclude each other',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');const run=s.slice(s.indexOf('    async #run(fn,'),s.indexOf('    async #afterAuth(){'));assert.ok(run.indexOf('this.#busy=true')<run.indexOf('if(this.#aheadFlight)await this.#aheadFlight;'));assert.ok(run.includes('if(this.#warmFlight)await this.#warmFlight;if(this.#aheadFlight)await this.#aheadFlight;}finally{releaseGrace();}this.#perf('));assert.ok(s.includes("if(this.#busy||this.#warmFlight||this.#aheadFlight||document.hidden"));assert.ok(s.includes("this.#view!=='workspace'||this.#lot||this.#backup)return null;"));assert.ok(s.includes("navigationRead:!inLot&&key!=='backup'"));});

test('R0.137 both adjacent pages and safe professional tabs are scheduled in sequence with a foreground epoch fence',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes('adjacent=paginationWarmOrder(page,last)'));assert.ok(s.includes('epoch===this.#aheadEpoch&&!this.#busy'));assert.ok(s.includes("for(const key of ['activity','notifications','lots'])"));assert.ok(s.includes('await this.#warmScheduledNavigation(request,current)'));assert.ok(s.includes('while(current()&&(this.#warmFlight||this.#aheadFlight))'));assert.ok(s.includes('const latest=prefetched?ctx:await this.#freshContext()'));assert.ok(s.includes('this.#navigationAhead.start(request.key,request.current,()=>value)'));assert.ok(s.includes('canApplyReleaseUpdate(){return !this.#busy&&!this.#leaveRisk()'));});

test('R0.138 foreground read feedback preserves controls and all visible paginators have independent guarded schedules',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes('const finishPending=silentPane?()=>{}:quiet||loadingHost?this.#pendingSurface(loadingHost,replacePane,retainTable)'));assert.ok(s.includes('finally{finishPending();'));assert.ok(!s.includes('target.prepend(indicator)'));assert.ok(s.includes('target.append(indicator)'));assert.ok(s.includes('loadingHost:parent'));assert.ok(s.includes('this.#paginationTimers.add(timer)'));assert.ok(s.includes('this.#clearPaginationTimers();this.#aheadEpoch++'));assert.ok(s.includes("!connection?.saveData&&!['slow-2g','2g']"));assert.ok(s.includes('()=>[lotRaw]'));});

test('R0.138 missing data is not advertised as an endless load and invalid lot responses are still rejected',()=>{const fs=require('node:fs'),p=require('node:path'),s=fs.readFileSync(p.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes("this.#t('notLoadedYet'),'hint'"));assert.ok(s.includes('this.#lots=safeSharedLots(lotRaw,after)'));assert.ok(s.includes('if(this.#workspaceOpening)'));assert.ok(s.includes('if(!this.#canSpeculate()||this.#warmTimer'));});

test('R0.139 cache evicts least recently used navigation without extending original freshness or crossing scope',async()=>{const {NavigationReadAhead}=require('../../src/js/components/collaboration-account.js');let now=0,calls=0,allowed=true;const a=new NavigationReadAhead(()=>now),current=()=>allowed;for(let i=0;i<6;i++)await a.start('p'+i,current,()=>++calls);const first=a.find('p0',current);assert.ok(first);await a.start('p6',current,()=>++calls);assert.equal(a.find('p1',current),null);assert.equal(a.find('p0',current),first);assert.equal(calls,7);now=12001;assert.equal(a.find('p0',current),null);await a.start('new',current,()=>++calls);allowed=false;assert.equal(a.find('new',current),null);});
test('R0.139 table loading keeps original headers and restores original rows in cleanup',()=>{const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes('header.cells.length'));assert.ok(s.includes('body.getBoundingClientRect()'));assert.ok(s.includes("tableWrap?.classList.remove('zs-table-loading')"));assert.ok(s.includes('loadingHost:area'));assert.ok(s.includes('loadingHost:host'));});

test('R0.140 foreground loading replaces a known pane or uses a geometry-neutral cue, with no visible duplicate status',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),css=read('src/css/workspace.css');assert.ok(s.includes('replacePane:!inLot'));assert.ok(s.includes("target.classList.add('zs-pane-loading');target.append(indicator)"));assert.ok(s.includes("target.classList.add('zs-inline-pending')"));assert.ok(!s.includes('target.prepend(indicator)'));assert.ok(s.includes("status.classList.toggle('zs-progress-sr',quiet||!!loadingHost)"));assert.match(css,/\.zs-pane-loading>\.zs-pane-skeleton\{position:absolute;inset:0/);assert.match(css,/\.collab-operation-progress\.zs-progress-sr\{position:absolute;width:1px;height:1px/);});

test('R0.141 service navigation retains only scoped presentation preferences, fresh authorization and compact ordinary actions',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes('this.#servicePresentation={activity:null,notifications:null};this.#invalidateNavigationAhead()'));assert.ok(s.includes('this.#rememberServicePresentation()'));assert.ok(s.includes('await this.#loadActivity(a?.period'));assert.ok(s.includes('await this.#loadNotifications(this.#servicePresentation.notifications?.days??7)'));assert.ok(s.includes('if(last<=1)return'));assert.ok(s.includes('assignmentLoading'));assert.ok(s.includes('collab-contribution-actions'));assert.ok(s.includes('await Promise.all([this.#readDurableStatus'));});


test('landing metadata groups the three authorized reads without changing response validation',async()=>{
    const {readAccountLandingMetadata:read}=require('../../src/js/components/collaboration-account.js');
    const calls=[],client={state:{phase:'ready',accountId:id},rpcReadGroup:async reads=>{calls.push(reads.map(r=>r[0]));return [0,[],null];},rpc:async()=>assert.fail('unexpected separate read')};
    assert.deepEqual(await read(client,id),{inbox:{account:id,count:0,rows:[],cursor:null},profile:{account:id,name:''}});
    assert.deepEqual(calls,[['collab_my_pending_invitation_count','collab_my_pending_invitation_details','collab_my_display_name']]);
    client.rpcReadGroup=async()=>[-1,[],'Synthetic name'];
    assert.deepEqual(await read(client,id),{inbox:null,profile:{account:id,name:'Synthetic name'}});
    client.rpcReadGroup=async()=>[0,[],{}];
    assert.deepEqual(await read(client,id),{inbox:{account:id,count:0,rows:[],cursor:null},profile:null});
});
test('landing metadata optional endpoint errors preserve independent authorized reads and reject identity changes',async()=>{
    const {readAccountLandingMetadata:read}=require('../../src/js/components/collaboration-account.js');
    const calls=[],error=code=>Object.assign(Error(code),{code});
    const client={state:{phase:'ready',accountId:id},rpcReadGroup:async reads=>{calls.push(reads.length);if(reads.length===3)throw error('forbidden');return [0,[]];},rpc:async()=>{calls.push('profile');throw error('forbidden');}};
    assert.deepEqual(await read(client,id),{inbox:{account:id,count:0,rows:[],cursor:null},profile:null});
    assert.deepEqual(calls,[3,2,'profile']);
    calls.length=0;client.rpcReadGroup=async()=>{calls.push('group');client.state={phase:'ready',accountId:'81000000-0000-4000-8000-000000000002'};return [0,[],'wrong account'];};
    await assert.rejects(read(client,id),{code:'forbidden'});assert.deepEqual(calls,['group']);
    client.state={phase:'ready',accountId:id};calls.length=0;client.rpcReadGroup=async()=>{calls.push('group');client.state={phase:'mfa_required',accountId:id};throw error('mfa_required');};
    await assert.rejects(read(client,id),{code:'forbidden'});assert.deepEqual(calls,['group']);
    client.state={phase:'ready',accountId:id};calls.length=0;client.rpcReadGroup=async()=>{calls.push('group');throw error('network_unavailable');};
    await assert.rejects(read(client,id),{code:'network_unavailable'});assert.deepEqual(calls,['group']);
});

test('collaboration entry never offers sign-in while a stored session is being verified or already verified',()=>{
    const {CollaborationAccountPanel:P}=require('../../src/js/components/collaboration-account.js');
    const {WorkspaceApp:W}=require('../../src/js/workspace-app.js');
    const before=globalThis.CollaborationAccountPanel;globalThis.CollaborationAccountPanel=P;
    try{
        for(const language of ['fr','en','ar']){
            const copy=P.entryCopy(language,'restoring'),signed=P.entryCopy(language,'signed_out'),ready=P.entryCopy(language,'ready'),challenge=P.entryCopy(language,'continue');
            assert.equal(copy.loading,true);assert.equal(copy.action,'');assert.ok(copy.message);assert.equal(signed.loading,false);assert.ok(signed.action);assert.notEqual(ready.action,signed.action);assert.notEqual(challenge.action,signed.action);
            const render=status=>W.prototype.collaborationHTML.call({prefs:{language},accountPanel:{entryStatus:status},t:()=> 'Collaboration',esc:s=>String(s)});
            const restoring=render('restoring');
            assert.match(restoring,/aria-busy="true"/);assert.match(restoring,/hidden disabled/);assert.ok(restoring.includes(copy.message));assert.ok(!restoring.includes(signed.action));
            assert.ok(render('ready').includes(ready.action));assert.ok(!render('ready').includes(signed.action));
            assert.ok(render('continue').includes(challenge.action));assert.ok(render('signed_out').includes(signed.action));assert.doesNotMatch(render('signed_out'),/aria-busy="true"|hidden disabled/);
        }
    }finally{if(before===undefined)delete globalThis.CollaborationAccountPanel;else globalThis.CollaborationAccountPanel=before;}
});
test('session entry refreshes the current host and ignores obsolete navigation after restoration',()=>{
    const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    assert.match(s,/if\(this\.#startup\|\|\(!this\.#restoreAttempted&&this\.#client\.state\.phase==='signed_out'&&this\.#client\.hasStoredSession\)\)/);
    assert.match(s,/finally\{this\.#startup=null;this\.#syncPageEntry\(\);this\.#scheduleWarm\(\);\}/);
    assert.match(s,/if\(epoch!==this\.#openEpoch\|\|host&&!this\.#pageHost\?\.isConnected\)return/);
    assert.match(s,/\+\+this\.#openEpoch;this\.#clearDesktopHeader/);
    assert.match(s,/this\.#pageHost=host;this\.#lang=locale\(lang\);this\.#syncPageEntry\(\)/);
});

test('R0.148 long numbered pagination keeps seven ordered slots at every boundary',()=>{
    const {numberedPageLinks:L}=require('../../src/js/components/collaboration-account.js');
    for(const last of [8,9,10,25,100,1001])for(let page=1;page<=last;page++){
        const links=L(page,last*5,5),nums=links.filter(n=>n!==null);
        assert.equal(links.length,7);assert.equal(nums[0],1);assert.equal(nums.at(-1),last);
        assert.ok(nums.includes(page));assert.deepEqual(nums,[...new Set(nums)].sort((a,b)=>a-b));
        for(let i=0;i<links.length;i++)if(links[i]===null)assert.ok(links[i+1]-links[i-1]>1);
    }
});
test('R0.148 single-page pagination is omitted before creating any footer; fixed slots and local focus are scoped',()=>{
    const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),css=read('src/css/workspace.css');
    const numbered=s.slice(s.indexOf('    #numberedPage(parent'),s.indexOf('    async #loadMembers(')),cursor=s.slice(s.indexOf('    #page(parent'),s.indexOf('    #quotaLine('));
    assert.ok(numbered.indexOf('if(last<=1)return')<numbered.indexOf("this.#el('div'"));
    assert.ok(cursor.indexOf('if(!cursor&&rows.length<PAGE)return')<cursor.indexOf("this.#el('div'"));
    assert.match(numbered,/const focused=document.activeElement===origin,[\s\S]*?if\(local\)\{\s*const done=load\(n\);[\s\S]*?else if\(focused&&!bar.isConnected&&parent.isConnected\)/);
    assert.match(css,/--collab-page-digits,1/);
});

test('R0.149 assignment pagination uses only already validated pages in the current open member editor',()=>{
    const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    const block=s.slice(s.indexOf('    #applyAssignmentPage('),s.indexOf('    #updateMemberDraft('));
    assert.match(block,/#applyAssignmentPage\(target,data\)\{\s*if\(!this\.#memberEditorCurrent\(target\)\)throw coded\('forbidden'\)/);
    assert.match(block,/if\(!cached\)\{void this\.#run\(\(\)=>this\.#loadAssignmentMatrix\(target,page\)/);
    assert.match(block,/this\.#applyAssignmentPage\(target,cached\);this\.#render\(\)/);
    assert.match(s,/#navigateAssignmentPage\(target,p,form\),ADMIN_PAGE_SIZE,true/);
    assert.match(s,/batchPages:new Map\(\),changes:new Map\(\)/);
    assert.match(block,/panel\.assignment-read/);assert.match(block,/panel\.assignment-local/);
});
test('R0.149 local daily pagination retains measured full-page table height only at matching width, without fake rows',()=>{
    const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
    const block=s.slice(s.indexOf('    #localActivityTable('),s.indexOf('    #sectionTitle('));
    assert.match(block,/const size=6;let page=1;let fullHeight=0,fullWidth=0/);
    assert.match(block,/this\.#dataTable\(content,keys,visible\)/);
    assert.match(block,/visible.length===size\)\{fullHeight=wrap.getBoundingClientRect\(\).height;fullWidth=width;/);
    assert.match(block,/Math.abs\(width-fullWidth\)<=1\)\{wrap.style.minBlockSize=fullHeight\+'px'/);
});

test('R0.150 member editor retains a viewport-bounded compact fixed shell, scrollable body and visible footer',()=>{
    const fs=require('node:fs'),path=require('node:path'),c=fs.readFileSync(path.join(__dirname,'../../src/css/workspace.css'),'utf8');
    assert.match(c,/\.collab-member-wide\[open\]\{box-sizing:border-box;height:min\(580px,calc\(100dvh - 24px\)\);max-height:calc\(100dvh - 24px\)/);
    assert.match(c,/\.collab-member-wide\[open\]\{height:min\(640px,calc\(100dvh - 16px\)\);max-height:calc\(100dvh - 16px\)/);
    assert.match(c,/\.collab-member-wide>\.collab-body\{flex:1 1 0;min-height:0;overflow:auto;scrollbar-gutter:stable\}/);
    assert.match(c,/\.collab-member-wide>\.collab-member-edit-actions\{position:static;flex:none/);
});

test('R0.151 foreground directory uses one bounded fresh identity group and validates both pages before publication',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 const b=s.slice(s.indexOf('    async #loadInitialDirectory('),s.indexOf('    async #loadMembers('));
 assert.match(b,/rpcReadGroup\(requests.map\(request=>request.rpc\)\)/);
 assert.match(b,/\[this.#invitationPageRequest\(org,1\),this.#memberPageRequest\(org,1\)\]/);
 assert.ok(b.indexOf('await completeDirectoryPages(this.#client')<b.indexOf('this.#clearMembers()'));assert.ok(!b.includes('Promise.all(['));
 assert.match(b,/this.#client.state.accountId!==account\|\|this.#memberFilters!==filters/);
 assert.match(s,/if\(!this.#inviteOpen&&!this.#membersOpen\)await this.#loadInitialDirectory\(org\)/);
});
test('R0.151 compact contribution layout and foreground reads retain fresh scoped clinical checks',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');
 assert.match(s,/if\(inLot\)\{this.#clearLot\(\);this.#view='workspace';\}/);
 assert.match(s,/catch\(e\)\{if\(inLot&&this.#workspace===w\)\{this.#clearWorkspace\(\);this.#view='spaces';\}throw e;/);
 assert.ok(s.includes("this.#readButton(nav,'transferInbox',()=>this.#loadTransferInbox(),{loadingHost:body,serviceTab:true,retainTable:true})"));
 assert.ok(s.includes("this.#readButton(section,'transferRead',()=>this.#readTransferInbox(row),{loadingHost:section})"));
 assert.ok(s.includes("trigger.setAttribute('aria-busy','true')"));
 assert.ok(s.includes("trigger?.removeAttribute('aria-busy')"));
 assert.ok(s.includes("collab-contribution-row-actions"));assert.ok(s.includes("collab-contribution-decision-actions"));
 assert.ok(s.includes("collab-context-in-desktop-header"));
 assert.ok(c.includes("data-collab-pending-label]::before"));
 const transferRead=s.slice(s.indexOf('    async #readTransferInbox('),s.indexOf('    #transferInboxView('));
 assert.ok(transferRead.includes('await this.#freshContext()'));assert.ok(transferRead.includes("await this.#client.rpc('collab_read_personal_transfer'"));assert.ok(transferRead.includes("await this.#client.rpc('collab_personal_transfer_receipt'"));
});

test('R0.152 progressive restore publishes only verified core and prevents competing actions until metadata completes',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 const p=s.slice(s.indexOf('    #landingPreview(){'),s.indexOf('    attachPage('));
 assert.match(p,/this.#startupOpenEpoch===this.#openEpoch/);assert.match(p,/this.#pageHost\?\.isConnected/);assert.match(p,/this.#client.state.phase==='ready'&&this.#loaded/);
 assert.ok(p.includes('await startup;'));assert.ok(p.includes('epoch!==this.#openEpoch'));
 assert.ok(s.includes('this.#loaded=true;this.#paintRestoringLanding();'));
 assert.ok(s.includes('if(this.#busy||this.#landingPreview())return;'));
 assert.ok(s.includes("d.toggleAttribute('data-landing-preview',landingPreview)"));assert.ok(s.includes('control.disabled=true;'));
 assert.ok(s.includes("else if(this.#landingPreview())this.#p(inviteActions,this.#t('loadingSection'),'hint')"));
});
test('R0.152 safety help follows every compact professional destination and assignment placeholders reflect bounded rows',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 assert.ok(s.includes("labels[lang].backupIntro+' '+labels[lang].servicePaneSafetyInfo"));assert.ok(s.includes("labels[lang].notificationsSafetyHelp=labels[lang].notificationsHelp"));
 assert.ok(s.includes("title.append(this.#info('lotSafety','info','contributions'))"));assert.ok(s.includes('Aucun transfert automatique ni copie locale professionnelle.'));
 assert.ok(s.includes('(activityOnly||lotsOnly||contextInDestination)&&this.#pageHost?.isConnected'));
 assert.ok(s.includes("loading.setAttribute('aria-busy','true')"));assert.ok(s.includes('Math.min(ADMIN_PAGE_SIZE,this.#servicePageData?.total??ADMIN_PAGE_SIZE)'));
});

test('R0.153 numbered geometry is scoped, only reserves a short final page and releases on resize',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 const block=s.slice(s.indexOf('    #restoreNumberedLayout('),s.indexOf('    async #loadInitialDirectory('));
 assert.match(block,/this.#client.state.accountId!==account\|\|this.#org!==org\|\|this.#workspace!==workspace/);
 assert.ok(block.includes("page*size<=total&&last*size>total&&n===last"));
 assert.ok(block.includes("dataset.pageControl!==String(requested)"));
 assert.ok(block.includes("wrap.style.minBlockSize=height+'px'"));
 assert.ok(block.includes("Math.abs(host.clientWidth-width)>1"));assert.ok(block.includes("observer.disconnect()"));
 assert.ok(block.includes("focus({preventScroll:true})"));
 for(const k of ["'members'","'invitations'","'history-'+kind","'service-ranking'","'org-activity-services'"])assert.ok(s.includes(k));
});
test('R0.153 retains the daily page only as scoped presentation and clamps it to verified data',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 const b=s.slice(s.indexOf('    #localActivityTable('),s.indexOf('    #sectionTitle('));
 assert.ok(b.includes('presentation.dailyPage??1'));assert.ok(b.includes('Math.ceil(rows.length/size)'));assert.ok(b.includes('presentation.dailyPage=page'));
 assert.ok(s.includes('dailyPage:a.dailyPage'));assert.ok(s.includes("['trendOpen','dailyOpen','dailyPage','rankingOpen']"));assert.ok(s.includes("prior.period.from===period.from&&prior.period.to===period.to"));
 assert.ok(s.includes("a.dailyPage=1;"));assert.ok(s.includes("panel.backup-ready"));assert.ok(s.includes("panel.notifications-ready"));
});

test('R0.153 short cursor pages omit empty bars, and administrative table loading keeps the real header',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');
 const receipts=s.slice(s.indexOf('    #backupReceiptsView(parent,b){'),s.indexOf('    #backupView(body){'));
 assert.ok(receipts.includes("if(!rows.length&&page===1)"));
 assert.ok(receipts.includes("host.append(empty);return;"));
 assert.ok(receipts.includes("if(page===1&&!hasNext)return;"));
 assert.ok(receipts.indexOf("if(page===1&&!hasNext)return;")<receipts.indexOf("const bar=this.#el('div','','collab-numbered-page')"));
 assert.ok(s.includes("if(this.#lotCursor||this.#lots.length===PAGE)area.append(pager)"));
 assert.ok(s.includes("table?.closest('.collab-workspace-table-wrap,.collab-member-table-wrap,.collab-history-wrap')"));
 assert.ok(s.includes("Math.abs(content.clientWidth-width)>1"));
 assert.ok(c.includes(" .collab-detail-host{scrollbar-gutter:stable}"));
 assert.ok(c.includes("[data-numbered-layout] > [data-numbered-rows]{box-sizing:border-box}"));
});


test('R0.155 service pane memory follows workspace lifetime without expiry and excludes clinical and backup payloads',()=>{
 const {ServicePaneMemory}=require('../../src/js/components/collaboration-account.js');
 const cache=new ServicePaneMemory(),workspace={},other={},ctx={synthetic:true,permissions:{read_own:true}},value={rows:[]};
 cache.put('lots',workspace,ctx,value);assert.equal(cache.get('lots',workspace,ctx),value);
 const realNow=Date.now;try{const start=realNow();Date.now=()=>start+86400000;assert.equal(cache.get('lots',workspace,ctx),value);}finally{Date.now=realNow;}
 cache.drop('lots');assert.equal(cache.get('lots',workspace,ctx),null);
 cache.put('activity',workspace,ctx,value);assert.equal(cache.get('activity',other,ctx),null);
 cache.put('notifications',workspace,ctx,value);assert.equal(cache.get('notifications',workspace,{...ctx,permissions:{read_own:false}}),null);
 cache.put('contributions',workspace,ctx,value);assert.equal(cache.get('contributions',workspace,ctx),null);
 cache.put('backup',workspace,ctx,{archive:'not allowed'});assert.equal(cache.get('backup',workspace,ctx),null);
 cache.put('backup',workspace,ctx,true);assert.equal(cache.get('backup',workspace,ctx),true);cache.clear();assert.equal(cache.get('backup',workspace,ctx),null);
});
test('R0.155 warm professional tab rendering avoids remote navigation and preserves cold action checks',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 const start=s.indexOf('const open=async (key,trigger)=>{'),end=s.indexOf('// Each professional destination',start),b=s.slice(start,end);
 assert.ok(b.includes("const cached=!inLot?this.#servicePane(key):null"));
 assert.ok(b.includes("if(cached&&key!=='backup')"));
 assert.ok(b.indexOf('this.#updateProfessionalPane()')<b.indexOf('void this.#run('));
 assert.ok(b.includes("serviceTab:true,silentPane:key==='backup'&&!inLot"));
 assert.ok(s.includes("if(!serviceTab)this.#servicePaneMemory.clear()"));
 assert.ok(s.includes("if(this.#servicePane(key))return null"));
 assert.ok(s.includes("this.#servicePaneMemory.clear();this.#servicePresentation="));
 assert.ok(!s.includes("document.addEventListener('visibilitychange',()=>{if(document.hidden)this.#servicePaneMemory.clear();})"));
 assert.ok(s.includes("const ctx=reused?this.#workspaceContext:await this.#freshContext();"));
 assert.ok(s.includes("SegmentedPublicationJournal.run(scope"));
 const memory=s.slice(s.indexOf('class ServicePaneMemory'),s.indexOf('class CollaborationAccountPanel'));assert.doesNotMatch(memory,/Date\.now|30000|setTimeout|expires/);
 assert.ok(s.includes("workspaceOnly:kind==='service-detail'||kind==='service-notifications',serviceTab:kind==='service-detail'||kind==='service-notifications'"));
});
test('R0.155 notification and backup presentation retains meaningful help and separates restore formats',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');
 const n=s.slice(s.indexOf('    #notificationsView(body){'),s.indexOf('    #updateProfessionalPane(){'));
 const b=s.slice(s.indexOf('    #backupView(body){'),s.indexOf('    #serviceReadRequest('));
 assert.ok(n.includes("'service-notifications'"));assert.ok(n.includes("this.#iconButton(heading.querySelector('.collab-activity-head-actions'),'refresh','refresh'"));assert.ok(!n.includes("this.#info('notificationPaging')"));
 assert.ok(b.includes("collab-backup-formats"));assert.ok(b.includes("backupStandardHelp"));assert.ok(!b.includes("this.#info('backupV2Unsupported')"));
 assert.ok(b.includes("this.#segmentedRestoreView(formats,b)"));assert.ok(s.includes('Pour les présentations, utilisez uniquement des dossiers fictifs.'));assert.ok(s.includes("servicePaneSafetyInfo:'Connexion requise. Les dossiers personnels restent séparés.'"));
 assert.ok(c.includes("grid-template-columns:repeat(2,minmax(0,1fr))"));
});

test('R0.157 notification period uses shared popover and backup retains local safety checks',()=>{const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes('collab_service_notification_range'));assert.ok(s.includes('notificationUnknownRead'));assert.ok(s.includes("typeof item.read==='boolean'"));assert.ok(s.includes("collab-backup-columns"));assert.ok(s.includes("this.#compactRestoreFile(form,'collab-standard-restore-file','backupInspect')"));assert.ok(s.includes("SegmentedPublicationJournal.run(scope"));assert.ok(s.includes("this.#backupCountsView(exportArea,b.exportFile.counts)"));});

test('Backup receipt presentation is scoped, initially expanded and does not invent a total',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');
 const {ServicePaneMemory}=require('../../src/js/components/collaboration-account.js'),cache=new ServicePaneMemory(),w={},ctx={synthetic:true,permissions:{restore:true,export:true}},page={rows:[],page:1};
 cache.put('backupReceipts',w,ctx,page);assert.equal(cache.get('backupReceipts',w,ctx),page);assert.equal(cache.get('backupReceipts',{},ctx),null);
 assert.ok(s.includes("section.open=b.receiptsOpen!==false"));
 assert.ok(s.includes("collab-service-activity-disclosure collab-service-ranking collab-backup-receipts"));
 assert.ok(s.includes("page_size:exact?PAGE:RECEIPT_PAGE_SIZE+1"));
 assert.ok(s.includes("total:hasNext?null:"));
 assert.ok(s.includes("submit.hidden=!selected"));
 assert.ok(s.includes("submit.hidden=true"));
 assert.ok(c.includes(".collab-compact-restore-form>.btn[hidden]"));
 const view=s.slice(s.indexOf('    #backupView(body){'),s.indexOf('    #serviceReadRequest('));
 assert.ok(view.indexOf("body.append(columns)")<view.indexOf("this.#backupReceiptsView(body,b)"));
 assert.ok(view.indexOf("'backupDownload'")<view.indexOf("'backupCreate'"));
 assert.ok(view.indexOf("standard.append(form)")<view.lastIndexOf("this.#segmentedRestoreView(formats,b)"));
 assert.ok(!view.includes("collab-backup-receipt-action"));
});

test('Native file picker cancellation never runs collaboration dialog navigation; names use available space',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');
 const bind=s.slice(s.indexOf('    #bindSurface(dialog){'),s.indexOf('    get sessionStatus()'));
 const guard="dialog.addEventListener('cancel',async e=>{if(e.target!==dialog)return;e.preventDefault();";
 assert.ok(bind.includes(guard));assert.ok(bind.indexOf(guard)<bind.indexOf("await this.#switch('spaces')"));
 assert.ok(c.includes('max-width:min(100%,580px);min-width:0'));assert.ok(c.includes('.collab-restore-filename{flex:1 1 0;'));
 assert.ok(s.includes("filename.title=selected?.name??''"));
});

test('Compact notification pages preserve all events across 49-row server batches',()=>{
 const {notificationWindow}=require('../../src/js/components/collaboration-account.js');
 for(const count of [0,1,7,8,14,48,49,50,98,99,105]){
    const input=Array.from({length:count},(_,i)=>i+1),all=[];
    for(let batch=0;batch<Math.max(1,Math.ceil(count/49));batch++){
        const items=input.slice(batch*49,(batch+1)*49),more=(batch+1)*49<count;
        for(let page=1;page<=Math.max(1,Math.ceil(items.length/7));page++){
            const w=notificationWindow(items,more,batch,page);all.push(...w.rows);
            assert.ok(w.rows.length<=7);assert.equal(w.previous,batch>0||page>1);
            assert.equal(w.next,w.to<count);assert.equal(w.total,more?null:count);
            if(w.rows.length){assert.equal(w.from,w.rows[0]);assert.equal(w.to,w.rows.at(-1));}
            if(count<=7)assert.equal(w.previous||w.next,false);
        }
    }
    assert.deepEqual(all,input);
 }
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');
 assert.ok(s.includes('RECEIPT_PAGE_SIZE=4'));assert.ok(s.includes('rows.slice(0,RECEIPT_PAGE_SIZE)'));
 assert.ok(s.includes('if(!view.previous&&!view.next)return;'));
 assert.ok(c.includes('collab-service-period-filter.collab-notification-filters{width:min(410px'));
 assert.ok(c.includes('collab-notification-mode{grid-column:1/-1'));
});

test('Organization and service tree preserves role gates and the original global header',()=>{
 const fs=require('node:fs'),p=require('node:path'),read=x=>fs.readFileSync(p.join(__dirname,'../../'+x),'utf8'),s=read('src/js/components/collaboration-account.js'),a=read('src/js/workspace-app.js');
 const v=s.slice(s.indexOf('    #spaces(body){'),s.indexOf('    #renderOrgPane(pane,o,canManage){'));
 assert.ok(v.includes('serviceNav=this.#organizationTree(orgList,this.#org,serviceMode)'));
 assert.ok(v.includes('this.#workspaceView(pane,serviceNav)'));assert.ok(!v.includes('section.append(tabs)'));
 assert.ok(v.includes('if(this.#treeInbox)detailHost.append(invitations)'));
 const tree=s.slice(s.indexOf('    async #treeNavigateOrg('),s.indexOf('    async #checkMyInvitations('));
 assert.ok(tree.includes('await this.#canSwitchOrganization()'));assert.ok(tree.includes('organizationPanes(org.role).includes(key)'));assert.ok(tree.includes('!s.role||s.archived'));
 const header=s.slice(s.indexOf('    #syncDesktopHeader(){'),s.indexOf('    parkPage(){'));
 assert.ok(header.includes("document.getElementById('collaboration-header-context')"));assert.ok(header.includes("segment(this.#t('services')"));assert.ok(a.includes('data-action="collaboration-root"'));
});

test('collaboration tree keeps counts in detail, consistent disclosure and distinct invitation destination',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),a=read('src/js/workspace-app.js'),c=read('src/css/workspace.css');const tree=s.slice(s.indexOf('    #syncHistoryMenu(){'),s.indexOf('    #historyView(')),spaces=s.slice(s.indexOf('    #spaces(body){'),s.indexOf('    #renderOrgPane('));assert.doesNotMatch(tree,/collab-count-pill/);assert.ok(spaces.includes('info.append(details)'));assert.ok(!spaces.includes('if(!selected)info.append(details)'));assert.ok(spaces.includes("row.setAttribute('aria-expanded'"));assert.ok(spaces.includes("if(this.#treeInbox)left.hidden=true"));assert.ok(spaces.includes("!serviceMode&&!this.#treeInbox"));assert.ok(s.includes("orgsAndInvitations:'Mes organisations'"));assert.ok(s.includes('head.append(disclose)'));assert.ok(a.includes('collab-global-chevron'));assert.ok(a.includes('collab-mobile-roots'));assert.ok(c.includes('.is-inbox-destination>.collab-list-panel{display:none!important}'));});

test('adaptive administrative pages preserve fixed five-row RPC validation and exact ranges',async()=>{
 const {readAdminDisplayPage:P,adminDisplaySize:S}=require('../../src/js/components/collaboration-account.js');
 assert.equal(S(400,true),7);assert.equal(S(750,true),8);assert.equal(S(1100,true),9);assert.equal(S(1100,false),10);
 for(const total of [0,1,5,6,7,8,9,10,11,17,19,21,49,101])for(const size of [7,8,9,10]){
  const all=Array.from({length:total},(_,i)=>({id:i+1})),calls=[];
  const rpc=async p=>{calls.push(p);const page=Math.min(p,Math.max(1,Math.ceil(total/5)));return {page,total,rows:all.slice((page-1)*5,page*5)};};
  const actual=[];
  for(let p=1;p<=Math.max(1,Math.ceil(total/size));p++){const result=await P(rpc,p,size,x=>x);assert.equal(result.page,p);assert.equal(result.size,size);assert.equal(result.total,total);assert.deepEqual(result.rows,all.slice((p-1)*size,p*size));actual.push(...result.rows);}
  assert.deepEqual(actual,all);
  const before=calls.length,clamped=await P(rpc,999,size,x=>x);assert.equal(clamped.page,Math.max(1,Math.ceil(total/size)));assert.ok(calls.length-before<=4);
  const seed=await rpc(1),start=calls.length;assert.deepEqual((await P(rpc,1,size,x=>x,seed)).rows,all.slice(0,size));assert.ok(calls.length-start<=2);
 }
 await assert.rejects(()=>P(async p=>({page:p,total:p===1?12:13,rows:Array.from({length:5},(_,i)=>({id:p*5+i}))}),1,9,x=>x),{code:'invalid_response'});
 await assert.rejects(()=>P(async p=>({page:p,total:10,rows:Array.from({length:5},(_,i)=>({id:i}))}),1,9,x=>x),{code:'invalid_response'});
});
test('invitation code remains native password by default and compact actions preserve explicit reveal and service scope',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');const join=s.slice(s.indexOf('    #joinInvitation(body){'),s.indexOf('    async #loadOwnership'));
 assert.ok(join.includes("['inviteCode','password'"));assert.ok(join.includes("submit.textContent=this.#t('inviteAcceptShort')"));assert.ok(!join.includes("this.#p(body,this.#t('inviteJoinHelp')"));assert.ok(s.includes("summary.append(this.#info('inviteJoinHelp'))"));assert.ok(s.includes("revealed.remove();revealed=null;input.hidden=false"));assert.ok(s.includes("actions.prepend(access)"));assert.ok(s.includes("()=>void this.#treeOpenService(o,s,access)"));
});

test('organization heading groups count and labeled controls while breadcrumb omits duplicated metadata',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');
 const header=s.slice(s.indexOf('    #syncDesktopHeader(){'),s.indexOf('    parkPage(){')),v=s.slice(s.indexOf('    #spaces(body){'),s.indexOf('    #renderOrgPane('));
 assert.doesNotMatch(header,/collab-header-org-role/);assert.ok(header.includes('meta.append(org)'));assert.ok(header.includes('service.append(name)'));
 assert.ok(v.includes("this.#t('orgsAndInvitations')+(this.#loaded?"));assert.ok(v.includes("listToolbar.prepend(refresh)"));assert.ok(v.includes("this.#t(collapsed?'treeExpand':'treeCollapse'),'collab-list-toggle-label'"));
 assert.ok(v.includes("info.append(details)"));assert.doesNotMatch(v,/if\(!selected\)info.append\(details\)/);assert.ok(c.includes('.collab-list-heading .collab-list-toggle-label{display:inline'));assert.ok(c.includes('[data-page=collaboration] .nav-text{white-space:nowrap'));
});

test('adaptive pagination serializes exclusive reads and uses bounded identity-checked groups',async()=>{
 const {readAdminDisplayPage:P}=require('../../src/js/components/collaboration-account.js');
 const all=Array.from({length:49},(_,i)=>({id:i+1}));let busy=false;const batches=[];
 const group=async pages=>{assert.equal(busy,false,'overlapping exclusive client calls');busy=true;try{batches.push(pages);await Promise.resolve();return pages.map(n=>{const page=Math.min(n,10);return {page,total:49,rows:all.slice((page-1)*5,page*5)};});}finally{busy=false;}};
 const read=async n=>(await group([n]))[0];assert.deepEqual((await P(read,2,9,x=>x)).rows,all.slice(9,18));
 batches.length=0;assert.deepEqual((await P(read,2,9,x=>x,null,group)).rows,all.slice(9,18));assert.deepEqual(batches,[[2,3,4]]);
});
test('history and directory never overlap exclusive client calls; startup and service warm presentations remain scoped',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 const history=s.slice(s.indexOf('    async #loadHistory('),s.indexOf('    #closeHistoryMenu(')),directory=s.slice(s.indexOf('    async #loadInitialDirectory('),s.indexOf('    async #loadMembers('));
 assert.ok(history.includes('for(const k of order)'));assert.ok(history.includes('current();this.#historyPages.set(k,value)'));assert.doesNotMatch(history,/Promise\.all/);assert.doesNotMatch(directory,/Promise\.all/);
 assert.ok(s.includes('this.#historyPages.has(this.#historyKind)'));assert.ok(s.includes('this.#scheduleLandingCatalog()'));assert.ok(s.includes('cached?.account===account&&cached.org===org'));assert.ok(s.includes('performance.now()-cached.at<=12000'));
 assert.ok(s.includes('this.#materializeProfessionalAhead(key,w,ctx,values)'));assert.ok(s.includes('this.#workspace!==w||!this.#servicePaneCurrent()'));assert.ok(s.includes("this.#rememberServicePane(key,{scope,days,feed"));
});

test('early verified startup overlaps local storage and backup options precede remote receipt read only after journal checks',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),a=read('src/js/workspace-app.js'),s=read('src/js/components/collaboration-account.js');
 const init=a.slice(a.indexOf('    async init()'),a.indexOf('    async init()')+4500);assert.ok(init.indexOf('await ReleaseGuard.verifyData')<init.indexOf('if(!ReleaseGuard.failed)void this.ensureCollaborationPanel()?.prepare'));assert.ok(init.indexOf('if(!ReleaseGuard.failed)void this.ensureCollaborationPanel()?.prepare')<init.indexOf('await this.storage.initialize()'));
 const backup=s.slice(s.indexOf('    async #openBackup('),s.indexOf('    #stopAutomaticBackup('));assert.ok(backup.indexOf('SegmentedPublicationJournal.run')<backup.indexOf('if(this.#busy&&!this.#updateProfessionalPane())'));assert.ok(backup.indexOf('if(this.#busy&&!this.#updateProfessionalPane())')<backup.indexOf('await this.#loadReceiptPresentation()'));assert.ok(backup.includes('!b.v2Journal&&!b.v2JournalUnavailable'));
});

test('history selects the visible category before deferring other categories and batches physical tails under the RPC gate',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 const select=s.slice(s.indexOf('    async #selectOrgPane('),s.indexOf('    async #mutate(')),history=s.slice(s.indexOf('    async #loadHistory('),s.indexOf('    #closeHistoryMenu('));
 assert.ok(select.includes("if(key==='history'&&!this.#paneLoaded(key))await this.#loadHistory(org,this.#historyKind);"));
 assert.ok(history.includes("needed.map(k=>['collab_organization_history_page',{target_org:org.id,history_kind:k,requested_page:2}])"));
 assert.ok(history.includes('const value=tails.has(k)?await readAdminDisplayPage'));
 assert.ok(history.includes('current();this.#historyPages.set(k,value)'));
 assert.doesNotMatch(history,/Promise\.all/);
 assert.ok(s.includes("key==='history'&&this.#historyKind!==requestedHistory"));
});
test('idle warmup resumes on reconnect or visibility with bounded retry and prioritizes service destinations',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 const warm=s.slice(s.indexOf('    #scheduleWarm(){'),s.indexOf('    #paneLoaded(')),professional=s.slice(s.indexOf('    #scheduleProfessionalAhead(){'),s.indexOf('    #materializeProfessionalAhead('));
 assert.ok(s.includes("window.addEventListener('online',resumeWarm)"));
 assert.ok(s.includes("document.addEventListener('visibilitychange',resumeWarm)"));
 assert.ok(warm.includes('!this.#warmFailures.has(step)'));
 assert.ok(warm.includes('this.#warmFailures.add(step);this.#warmSteps.delete(step)'));
 assert.ok(warm.includes('this.#warmFailures.size?750:SPECULATION_IDLE_MS'));
 assert.ok(professional.indexOf('if(next)return;')<professional.indexOf("for(const key of ['activity','notifications','lots'])"));assert.ok(!professional.includes('for(const read of pages)'));
});

test('lot redesign retains one clinical form and original evidence workflow without fabricated data or automatic writes',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),c=fs.readFileSync(path.join(__dirname,'../../src/css/workspace.css'),'utf8');
 const editor=s.slice(s.indexOf('    #contributionEditor(body){'),s.indexOf('    async #readQueueStatus(')),lot=s.slice(s.indexOf('    #contributionView(body){'),s.indexOf('    #dateFormat(){'));
 assert.equal((editor.match(/ui\.form\(e\.raw\)/g)||[]).length,1);assert.ok(editor.includes('form.append(...panels)'));assert.ok(editor.includes('p.hidden=n!==e.step'));assert.ok(editor.includes('ui.project(ui.read(form))'));assert.ok(editor.includes('await ui.proof(payload,computed.entry)'));assert.ok(editor.includes("await this.#clinicalMutation('collab_write_evidenced_observation'"));assert.ok(editor.includes('save.disabled=!e.computed'));assert.ok(editor.includes("await this.#confirm('draftUnsaved')"));assert.ok(editor.includes('updateSummary()'));
 assert.ok(lot.includes('this.#contributions.length.toLocaleString(this.#lang)'));assert.ok(lot.includes('collab-lot-recovery-grid'));assert.ok(lot.includes("if(canRecover&&this.#queuePending"));assert.ok(lot.includes('this.#clinicalRequests.active'));assert.ok(lot.includes('this.#transferWrite.active'));assert.ok(lot.includes('this.#sessionRecovery.forAccount'));assert.ok(!lot.includes("this.#p(body,this.#t('empty')"));assert.ok(c.includes('.collab-lot-step-panel[hidden]{display:none!important}'));
});

test('step navigation leaves the complete clinical form serializable, correction reason remains outside observation fields and transfers are partitioned from verified rows',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),a=fs.readFileSync(path.join(__dirname,'../../src/js/workspace-app.js'),'utf8');
 const editor=s.slice(s.indexOf('    #contributionEditor(body){'),s.indexOf('    async #readQueueStatus(')),inbox=s.slice(s.indexOf('    #transferInboxView(body){'),s.indexOf('    async #openTransferPreview('));
 assert.ok(editor.includes("reason.removeAttribute('name')"));assert.ok(editor.includes('form.append(...panels)'));assert.ok(editor.includes('p.hidden=n!==e.step'));assert.ok(a.includes('Object.fromEntries(new FormData(form))'));assert.ok(editor.includes('e.raw={...e.raw,...ui.read(form)}'));assert.ok(editor.includes('go(5,true)'));assert.ok(editor.includes('e.computed=null;if(hadResult||resultBox.childNodes.length)resultBox.replaceChildren();save.disabled=true;queueSummary()'));
 assert.ok(inbox.includes('row.submitter===box.scope.accountId?sent:received'));assert.ok(inbox.includes('box.rows.filter'));assert.ok(inbox.includes('this.#readTransferInbox(row)'));assert.ok(inbox.includes('this.#loadTransferInbox(a)'));
});


test('landing catalog warms a bounded visible set sequentially, permits an aborted attempt to resume, and consumes only a scoped fresh result',()=>{
 const {nextLandingCatalog}=require('../../src/js/components/collaboration-account.js');
 const orgs=Array.from({length:5},(_,id)=>({id})),attempts=new Map();
 assert.equal(nextLandingCatalog(orgs,attempts),orgs[0]);attempts.set(orgs[0],{});
 assert.equal(nextLandingCatalog(orgs,attempts),orgs[1]);attempts.set(orgs[1],null);
 assert.equal(nextLandingCatalog(orgs,attempts),orgs[2]);attempts.delete(orgs[1]);
 assert.equal(nextLandingCatalog(orgs,attempts),orgs[1]);attempts.set(orgs[1],{});attempts.set(orgs[2],null);
 assert.equal(nextLandingCatalog(orgs,attempts),null);
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 const warm=s.slice(s.indexOf('    #scheduleLandingCatalog(){'),s.indexOf('    #scheduleWarm(){'));
 assert.ok(warm.includes('this.#landingCatalog===attempts'));assert.ok(warm.includes('this.#orgs.slice(0,3).includes(org)'));
 assert.ok(warm.includes('if(signal.aborted&&!completed&&this.#landingCatalog===attempts)attempts.delete(org)'));
 assert.ok(warm.includes("if(completed||signal.aborted||this.#landingCatalog===attempts&&this.#client.state.phase==='ready')this.#scheduleWarm()"));assert.doesNotMatch(warm,/Promise\.all/);
 assert.ok(s.includes('const cached=this.#landingCatalog.get(org);this.#landingCatalog=new Map()'));
 assert.ok(s.includes('cached?.account===account&&cached.org===org'));assert.ok(s.includes('performance.now()-cached.at<=12000'));
});


test('bounded pagination prepares all six-page tables, prioritizes neighbors for large tables and preserves the visible page while waiting',async()=>{
 const {paginationWarmOrder,NavigationReadAhead}=require('../../src/js/components/collaboration-account.js');
 assert.deepEqual(paginationWarmOrder(1,6),[2,3,4,5,6]);assert.deepEqual(paginationWarmOrder(3,6),[4,2,5,1,6]);assert.deepEqual(paginationWarmOrder(1,1000),[2,3,4,5]);assert.deepEqual(paginationWarmOrder(500,1000),[501,499,502,498]);assert.deepEqual(paginationWarmOrder(0,6),[]);
 let now=0;const cache=new NavigationReadAhead(()=>now,24),current=()=>true;for(let n=1;n<=18;n++)await cache.start('p'+n,current,()=>n);for(let n=1;n<=18;n++)assert.equal(await cache.find('p'+n,current),n);now=12001;assert.equal(cache.find('p1',current),null);for(let n=1;n<=25;n++)await cache.start('x'+n,current,()=>n);assert.equal(cache.find('x1',current),null);
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 assert.ok(s.includes('retainTable:!!prefetch'));assert.ok(s.includes('const table=!retainTable&&host?.isConnected?'));assert.ok(s.includes('this.#rememberNavigation(this.#invitationDisplayRequest(org,1,size),invitations)'));assert.ok(s.includes('this.#rememberNavigation(this.#historyDisplayRequest(org,k,1,size),value)'));assert.ok(s.includes('},SPECULATION_IDLE_MS);this.#paginationTimers.add(timer)'));
});


test('service pagination retains a matching speculative request and existing rows without bypassing fresh context',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 const rank=s.slice(s.indexOf('    #serviceActivityRanking('),s.indexOf('    #activityView(')),notes=s.slice(s.indexOf('    #notificationsView('),s.indexOf('    #updateProfessionalPane(')),lots=s.slice(s.indexOf('    #workspaceView('),s.indexOf('    #params(){'));
 assert.ok(rank.includes('navigationRequest:request(n)'));assert.ok(notes.includes('navigationRequest:request(after)'));assert.ok(notes.includes('warm(previous,-1);warm(next,1)'));assert.ok(lots.includes('navigationRequest:request()'));for(const block of [rank,notes,lots])assert.ok(block.includes('retainTable:true'));
 assert.ok(s.includes('if(!navigationRead||!navigationRequest||this.#aheadKey!==navigationRequest.key)this.#aheadAbort?.abort()'));
 for(const [from,to] of [['async #loadActivityRank(','#serviceActivityFilters('],['async #loadNotifications(','async #changeNotificationRead('],['async #reloadWorkspaceLots(','#workspaceView(']]){const body=s.slice(s.indexOf(from),s.indexOf(to,s.indexOf(from)));assert.ok(body.includes('await this.#freshContext()'));assert.ok(body.includes('prefetched'));}
});


test('selected member editor prepares only revision-scoped assignment pages and retains the matching read on navigation',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 const b=s.slice(s.indexOf('    #assignmentReadRequest('),s.indexOf('    #updateMemberDraft('));assert.ok(b.includes('this.#memberEditorCurrent(target)'));assert.ok(b.includes('canManageServiceAssignments('));assert.ok(b.includes('target.member.id,target.member.revision,page'));assert.ok(b.includes('safeIntegratedAssignmentRows(rows,target.member.revision)'));assert.ok(b.includes('this.#client.rpcReadGroup([[name,args]],{signal,leaseOnly:true})'));assert.ok(b.includes('target.batchPages.has(page)'));assert.ok(b.includes('body.isConnected'));assert.ok(b.includes('navigationRequest:this.#assignmentReadRequest(target,page)'));assert.ok(s.includes('if(canAssign)this.#scheduleAssignmentAhead(target,body)'));
});
test('unified MFA cancellation withdraws the secret immediately and restores setup on failed cleanup while the exclusive gate remains held',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');const b=s.slice(s.indexOf('    #cancelAccountEnrollment('),s.indexOf('    #paintAccountIdentity('));
 assert.ok(b.includes('void this.#run(async()=>'));assert.ok(b.includes('await this.#client.cancelEnrollment();this.#enrollment=null'));assert.ok(b.includes("this.#view='mfaSetup';throw e"));assert.ok(b.includes('this.#dialog=this.#pageDialog;this.#actionDialog.close();this.#actionDialog.replaceChildren()'));assert.ok(b.includes('if(close){const target=this.#accountReturn;this.#accountReturn=null'));assert.ok(b.includes('this.#cancelAccountEnrollment(true)'));
});
test('read-only lot navigation preserves scoped service presentations and the contribution summary updates existing DOM',()=>{
 const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes("this.#readButton(actions,'openLot',()=>this.#loadLot(lot),{loadingHost:area,serviceTab:true,retainTable:true})"));assert.ok(s.includes("this.#readButton(nav,'transferInbox',()=>this.#loadTransferInbox(),{loadingHost:body,serviceTab:true,retainTable:true})"));assert.ok(s.includes('const summaryRows=[]'));assert.ok(s.includes('if(row.description.textContent!==shown)'));assert.ok(s.includes('while(summaryRows.length>index)summaryRows.pop().node.remove()'));assert.ok(!s.includes('const updateSummary=()=>{summaryList.replaceChildren()'));
});


test('adaptive page uses one bounded group in range, clamps safely at the end and rejects inconsistent totals',async()=>{
 const {readAdminDisplayPage:P}=require('../../src/js/components/collaboration-account.js');
 for(const total of [0,1,5,6,7,8,9,10,11,17,19,21,49,101])for(const size of [7,8,9,10]){
  const all=Array.from({length:total},(_,i)=>({id:i+1})),groups=[];const read=async n=>{const page=Math.min(n,Math.max(1,Math.ceil(total/5)));return {page,total,rows:all.slice((page-1)*5,page*5)};};
  const group=async ns=>{assert.ok(ns.length>=1&&ns.length<=3);groups.push(ns);return Promise.all(ns.map(read));};
  for(const requested of [1,2,3,Math.max(1,Math.ceil(total/size)),100]){groups.length=0;const result=await P(read,requested,size,x=>x,null,group),actual=Math.min(requested,Math.max(1,Math.ceil(total/size)));assert.equal(result.page,actual);assert.deepEqual(result.rows,all.slice((actual-1)*size,actual*size));assert.ok(groups.length<=2);if(requested<=Math.max(1,Math.ceil(total/size)))assert.equal(groups.length,1);}
 }
 const inconsistent=async ns=>ns.map((n,i)=>{const total=i===0?20:21;return {page:n,total,rows:Array.from({length:5},(_,j)=>({id:(n-1)*5+j}))};});await assert.rejects(P(()=>{},1,10,x=>x,null,inconsistent),{code:'invalid_response'});
});


test('selected service initial context and lots share a bounded read, limited access remains independently checked',async()=>{
 const {readServiceOpening:O}=require('../../src/js/components/collaboration-account.js');const params={target_org:'o',target_service:'s'},calls=[];const ctx={permissions:{read_own:true}},rows=[{id:'lot'}];
 const client={rpcReadGroup:async reads=>{calls.push(reads);return [ctx,rows];},rpc:async(...args)=>{calls.push(args);return ctx;}};
 assert.deepEqual(await O(client,params,null,true),{context:ctx,lots:rows,hasLots:true});assert.equal(calls.length,1);assert.equal(calls[0][0][0],'collab_service_workspace_context');assert.equal(calls[0][1][0],'collab_list_shared_lots');assert.deepEqual(calls[0][1][1],{...params,after_id:null,page_size:25});
 calls.length=0;client.rpcReadGroup=async()=>{calls.push('denied');throw Object.assign(Error('denied'),{code:'forbidden'});};assert.deepEqual(await O(client,params,null,true),{context:ctx,lots:null,hasLots:false});assert.equal(calls.length,2);assert.equal(calls[1][0],'collab_service_workspace_context');
 calls.length=0;client.rpcReadGroup=async()=>{throw Object.assign(Error('offline'),{code:'network_unavailable'});};await assert.rejects(O(client,params,null,true),{code:'network_unavailable'});assert.equal(calls.length,0);assert.deepEqual(await O(client,params,null,false),{context:ctx,lots:null,hasLots:false});assert.equal(calls.length,1);
});
test('return from a read-only lot rechecks authorization before reusing the exact service presentation',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),b=s.slice(s.indexOf('const cached=!inLot?this.#servicePane(key)'),s.indexOf('// Each professional destination'));assert.ok(b.includes("if(inLot&&key!=='backup')"));assert.ok(b.indexOf('await this.#freshContext()')<b.indexOf('const prepared=this.#servicePane(key)'));assert.ok(b.includes('serviceTab:true'));assert.ok(b.includes("if(key==='backup')await this.#openBackup"));});


test('member activity initial aggregate and context use one group with context-only denial fallback',async()=>{
 const {readMemberActivityOpening:O}=require('../../src/js/components/collaboration-account.js'),params={target_org:'o',target_service:'s'},args={...params,page_offset:0,page_size:25},ctx={permissions:{read_own:true}},activity={eligible:1},calls=[];
 const client={rpcReadGroup:async reads=>{calls.push(reads);return [ctx,activity];},rpc:async(...read)=>{calls.push(read);return ctx;}};
 assert.deepEqual(await O(client,params,args),{context:ctx,activity,hasActivity:true});assert.deepEqual(calls,[[['collab_service_workspace_context',params],['collab_service_activity',args]]]);
 calls.length=0;client.rpcReadGroup=async()=>{calls.push('denied');throw Object.assign(Error('denied'),{code:'forbidden'});};assert.deepEqual(await O(client,params,args),{context:ctx,activity:null,hasActivity:false});assert.deepEqual(calls,['denied',['collab_service_workspace_context',params]]);
 calls.length=0;client.rpcReadGroup=async()=>{throw Object.assign(Error('offline'),{code:'network_unavailable'});};await assert.rejects(O(client,params,args),{code:'network_unavailable'});assert.equal(calls.length,0);
});
test('activity filter aggregate is grouped with its exact service context and rechecked before display',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),b=s.slice(s.indexOf('    async #loadActivityDetail('),s.indexOf('    async #loadActivityRank('));assert.ok(b.includes("rpcReadGroup([['collab_service_workspace_context',base],['collab_service_activity_detail',params]])"));assert.ok(b.indexOf('await this.#freshContext(context)')<b.indexOf('safeActivityDetail(raw'));assert.ok(b.indexOf('await this.#freshContext()')<b.indexOf('this.#assignActivityDetail'));assert.ok(b.includes('group!==sameGroup'));});


test('directory first pages batch independent tails, validate totals and avoid unnecessary requests',async()=>{
 const {completeDirectoryPages:read}=require('../../src/js/components/collaboration-account.js');const req=[['invitations',{requested_page:1}],['members',{requested_page:1}]],calls=[],parse=rows=>rows;
 for(const totals of [[0,1],[5,20],[12,20],[6,7]]){calls.length=0;const all=totals.map((n,i)=>Array.from({length:n},(_,j)=>({id:i*100+j}))),page=(i,p)=>({page:p,total:totals[i],rows:all[i].slice((p-1)*5,p*5)});const client={rpcReadGroup:async reads=>{calls.push(reads);return reads.map(([name,args])=>page(req.findIndex(r=>r[0]===name),args.requested_page));}};const pages=await read(client,req,[page(0,1),page(1,1)],9,[parse,parse]);assert.deepEqual(pages.map(p=>p.rows),all.map(rows=>rows.slice(0,9)));assert.equal(calls.length,totals.some(n=>n>5)?1:0);if(calls.length)assert.equal(calls[0].length,totals.filter(n=>n>5).length);}
 const seed={page:1,total:6,rows:Array.from({length:5},(_,id)=>({id}))};await assert.rejects(read({rpcReadGroup:async()=>[{page:2,total:7,rows:[{id:5},{id:6}]}]},[req[0]],[seed],9,[parse]),{code:'invalid_response'});
 const abort=new AbortController();abort.abort();await assert.rejects(read({rpcReadGroup:async()=>assert.fail('aborted read')},[req[0]],[seed],9,[parse],abort.signal),{name:'AbortError'});
});
test('visual summary frame coalesces bursts and ignores detached editor without delaying draft invalidation',()=>{const {frameCoalescer}=require('../../src/js/components/collaboration-account.js');const callbacks=[];let paints=0,active=true;const schedule=frameCoalescer(fn=>callbacks.push(fn),()=>paints++,()=>active);schedule();schedule();schedule();assert.equal(callbacks.length,1);assert.equal(paints,0);callbacks.shift()();assert.equal(paints,1);schedule();active=false;callbacks.shift()();assert.equal(paints,1);active=true;schedule();callbacks.shift()();assert.equal(paints,2);const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes('capture();invalidate();'));assert.ok(s.includes('e.computed=null;if(hadResult||resultBox.childNodes.length)resultBox.replaceChildren();save.disabled=true;queueSummary()'));assert.ok(s.includes('capture();invalidate();error.hidden=true;'));});


test('foreground organization navigation only joins the exact matching warm flight',()=>{const {matchingOrgWarm}=require('../../src/js/components/collaboration-account.js'),org={},other={},target={org,account:'a',step:'directory'};assert.equal(matchingOrgWarm(target,org,'a','members'),true);assert.equal(matchingOrgWarm(target,org,'a','ownership'),true);assert.equal(matchingOrgWarm(target,org,'a','activity'),false);assert.equal(matchingOrgWarm(target,other,'a','members'),false);assert.equal(matchingOrgWarm(target,org,'b','members'),false);assert.equal(matchingOrgWarm({org,account:'a',step:'history'},org,'a','history'),true);assert.equal(matchingOrgWarm(null,org,'a','members'),false);const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes('navigationRead:!!organizationWarm,organizationWarm'));assert.ok(s.includes('organizationWarm!==this.#warmTarget'));assert.ok(s.includes('this.#warmTarget=null;this.#scheduleWarm()'));});
test('local recovery status is settled without rejection and committed only after selected lot authorization and response validation',async()=>{const {settleLocalStatus}=require('../../src/js/components/collaboration-account.js');assert.deepEqual(await settleLocalStatus(()=>true),{ok:true,value:true});assert.deepEqual(await settleLocalStatus(async()=>false),{ok:true,value:false});assert.deepEqual(await settleLocalStatus(()=>{throw Error('storage unavailable');}),{ok:false});assert.deepEqual(await settleLocalStatus(async()=>{throw Error('storage unavailable');}),{ok:false});const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),b=s.slice(s.indexOf('    async #loadLot('),s.indexOf('    async #refreshConfirmedContribution(')),guard=s.slice(s.indexOf('    async #guardNewDurable('),s.indexOf('    async #'));assert.ok(b.indexOf('await this.#freshContext()')<b.indexOf('settleLocalStatus'));assert.ok(b.indexOf('settleLocalStatus')<b.indexOf('await this.#client.rpc'));assert.ok(b.indexOf('safeContributions')<b.indexOf('this.#lot=lot'));assert.ok(b.indexOf('this.#lot=lot')<b.indexOf('await Promise.all([this.#readDurableStatus'));assert.ok(s.includes('await this.#readDurableStatus(scope,lot);'));assert.ok(s.includes('await this.#readQueueStatus(scope,lot);'));});


test('backup paints only an authorized locked shell while checking recovery journal',()=>{const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),open=s.slice(s.indexOf('    async #openBackup('),s.indexOf('    #stopAutomaticBackup(')),view=s.slice(s.indexOf('    #backupView('),s.indexOf('    #serviceReadRequest('));assert.ok(open.indexOf("this.#backupAllowed(ctx,'restore')")<open.indexOf('b.journalChecking=true'));assert.ok(open.indexOf('b.journalChecking=true')<open.indexOf('SegmentedPublicationJournal.run'));assert.ok(open.includes('finally{if(this.#backupCurrent(b))b.journalChecking=false;}'));assert.ok(view.indexOf('if(b.journalChecking){this.#localLoading(body);return;}')<view.indexOf('if(b.pending)'));assert.ok(open.includes('b.v2JournalUnavailable=true'));});
test('professional read-ahead prioritizes nearest visible table page before other service tabs',()=>{const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),b=s.slice(s.indexOf('    #scheduleProfessionalAhead(){'),s.indexOf('    #materializeProfessionalAhead('));assert.ok(b.indexOf('const next=pages.shift();if(next&&current())await this.#warmScheduledNavigation')>=0);assert.ok(b.indexOf('const next=pages.shift()')<b.indexOf("for(const key of ['activity','notifications','lots'])"));assert.ok(b.includes('if(next)return;'));assert.ok(!b.includes('for(const read of pages)'));});


test('landing organization click joins only the matching account and organization warm flight',()=>{const {matchingLandingWarm:M}=require('../../src/js/components/collaboration-account.js'),org={},other={},target={org,account:'a',step:'landing'};assert.equal(M(target,org,'a'),true);assert.equal(M(target,other,'a'),false);assert.equal(M(target,org,'b'),false);assert.equal(M({...target,step:'directory'},org,'a'),false);assert.equal(M(null,org,'a'),false);const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.ok(s.includes('navigationRead:!!landingWarm,landingWarm'));assert.ok(s.includes('if(!keepLanding&&(!organizationWarm'));assert.ok(s.includes("this.#warmTarget={org,account,step:'landing'}"));});
test('service catalog read-ahead is scoped to all valid organization roles, while other admin reads retain their role guard',()=>{const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),a=s.slice(s.indexOf('    #adminRequest('),s.indexOf('    #rememberNavigation(')),c=s.slice(s.indexOf('    #catalogPageRequest('),s.indexOf('    #restoreNumberedLayout('));assert.ok(a.includes("['owner','admin'].includes(org.role)"));assert.ok(c.includes("['owner','admin','member'].includes(org.role)"));assert.ok(c.includes("name='collab_service_catalog_page'"));assert.ok(c.includes('this.#client.state.accountId===account'));assert.ok(c.includes('this.#org===org'));assert.ok(c.includes('!this.#lot'));assert.ok(s.includes('serviceTab:serviceMode,navigationRead:true,navigationRequest:request()'));});


test('organization activity cursor read-ahead uses exact account role catalog period and cursor, with independent RPC authorization',()=>{const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),req=s.slice(s.indexOf('    #organizationActivityRequest('),s.indexOf('    async #loadOrganizationActivity(')),load=s.slice(s.indexOf('    async #loadOrganizationActivity('),s.indexOf('    #activityStatusBar('));assert.ok(req.includes("['owner','admin'].includes(org.role)"));assert.ok(req.includes('this.#services===catalog'));assert.ok(req.includes('this.#client.state.accountId===account'));assert.ok(req.includes('after_id:after'));assert.ok(req.includes('activityBounds(period.from,period.to)'));assert.ok(req.includes('safeOrganizationOverview(raw,params,account,page)'));assert.ok(load.includes('await this.#readNavigation(this.#organizationActivityRequest(org,period,after))'));assert.ok(load.includes("if(!current())throw coded('forbidden')"));assert.ok(s.includes('this.#orgActivity===a&&this.#canSpeculate()'));});
test('notification period-only filter reuses immediate scoped context but retains final verification and never reuses it after a write',()=>{const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),load=s.slice(s.indexOf('    async #loadNotifications('),s.indexOf('    async #changeNotificationRead(')),pref=s.slice(s.indexOf('    async #changeNotificationPreference('),s.indexOf('    #notificationsView('));assert.ok(load.includes('verified?.scope===scope&&verified.context===this.#workspaceContext'));assert.ok(load.includes('const latest=prefetched?ctx:await this.#freshContext()'));assert.ok(pref.includes('wanted,[null],1,{scope,context:ctx}'));assert.ok(pref.indexOf('wanted,[null],1,{scope,context:ctx}')<pref.indexOf('collab_set_service_notification_preference'));assert.ok(pref.includes('await this.#loadNotifications(days??n.days,null,wanted);'));});


test('a fresh filtered member directory probes one physical page and fetches only necessary validated tails',async()=>{
 const {readAdminDisplayPage:P}=require('../../src/js/components/collaboration-account.js');
 for(const total of [0,1,5,6,10,11,49])for(const size of [7,8,9,10]){
  const rows=Array.from({length:total},(_,i)=>({id:i+1})),groups=[];
  const group=async pages=>{groups.push(pages);return pages.map(n=>{const page=Math.min(n,Math.max(1,Math.ceil(total/5)));return {page,total,rows:rows.slice((page-1)*5,page*5)};});};
  const result=await P(async n=>(await group([n]))[0],1,size,x=>x,null,group,true);
  assert.deepEqual(result,{page:1,total,size,rows:rows.slice(0,size)});
  assert.deepEqual(groups,total<=5?[[1]]:[[1],[2]]);
 }
 const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 assert.ok(s.includes("const probeFirst=page===1&&reference.rpc[0]==='collab_member_management_page'&&filters?.org===org.id"));
 await assert.rejects(P(async()=>({page:1,total:9,rows:Array.from({length:5},(_,i)=>({id:i}))}),1,9,x=>x,null,async()=>[{page:2,total:8,rows:[{id:5},{id:6},{id:7}]}],true),{code:'invalid_response'});
});


test('paged service selectors use the shared foreground gate and update only their own form surface',()=>{const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),p=s.slice(s.indexOf('    #pagedServicePicker('),s.indexOf('    #memberSection('));assert.ok(p.includes('await this.#run(async()=>'));assert.ok(p.includes('await this.#readNavigation(request)'));assert.ok(p.includes('localSurface:()=>current()&&field.isConnected'));assert.ok(p.includes('this.#org===org'));assert.ok(p.includes('this.#client.state.accountId===account'));assert.ok(p.includes('this.#warmNavigation(this.#catalogPageRequest(org,page.page+delta))'));assert.ok(p.includes('dataset.pickerDirection'));assert.doesNotMatch(p,/this\.#client\.rpc\(/);assert.ok(s.includes('localSurface&&!this.#message&&localSurface()'));});
test('member activity anticipates catalog metadata while transfer detail closes without rebuilding the list',()=>{const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8'),m=s.slice(s.indexOf('    #memberActivityView('),s.indexOf('    #organizationActivityRequest(')),v=s.slice(s.indexOf('    #transferInboxView('),s.indexOf('    async #openTransferPreview('));assert.equal(m.split('ADMIN_PAGE_SIZE,false,p=>this.#catalogPageRequest(org,p)').length,3);assert.ok(v.includes('box.detail=null;this.#hideInfo();dialog.close();dialog.remove()'));assert.ok(v.includes('this.#transferInbox!==box||box.detail?.row!==row'));assert.ok(v.includes('focus({preventScroll:true})'));});


test('background navigation is lease-only and secondary histories wait for the visible category',()=>{
 const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 const warm=s.slice(s.indexOf('    #scheduleWarm(){'),s.indexOf('    #paneLoaded(')),ahead=s.slice(s.indexOf('    #warmNavigation('),s.indexOf('    async #warmScheduledNavigation('));
 assert.ok(warm.includes("if(!this.#client.canReadAhead)return;"));
 assert.ok(warm.includes("!this.#warmSteps.has('history')&&this.#orgPane==='history'&&this.#historyPages.has(this.#historyKind)"));
 assert.ok(warm.includes("(this.#orgPane!=='history'||!this.#historyPages.has(this.#historyKind)))return;"));
 assert.ok(ahead.includes('!this.#client.canReadAhead'));
 assert.ok(s.includes('rpcReadGroup(pages.map(n=>requestAt(n).rpc),{signal,leaseOnly:!!signal})'));
 assert.ok(s.includes('read:signal=>this.#client.rpcReadGroup(reads,{signal,leaseOnly:!!signal})'));
});

test('R0.178 foreground bounds matching speculation and landing never starts mixed quota verification',()=>{
 const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 const run=s.slice(s.indexOf('    async #run(fn,'),s.indexOf('    async #afterAuth()')),landing=s.slice(s.indexOf('    #scheduleLandingCatalog(){'),s.indexOf('    #scheduleWarm(){'));
 assert.ok(run.includes('boundSpeculation([this.#warmAbort,this.#aheadAbort])'));assert.ok(run.includes('finally{releaseGrace();}'));
 assert.ok(landing.includes('!this.#client.canReadAhead'));assert.ok(landing.includes("['owner','admin'].includes(org.role)"));assert.ok(landing.includes('leaseOnly:true'));assert.ok(!landing.includes('collab_my_quota_summary'));
 assert.ok(s.includes('SPECULATION_CLICK_GRACE_MS=600'));assert.ok(s.includes("connection?.effectiveType!=='3g'"));
});
test('R0.178 receipt presentation groups only ordinary reads after recovery check and confirmed writes remain locked during refresh',()=>{
 const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 const receipts=s.slice(s.indexOf('    async #readRestoreReceipts('),s.indexOf('    #finishBackupReceipt(')),refresh=s.slice(s.indexOf('    async #refreshConfirmedContribution('),s.indexOf('    #newEditor('));
 assert.ok(receipts.includes("if(exact){"));assert.ok(receipts.includes("raw=await this.#client.rpc('collab_service_restore_receipts',params)"));
 assert.ok(receipts.includes("['collab_service_workspace_context',base],['collab_service_restore_receipts',params]"));assert.ok(receipts.indexOf('ctx=await this.#freshContext(context)')<receipts.indexOf('safeRestoreReceiptRows(raw'));
 assert.ok(refresh.indexOf('this.#lotRefreshPending=true')<refresh.indexOf("this.#notify(success,'success')"));assert.ok(refresh.indexOf("this.#notify(success,'success')")<refresh.indexOf('confirmedWriteRefresh('));
 assert.ok(s.includes("this.#t(this.#busy?'writeRefreshing':'writeRefresh')"));
});

test('Fenton progress retains its cancel action through transient notices, and scope cleanup removes it',()=>{
    const {NoticeQueue}=require('../../src/js/workspace-bootstrap.js');
    let now=1000,cancelled=0;const q=new NoticeQueue(()=>now);
    const id=q.push('Calcul en cours',{scope:'fenton-progress',actionLabel:'Annuler',onAction:()=>cancelled++});
    for(let i=0;i<5;i++)q.push('Info '+i);
    assert.equal(q.live().length,3);assert.ok(q.live().some(n=>n.id===id));
    now+=60000;assert.equal(q.live().length,1);assert.equal(q.live()[0].actionLabel,'Annuler');
    q.live()[0].onAction();assert.equal(cancelled,1);q.clear('fenton-progress');assert.equal(q.live().length,0);
});
test('Fenton cancellation aborts the current controller only and clears progress',()=>{
    const {WorkspaceApp}=require('../../src/js/workspace-app.js');
    const saved=globalThis.ZScoreNotices,events=[];
    try{
        globalThis.ZScoreNotices={push:(m,o)=>events.push(o),clear:s=>events.push(s)};
        const app=Object.create(WorkspaceApp.prototype);app.t=k=>k;app.toast=k=>events.push(k);
        const first=new AbortController();app.fentonAbortController=first;app.setFentonBusy('single',true,first);
        const old=events.at(-1);const second=new AbortController();app.fentonAbortController=second;app.setFentonBusy('batch',true,second);
        old.onAction();assert.equal(second.signal.aborted,false);assert.equal(first.signal.aborted,false);
        events.at(-1).onAction();assert.equal(second.signal.aborted,true);assert.equal(events.at(-1),'fentonCancelledNotice');
    }finally{if(saved===undefined)delete globalThis.ZScoreNotices;else globalThis.ZScoreNotices=saved;}
});
