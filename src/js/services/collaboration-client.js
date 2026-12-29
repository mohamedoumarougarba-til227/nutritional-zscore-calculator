'use strict';
(()=>{
// Transport adapter for the official Supabase JS SDK. Not loaded by the public UI until
// the SDK bundle, its provenance, Auth configuration and browser tests are qualified.
// Normal browser sessions may use dedicated SDK token storage. Recovery sessions remain ephemeral.
// No password, OTP, clinical data or service-role key is written to that storage.
const ZSCORE_COLLAB_URL='https://gvzblriartwetmjbrmid.supabase.co';
// Independent kill-switch for collaborative Fenton 2025 (separate from individual FentonClient.PUBLIC_ENABLED).
// Activated in R0.193 G3 after owner authorization and verified application of migration #54 on Supabase.
const COLLAB_FENTON_ENABLED=true;
const COLLAB_AUTH_STORAGE_KEY='zscore-collab-auth-v1';
const COLLAB_AUTH_KEYS=Object.freeze([COLLAB_AUTH_STORAGE_KEY,COLLAB_AUTH_STORAGE_KEY+'-code-verifier',COLLAB_AUTH_STORAGE_KEY+'-user']);
function scopedAuthStorage(backing){
    let active=true,failed=false;const memory=new Map();
    const allowed=key=>COLLAB_AUTH_KEYS.includes(key);
    const read=key=>{if(!active||!allowed(key))return null;if(!failed)try{return backing.getItem(key);}catch{failed=true;}return memory.get(key)??null;};
    const write=(key,value)=>{if(!active||!allowed(key))return;memory.set(key,value);if(!failed)try{backing.setItem(key,value);}catch{failed=true;}};
    const remove=key=>{if(!active||!allowed(key))return;memory.delete(key);try{backing.removeItem(key);}catch{failed=true;}};
    return {adapter:{getItem:read,setItem:write,removeItem:remove},close(preserve=false){if(!preserve)for(const key of COLLAB_AUTH_KEYS)remove(key);active=false;memory.clear();},resume(){active=true;failed=false;}};
}
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const safeText=(v,max)=>typeof v==='string'&&v.length<=max&&v.trim().length>0;
const emailValue=v=>typeof v==='string'&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const passwordValue=(v,min=8)=>typeof v==='string'&&v.length>=min&&v.length<=128;
const otpValue=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const emailOtpValue=v=>typeof v==='string'&&/^[0-9]{6,10}$/.test(v);
const fail=code=>Object.assign(new Error(code),{code});
const authError=e=>{
    const code=e?.code;
    if(['over_email_send_rate_limit','over_request_rate_limit','too_many_requests'].includes(code)||e?.status===429)return fail('rate_limited');
    if(['invalid_credentials','email_not_confirmed','otp_expired','mfa_verification_failed','weak_password','reauthentication_needed','reauthentication_not_valid'].includes(code))return fail(code);
    if(e?.name==='AuthRetryableFetchError'||e?.status===0)return fail('network_unavailable');
    return fail('authentication_failed');
};
const rpcError=e=>{
    if(e?.code==='42501')return fail(e?.message==='fenton_shared_unsupported'?'fenton_shared_unsupported':'forbidden');
    if(e?.code==='23514'&&e?.message==='fenton_evidence_required')return fail('fenton_evidence_required');
    if(e?.code==='22023')return fail('invalid_input');
    if(e?.code==='23505')return fail('request_conflict');
    if(e?.code==='40001')return fail('revision_conflict');
    if(e?.code==='54000')return fail('quota_or_rate_limit');
    return fail('request_failed');
};
const assert=(v,code='invalid_input')=>{if(!v)throw fail(code);};
const rpcFields=Object.freeze({
    collab_list_my_organizations:{after_id:'uuid?',page_size:'page100'},
    collab_list_my_services:{target_org:'uuid',after_id:'uuid?',page_size:'page100'},
    collab_create_organization:{org_name:'text150',profile_name:'text100',request_key:'uuid'},
    collab_create_service:{target_org:'uuid',service_name:'text150',request_key:'uuid'},
    collab_create_service_described:{target_org:'uuid',service_name:'text150',description_text:'optionalText500',request_key:'uuid'},
    collab_edit_service_metadata:{target_org:'uuid',target_service:'uuid',new_name:'text150',description_text:'optionalText500',expected_name:'text150',expected_description:'optionalText500'},
    collab_rename_organization:{target_org:'uuid',new_name:'text150',expected_name:'text150'},
    collab_service_catalog:{target_org:'uuid',after_id:'uuid?',page_size:'page100'},
    collab_service_catalog_page:{target_org:'uuid',requested_page:'page2147483647'},
    collab_set_service_archive:{target_org:'uuid',target_service:'uuid',archived:'boolean',expected_archived:'boolean'},
    collab_member_assignment_page:{target_org:'uuid',target_user:'uuid',requested_page:'page2147483647'},
    collab_member_edit_assignment_page_v2:{target_org:'uuid',target_user:'uuid',requested_page:'page2147483647'},
    collab_member_edit_assignment_page:{target_org:'uuid',target_user:'uuid',requested_page:'page2147483647'},
    collab_organization_history_page:{target_org:'uuid',history_kind:'historyKind',requested_page:'page2147483647'},
    collab_apply_member_edit_v2:{target_org:'uuid',target_user:'uuid',expected_org_revision:'positiveRevision',org_change:'orgDraft?',changes:'draftAssignments',clinical_changes:'clinicalDraftChanges',assignment_reason:'text500?',request_key:'uuid'},
    collab_apply_member_edit:{target_org:'uuid',target_user:'uuid',expected_org_revision:'positiveRevision',org_change:'orgDraft?',changes:'draftAssignments',assignment_reason:'text500?',request_key:'uuid'},
    collab_change_service_members_batch:{target_org:'uuid',target_user:'uuid',changes:'assignmentChanges',reason:'text500',request_key:'uuid'},
    collab_change_service_members_management_batch:{target_org:'uuid',target_user:'uuid',changes:'managementAssignmentChanges',reason:'text500',request_key:'uuid'},
    collab_my_display_name:{},
    collab_update_my_display_name:{new_name:'text100'},
    collab_decline_invitation:{invitation_id:'uuid'},
    collab_filtered_member_page:{target_org:'uuid',requested_page:'page2147483647',search_text:'optionalText254',filter_role:'directoryRole?',filter_status:'status?',filter_service:'uuid?'},
    collab_member_management_page:{target_org:'uuid',requested_page:'page2147483647',search_text:'optionalText254',filter_role:'directoryRole?',filter_status:'status?',filter_service:'uuid?'},
    collab_create_invitation:{target_org:'uuid',target_service:'uuid?',recipient:'email',requested_org_role:'orgRole',requested_service_role:'serviceRole?',digest_hex:'hex',request_key:'uuid'},
    collab_accept_invitation:{invitation_id:'uuid',token_hex:'hex',profile_name:'text100'},
    collab_revoke_invitation:{target_org:'uuid',invitation_id:'uuid'},
    collab_list_invitations:{target_org:'uuid',after_id:'uuid?',page_size:'page100'},
    collab_change_org_member:{target_org:'uuid',target_user:'uuid',new_role:'orgRole',new_status:'status',expected_revision:'revision',reason:'text500',request_key:'uuid'},
    collab_restore_org_member:{target_org:'uuid',target_user:'uuid',new_role:'orgRole',new_status:'restoreStatus',expected_revision:'revision',reason:'text500',request_key:'uuid'},
    collab_change_service_member:{target_org:'uuid',target_service:'uuid',target_user:'uuid',new_role:'serviceRole',new_status:'status',expected_revision:'revision',reason:'text500',request_key:'uuid'},
    collab_list_members:{target_org:'uuid',target_service:'uuid?',after_user:'uuid?',page_size:'page100'},
    collab_list_service_roster:{target_org:'uuid',target_service:'uuid',after_user:'uuid?',page_size:'page100'},
    collab_offer_ownership:{target_org:'uuid',target_user:'uuid',owner_revision:'revision',target_revision:'revision',request_key:'uuid'},
    collab_ownership_offer_context:{target_org:'uuid',target_user:'uuid'},
    collab_resolve_ownership:{offer_id:'uuid',decision:'decision'},
    collab_list_ownership_offers:{target_org:'uuid',page_size:'page50'},
    collab_set_clinical_authorization_checked:{target_org:'uuid',target_service:'uuid',target_user:'uuid',permissions:'permissions',expected_revision:'revision',expected_org_revision:'revision',expected_service_revision:'revision',reason:'text500',request_key:'uuid'},
    collab_clinical_authorization_context:{target_org:'uuid',target_service:'uuid',target_user:'uuid'},
    collab_clinical_capabilities:{target_org:'uuid',target_service:'uuid'},
    collab_service_workspace_context:{target_org:'uuid',target_service:'uuid'},
    collab_list_shared_lots:{target_org:'uuid',target_service:'uuid',after_id:'uuid?',page_size:'page100'},
    collab_create_shared_lot:{target_org:'uuid',target_service:'uuid',lot_name:'text150',request_key:'uuid'},
    collab_create_shared_contribution:{target_org:'uuid',target_service:'uuid',target_lot:'uuid',subject_key:'uuid',visit_key:'uuid',observation:'observation',request_key:'uuid'},
    collab_change_shared_contribution:{target_org:'uuid',target_service:'uuid',target_contribution:'uuid',operation:'contributionAction',expected_revision:'positiveRevision',new_observation:'observation?',reason:'text500?',request_key:'uuid'},
    collab_change_shared_contribution_in_lot:{target_org:'uuid',target_service:'uuid',target_lot:'uuid',target_contribution:'uuid',operation:'contributionAction',expected_revision:'positiveRevision',new_observation:'observation?',reason:'text500?',request_key:'uuid'},
    collab_list_shared_contributions:{target_org:'uuid',target_service:'uuid',target_lot:'uuid',after_id:'uuid?',page_size:'page50'},
    collab_list_shared_contribution_history:{target_org:'uuid',target_service:'uuid',target_contribution:'uuid',after_revision:'revision',page_size:'page50'},
    collab_submit_personal_transfer:{target_org:'uuid',target_service:'uuid',target_lot:'uuid',items:'transferItems',request_key:'uuid'},
    collab_list_personal_transfers:{target_org:'uuid',target_service:'uuid',target_lot:'uuid',after_id:'uuid?',page_size:'page50'},
    collab_read_personal_transfer:{target_org:'uuid',target_service:'uuid',target_lot:'uuid',target_transfer:'uuid'},
    collab_review_personal_transfer:{target_org:'uuid',target_service:'uuid',target_lot:'uuid',target_transfer:'uuid',accepted_ordinals:'transferOrdinals',reason:'text500',request_key:'uuid'},
    collab_personal_transfer_receipt:{target_org:'uuid',target_service:'uuid',target_lot:'uuid',target_transfer:'uuid'},
    collab_write_evidenced_observation:{target_org:'uuid',target_service:'uuid',target_lot:'uuid',target_contribution:'uuid?',subject_key:'uuid?',visit_key:'uuid?',observation:'observation',expected_revision:'revision',reason:'text500?',evidence_text:'evidenceText',evidence_digest:'hex',request_key:'uuid'},
    collab_read_scientific_evidence:{target_org:'uuid',target_service:'uuid',target_lot:'uuid',target_contribution:'uuid',target_revision:'positiveRevision'},
    collab_write_fenton_observation:{target_org:'uuid',target_service:'uuid',target_lot:'uuid',target_contribution:'uuid?',subject_key:'uuid?',visit_key:'uuid?',observation:'fentonObservation',expected_revision:'revision',reason:'text500?',fenton_result:'fentonResult',request_key:'uuid'},
    collab_read_fenton_result:{target_org:'uuid',target_service:'uuid',target_lot:'uuid',target_contribution:'uuid',target_revision:'positiveRevision'},
    collab_export_fenton_lot_results:{target_org:'uuid',target_service:'uuid',target_lot:'uuid'},
    collab_create_service_backup:{target_org:'uuid',target_service:'uuid'},
    collab_inspect_service_backup:{target_org:'uuid',target_service:'uuid',ciphertext:'backupCipher',mac:'hex'},
    collab_restore_service_backup:{target_org:'uuid',target_service:'uuid',ciphertext:'backupCipher',mac:'hex',expected_plan_digest:'hex',safety_backup_id:'uuid',request_key:'uuid'},
    collab_service_restore_receipts:{target_org:'uuid',target_service:'uuid',target_request:'uuid?',after_request:'uuid?',page_size:'page50'},
    collab_begin_segmented_service_export:{target_org:'uuid',target_service:'uuid',request_key:'uuid'},
    collab_next_segmented_service_export:{target_org:'uuid',target_service:'uuid',target_backup:'uuid',expected_sequence:'positiveRevision',previous_digest:'hex'},
    collab_cancel_segmented_service_export:{target_org:'uuid',target_service:'uuid',target_backup:'uuid'},
    collab_inspect_segmented_service_frame:{target_org:'uuid',target_service:'uuid',envelope:'serviceSegment'},
    collab_begin_segmented_service_restore:{target_org:'uuid',target_service:'uuid',request_key:'uuid',envelope:'serviceSegment'},
    collab_append_segmented_service_restore:{target_org:'uuid',target_service:'uuid',target_session:'uuid',envelope:'serviceSegment'},
    collab_confirm_segmented_service_restore:{target_org:'uuid',target_service:'uuid',target_session:'uuid',manifest_digest:'hex'},
    collab_cancel_segmented_service_restore:{target_org:'uuid',target_service:'uuid',target_session:'uuid'},
    collab_begin_segmented_restore_plan:{target_org:'uuid',target_service:'uuid',target_session:'uuid',request_key:'uuid'},
    collab_next_segmented_restore_plan:{target_org:'uuid',target_service:'uuid',target_session:'uuid',target_plan:'uuid',expected_step:'positiveRevision',previous_digest:'hex'},
    collab_publish_segmented_restore:{target_org:'uuid',target_service:'uuid',target_session:'uuid',target_plan:'uuid',expected_digest:'hex',target_safety_session:'uuid',target_safety_plan:'uuid',expected_safety_digest:'hex',request_key:'uuid'},
    collab_segmented_restore_terminal:{target_org:'uuid',target_service:'uuid',target_session:'uuid',target_plan:'uuid',expected_digest:'hex',target_safety_session:'uuid',target_safety_plan:'uuid',expected_safety_digest:'hex',request_key:'uuid',abandon:'boolean'},
    collab_segmented_restore_publication_receipt:{target_org:'uuid',target_service:'uuid',request_key:'uuid'},
    collab_segmented_restore_publication_available:{target_org:'uuid',target_service:'uuid'},
    collab_service_activity_detail:{target_org:'uuid',target_service:'uuid',from_date:'isoDate',to_date:'isoDate',target_lot:'uuid?',target_member:'uuid?',current_status:'activityStatus?',event_action:'activityAction?'},
    collab_service_activity:{target_org:'uuid',target_service:'uuid',from_date:'isoDate',to_date:'isoDate',page_offset:'activityOffset',page_size:'page50'},
    collab_service_notification_feed:{target_org:'uuid',target_service:'uuid',from_date:'isoDate',page_size:'page50'},
    collab_service_notification_page:{target_org:'uuid',target_service:'uuid',from_date:'isoDate',page_size:'page50',after_kind:'notificationKind?',after_object:'uuid?',after_revision:'positiveRevision?'},
    collab_service_notification_range:{target_org:'uuid',target_service:'uuid',from_date:'isoDate',to_date:'isoDate',page_size:'page50',after_kind:'notificationKind?',after_object:'uuid?',after_revision:'positiveRevision?'},
    collab_set_service_notification_read:{target_org:'uuid',target_service:'uuid',event_kind:'notificationKind',event_object:'uuid',event_revision:'positiveRevision',mark_read:'boolean'},
    collab_set_service_notification_preference:{target_org:'uuid',target_service:'uuid',only_unread:'boolean'},
    collab_my_pending_invitation_count:{},
    collab_my_pending_invitation_details:{after_id:'uuid?',page_size:'page25'},
    collab_member_directory:{target_org:'uuid',after_user:'uuid?',page_size:'page25'},
    collab_member_directory_page:{target_org:'uuid',requested_page:'page2147483647'},
    collab_invitation_numbered_page:{target_org:'uuid',requested_page:'page2147483647',history:'boolean'},
    collab_invitation_recent_history_page:{target_org:'uuid',requested_page:'page2147483647'},
    collab_find_ownership_candidate:{target_org:'uuid',recipient:'email'},
    collab_platform_is_admin:{},
    collab_organization_management_overview:{target_org:'uuid',from_date:'isoDate',to_date:'isoDate',after_id:'uuid?',page_size:'page50'},
    collab_platform_management_overview:{},
    collab_platform_set_quota:{target:'uuid',org_limit:'quota?',service_limit:'quota?',expected_revision:'revision',reason:'text500',request_key:'uuid'},
    collab_platform_list_accounts:{after_user:'uuid?',page_size:'page100'},
    collab_my_quota_summary:{target_org:'uuid?'}
});
const permissionsKeys=['read_own','read_all','contribute','review','export','restore'];
const observationNumbers=['ageYears','ageMonths','ageDays','ageTotalMonths','postmenstrualDays','gestationalAgeWeeks','gestationalAgeDays','weight','height','muac','headCircumference','tricepsSkinfold','subscapularSkinfold'];
const observationFlags=['cannotDrink','vomitsEverything','convulsions','lethargy','acuteProblem','breastfeeding','feedingDifficulty','recentWeightLoss','poorWeightGain','medicalSocialProblem','mixedMalnutrition','prematureOrLowBirthWeight','maternalRisk','maternalDanger','previousSevereWasting','moderateRelapse','notRecovering','comorbidity','highRiskContext'];
const observationEnums={growthProfile:['who','us','intergrowth'],ageMode:['dates','days','months','totalMonths','pma'],gender:['M','F'],position:['','L','H'],oedema:['','n','y'],appetite:['','good','poor'],oedemaGrade:['','1','2','3'],furtherAssessment:['','n','y','cleared'],careProtocol:['','who2023','niger2023','niger2025']};
const validISODate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v&&v.slice(0,4)!=='0000';
function fentonObservationShape(v){
    if(!v||typeof v!=='object'||Array.isArray(v)||v.schemaVersion!==1)return false;
    if(!['fenton-growth','fenton-birthsize'].includes(v.growthProfile)||v.ageMode!=='pma'||!validISODate(v.measurementDate)||!['M','F'].includes(v.gender)||!['','L'].includes(v.position)||!['','n'].includes(v.oedema))return false;
    if(!Number.isSafeInteger(v.postmenstrualDays)||v.postmenstrualDays<154||v.postmenstrualDays>350)return false;
    const allowed=new Set(['schemaVersion','growthProfile','ageMode','measurementDate','gender','position','oedema','postmenstrualDays','gestationalAgeWeeks','gestationalAgeDays','weight','height','headCircumference']);
    let hasMeasure=false;
    for(const [k,x] of Object.entries(v)){
        if(!allowed.has(k))return false;
        if(k==='weight'){if(typeof x!=='number'||!Number.isFinite(x)||x<100||x>15000)return false;hasMeasure=true;}
        else if(k==='height'){if(typeof x!=='number'||!Number.isFinite(x)||x<15||x>100)return false;hasMeasure=true;}
        else if(k==='headCircumference'){if(typeof x!=='number'||!Number.isFinite(x)||x<10||x>70)return false;hasMeasure=true;}
        else if(k==='gestationalAgeWeeks'||k==='gestationalAgeDays'){if(!Number.isSafeInteger(x)||x<0)return false;}
    }
    return hasMeasure;
}
function fentonResultShape(p){
    if(!p||typeof p!=='object'||Array.isArray(p))return false;
    if(p.referenceFamily!=='FENTON2025'||p.source!=='fenton-official-api'||p.recalculateLocally!==false||p.nutrition!==null)return false;
    if(p.referenceVersion!==undefined&&p.referenceVersion!=='Fenton 2025')return false;
    if(p.verification!==undefined&&p.verification!=='client_unverified')return false;
    if(!['growth','birthsize'].includes(p.fentonMode)||!['complete','out_of_range','offline','uncertain','failed'].includes(p.status))return false;
    if(typeof p.apiVersion!=='string'||!/^\d{1,3}(?:\.\d{1,4}){1,4}$/.test(p.apiVersion))return false;
    if(!Number.isSafeInteger(p.gaDays)||p.gaDays<154||p.gaDays>350)return false;
    if(!p.indicators||typeof p.indicators!=='object'||Array.isArray(p.indicators))return false;
    for(const k of Object.keys(p.indicators)){
        if(!['wfa','hcfa','lhfa'].includes(k))return false;
    }
    return new TextEncoder().encode(JSON.stringify(p)).byteLength<=8192;
}
function observationShape(v){
    if(COLLAB_FENTON_ENABLED&&v&&(v.growthProfile==='fenton-growth'||v.growthProfile==='fenton-birthsize'))return fentonObservationShape(v);
    if(!v||typeof v!=='object'||Array.isArray(v)||v.schemaVersion!==1||!['schemaVersion','growthProfile','ageMode','measurementDate','gender','position','oedema'].every(k=>Object.hasOwn(v,k)))return false;
    const keys=Object.keys(v);
    if(keys.length>50)return false;
    for(const k of keys){
        const x=v[k];if(k==='schemaVersion')continue;
        if(observationNumbers.includes(k)){if(typeof x!=='number'||!Number.isFinite(x)||x<0||x>1000000000)return false;}
        else if(observationFlags.includes(k)){if(!['','n','y'].includes(x))return false;}
        else if(Object.hasOwn(observationEnums,k)){if(!observationEnums[k].includes(x))return false;}
        else if(['measurementDate','birthDate'].includes(k)){if(!validISODate(x))return false;}
        else return false;
    }
    return true;
}
// Explicit projection of the active clinical form. No personal identity or result is transported.
function projectSharedObservation(raw,core,options={}){
    assert(raw&&typeof raw==='object'&&!Array.isArray(raw)&&core&&typeof core.measurements==='function');
    const profile=raw.growthProfile||'who',mode=raw.ageMode;
    if(profile==='fenton-growth'||profile==='fenton-birthsize'){
        const allowed=options&&typeof options.allowFentonShared==='boolean'?options.allowFentonShared:COLLAB_FENTON_ENABLED;
        if(!allowed){const err=new Error('fenton_shared_unsupported');err.code='fenton_shared_unsupported';throw err;}
        return projectSharedFentonObservation(raw,null,core).observation;
    }
    const ageFields={dates:['birthDate'],days:['ageDays'],months:['ageYears','ageMonths'],totalMonths:['ageTotalMonths'],pma:['postmenstrualDays']};
    assert(Object.hasOwn(ageFields,mode)&&observationEnums.growthProfile.includes(profile));
    assert(profile==='intergrowth'?['dates','days','pma'].includes(mode):mode!=='pma');
    const v={schemaVersion:1,growthProfile:profile,ageMode:mode,measurementDate:raw.measurementDate,gender:raw.gender,position:raw.position??'',oedema:raw.oedema??''};
    const numeric=k=>{assert(raw[k]!==undefined&&raw[k]!==null&&raw[k]!=='');return core.decimal(raw[k],'invalid_input');};
    for(const k of ageFields[mode])v[k]=k==='birthDate'?raw[k]:numeric(k);
    if(profile==='intergrowth'&&mode!=='pma')for(const k of ['gestationalAgeWeeks','gestationalAgeDays'])v[k]=numeric(k);
    const canonical=core.measurements({weight:raw.weight,height:raw.height,weightUnit:raw.weightUnit,heightUnit:raw.heightUnit});
    for(const k of ['weight','height'])if(canonical[k]!==undefined&&canonical[k]!==null&&canonical[k]!=='')v[k]=canonical[k];
    for(const k of ['muac','headCircumference','tricepsSkinfold','subscapularSkinfold'])if(raw[k]!==undefined&&raw[k]!==null&&raw[k]!=='')v[k]=numeric(k);
    for(const k of [...observationFlags,'appetite','oedemaGrade','furtherAssessment','careProtocol'])if(raw[k]!==undefined&&raw[k]!==null&&raw[k]!=='')v[k]=raw[k];
    assert(observationShape(v));
    return Object.freeze(v);
}
// Candidate collaborative projection for Fenton 2025 (used ONLY when migration candidate is enabled).
// Zero PII, strict canonical bounds (g/cm), explicit non-attestation (verification = 'client_unverified',
// attestedByServer = false), recalculateLocally = false, nutrition = null.
function projectSharedFentonObservation(raw,result,core){
    assert(raw&&typeof raw==='object'&&!Array.isArray(raw)&&core&&typeof core.decimal==='function');
    const profile=raw.growthProfile;
    assert(profile==='fenton-growth'||profile==='fenton-birthsize','invalid_input');
    assert(raw.ageMode==='pma'&&validISODate(raw.measurementDate)&&(raw.gender==='M'||raw.gender==='F'),'invalid_input');
    const pma=core.decimal(raw.postmenstrualDays,'invalid_input');
    assert(Number.isSafeInteger(pma)&&pma>=154&&pma<=350,'invalid_input');
    assert(!raw.careProtocol||raw.careProtocol==='','invalid_input');
    assert(!raw.oedema||raw.oedema==='n','invalid_input');
    for(const forbidden of [...observationFlags,'muac','tricepsSkinfold','subscapularSkinfold','oedemaGrade','appetite','furtherAssessment']){
        assert(raw[forbidden]===undefined||raw[forbidden]===null||raw[forbidden]==='','invalid_input');
    }
    const pos=raw.position??'';
    assert(pos===''||pos==='L','invalid_input');
    const v={schemaVersion:1,growthProfile:profile,ageMode:'pma',measurementDate:raw.measurementDate,gender:raw.gender,position:pos,oedema:raw.oedema??'',postmenstrualDays:pma};
    let hasMeasure=false;
    for(const [k,min,max] of [['weight',100,15000],['height',15,100],['headCircumference',10,70]]){
        if(raw[k]!==undefined&&raw[k]!==null&&raw[k]!==''){
            let n=core.decimal(raw[k],'invalid_input');
            const u=k==='weight'?raw.weightUnit:k==='height'?raw.heightUnit:undefined;
            if(k==='weight'){assert(u===undefined||u===''||u==='g'||u==='kg','invalid_input');if(u==='kg')n=typeof core.shiftDecimal==='function'?core.shiftDecimal(n,3):Number((n*1000).toPrecision(12));}
            if(k==='height'){assert(u===undefined||u===''||u==='cm'||u==='m','invalid_input');if(u==='m')n=typeof core.shiftDecimal==='function'?core.shiftDecimal(n,2):Number((n*100).toPrecision(12));}
            assert(Number.isFinite(n)&&n>=min&&n<=max,'invalid_input');
            v[k]=n;hasMeasure=true;
        }
    }
    assert(hasMeasure,'invalid_input');
    let provenance=null;
    if(result!==null&&result!==undefined){
        const expectedMode=profile==='fenton-birthsize'?'birthsize':'growth';
        assert(result.referenceFamily==='FENTON2025'&&result.source==='fenton-official-api'&&result.recalculateLocally===false&&result.nutrition===null,'invalid_fenton_result');
        assert(result.verification===undefined||result.verification==='client_unverified','invalid_fenton_result');
        assert(result.fentonMode===expectedMode&&['complete','out_of_range','offline','uncertain','failed'].includes(result.status),'invalid_fenton_result');
        assert(typeof result.apiVersion==='string'&&/^\d{1,3}(\.\d{1,4}){1,4}$/.test(result.apiVersion),'invalid_fenton_result');
        if(result.gaDays!==undefined&&result.gaDays!==null)assert(result.gaDays===pma,'invalid_fenton_result');
        if(result.status==='complete'){
            assert(expectedMode==='growth'?(pma>=160&&pma<=350):(pma>=160&&pma<=295),'invalid_fenton_result');
        }else if(result.status==='out_of_range'){
            assert(expectedMode==='growth'?(pma<160):(pma<160||pma>295),'invalid_fenton_result');
        }
        assert(result.indicators&&typeof result.indicators==='object'&&!Array.isArray(result.indicators),'invalid_fenton_result');
        const ind=result.indicators;
        let resolved=0,okCount=0;
        for(const k of Object.keys(ind)){
            assert(['wfa','hcfa','lhfa'].includes(k),'invalid_fenton_result');
            const m=ind[k];
            if(m===null||m===undefined)continue;
            assert(typeof m==='object'&&!Array.isArray(m)&&['ok','missing','aboveRange','belowRange','unavailable'].includes(m.status),'invalid_fenton_result');
            if(m.status==='ok'){
                okCount++;resolved++;
                assert(m.value!==null&&m.value!==undefined&&m.value!==''&&Number(m.value)>0,'invalid_fenton_result');
                assert(m.z!==null&&m.z!==undefined&&m.z!==''&&Number.isFinite(Number(m.z))&&Math.abs(Number(m.z))<=500,'invalid_fenton_result');
            }else if(m.status==='aboveRange'||m.status==='belowRange'){
                resolved++;
                assert(m.z===null||m.z===undefined,'invalid_fenton_result');
            }else{
                assert(m.z===null||m.z===undefined,'invalid_fenton_result');
            }
        }
        if(result.status==='complete'){
            assert(resolved>=1,'invalid_fenton_result');
            for(const [obsKey,indKey,tol] of [['weight','wfa',0.51],['headCircumference','hcfa',0.051],['height','lhfa',0.051]]){
                const m=ind[indKey];
                if(v[obsKey]!==undefined){
                    assert(m&&m.status!=='missing'&&m.value!==null&&m.value!==undefined&&Math.abs(Number(m.value)-v[obsKey])<=tol,'invalid_fenton_result');
                }else if(m!==undefined&&m!==null){
                    assert(m.status==='missing','invalid_fenton_result');
                }
            }
        }else{
            assert(okCount===0,'invalid_fenton_result');
        }
        provenance=Object.freeze({
            referenceFamily:'FENTON2025',
            referenceVersion:String(result.referenceVersion||'Fenton 2025').slice(0,80),
            fentonMode:result.fentonMode,
            apiVersion:result.apiVersion,
            source:'fenton-official-api',
            verification:'client_unverified',
            attestedByServer:false,
            status:result.status,
            gaDays:pma,
            sex:raw.gender,
            indicators:result.indicators,
            nutrition:null,
            recalculateLocally:false
        });
    }
    return Object.freeze({observation:Object.freeze(v),provenance});
}
// Versioned local evidence contract. It is a reproducibility fingerprint, not a
// signature, server attestation or evidence of clinical approval.
const evidenceData=['data/who-manifest.json','data/who-official.json','data/who-2007-manifest.json','data/who-2007.json','data/who-additional-manifest.json','data/who-additional.json','data/cdc-growth-manifest.json','data/cdc-growth.json'];
const evidenceScripts=['pcima-niger','pcima-niger-2025','nutrition-assessment','supplementary-growth','growth-profile','clinical-engine','reference-2007','reference-cdc','reference-intergrowth','intergrowth-visit','intergrowth-result','growth-engine','collaboration-client'].map(n=>'js/services/'+n+'.js').concat(['js/workspace-app.js','js/workspace-bootstrap.js']);
function exactPins(pins,keys,pattern){
    assert(pins&&typeof pins==='object'&&!Array.isArray(pins)&&Object.keys(pins).length===keys.length&&keys.every(k=>Object.hasOwn(pins,k)&&typeof pins[k]==='string'&&pattern.test(pins[k])));
    return Object.fromEntries(keys.map(k=>[k,pins[k]]));
}
function canonicalEvidence(value,depth=0){
    assert(depth<=20);
    if(value===null||typeof value==='string'||typeof value==='boolean')return value;
    if(typeof value==='number'){assert(Number.isFinite(value));return value===0?0:value;}
    if(Array.isArray(value))return value.map(v=>canonicalEvidence(v,depth+1));
    assert(value&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value)));
    return Object.fromEntries(Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>[k,canonicalEvidence(value[k],depth+1)]));
}
function scientificSnapshot(observation,result,provenance){
    assert(observationShape(observation)&&result&&typeof result==='object'&&provenance&&typeof provenance.appVersion==='string'&&/^\d+\.\d+\.\d+$/.test(provenance.appVersion));
    for(const k of ['engineVersion','referenceFamily','referenceVersion'])assert(typeof result[k]==='string'&&result[k].length>0&&result[k].length<=160);
    assert(result.schemaVersion===4&&result.percentileVersion===1&&result.nutrition&&typeof result.nutrition.reference==='string');
    const fields=['schemaVersion','percentileVersion','engineVersion','referenceFamily','referenceVersion','ageInMonths','applicableIndicators','profileContext','weightForAge','heightForAge','weightForHeight','bmiForAge','bmi','correctedHeight','warnings','status','nutrition','additionalGrowth'];
    const science=Object.fromEntries(fields.filter(k=>Object.hasOwn(result,k)).map(k=>[k,result[k]]));
    if(result.intergrowthContext){
        const {calculatedAt,...stable}=result.intergrowthContext;science.intergrowthContext=stable;
    }
    const body=canonicalEvidence({schemaVersion:1,observation,science,provenance:{appVersion:provenance.appVersion,data:exactPins(provenance.data,evidenceData,/^[0-9a-f]{64}$/),scripts:exactPins(provenance.scripts,evidenceScripts,/^sha256-[A-Za-z0-9+/]{43}=$/)}});
    const serialized=JSON.stringify(body);assert(new TextEncoder().encode(serialized).byteLength<=65536);
    return serialized;
}
async function scientificDigest(serialized){
    assert(typeof serialized==='string'&&serialized.length<=65536);
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(serialized));
    return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
const transferUuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const boundedSourceId=v=>typeof v==='string'&&v.length>0&&v.length<=200;
function transferKeyFromDigest(hash){
    assert(typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash));
    const raw=hash.slice(0,12)+'8'+hash.slice(13,16)+(8+(parseInt(hash[16],16)&3)).toString(16)+hash.slice(17,32);
    return [raw.slice(0,8),raw.slice(8,12),raw.slice(12,16),raw.slice(16,20),raw.slice(20)].join('-');
}
async function preparePersonalTransfer(sourceScope,destinationScope,lotId,selected,core){
    // Neither a storage reader nor an RPC client is accepted here. The caller must
    // explicitly select and supply local entries. No source names or original IDs travel.
    assert(sourceScope?.kind==='personal'&&sourceScope.key==='personal'&&!sourceScope.accountId&&!sourceScope.organizationId&&!sourceScope.serviceId);
    assert(destinationScope?.kind==='organization'&&[destinationScope.accountId,destinationScope.organizationId,destinationScope.serviceId,lotId].every(v=>typeof v==='string'&&transferUuid.test(v)));
    assert(Array.isArray(selected)&&selected.length>0&&selected.length<=50);
    const destination=Object.freeze({account_id:destinationScope.accountId.toLowerCase(),organization_id:destinationScope.organizationId.toLowerCase(),service_id:destinationScope.serviceId.toLowerCase(),lot_id:lotId.toLowerCase()});
    const sourceIds=new Set();
    const captured=selected.map(entry=>{
        const child=entry?.child;
        assert(child&&boundedSourceId(child.id)&&boundedSourceId(child.visitId)&&!sourceIds.has(child.visitId));
        sourceIds.add(child.visitId);
        // Persisted child measures are already canonical g/cm, even if display
        // preferences retain kg/m from the source form. Never convert twice.
        const observation=projectSharedObservation({...child,weightUnit:'g',heightUnit:'cm'},core);
        return {subject:child.id,visit:child.visitId,observation};
    });
    const namespace=[destination.account_id,destination.organization_id,destination.service_id];
    const derived=(kind,id)=>scientificDigest(JSON.stringify(['zscore-personal-transfer-v1',namespace,kind,id])).then(transferKeyFromDigest);
    const items=await Promise.all(captured.map(async item=>Object.freeze({
        subject_key:await derived('subject',item.subject),visit_key:await derived('visit',item.visit),
        observation:item.observation
    })));
    const body={format:'zscore-personal-transfer-plan',version:1,source:'personal_local',source_author:'unverified',destination,items};
    const serialized=JSON.stringify(canonicalEvidence(body));
    assert(new TextEncoder().encode(serialized).byteLength<=131072);
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(serialized));
    const fingerprint=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    return Object.freeze({...body,items:Object.freeze(items),fingerprint});
}
// A personal source is opened only by an explicit selection action. Each page
// retains at most 25 references and local descriptors, never the entire archive.
function personalTransferSelection(source,workspace,offset,isCurrent,core,includeSingle=true){
    assert(source?.kind==='personal'&&source.key==='personal'&&workspace&&Array.isArray(workspace.batch)&&typeof isCurrent==='function'&&isCurrent()&&Number.isSafeInteger(offset)&&offset>=0);
    const single=includeSingle&&workspace.single?.result?workspace.single:null,total=workspace.batch.length+(single?1:0);
    assert(offset===0||offset<total);
    const at=index=>single?(index===0?single:workspace.batch[index-1]):workspace.batch[index];
    const entries=[],rows=[];
    for(let index=offset;index<Math.min(total,offset+25);index++){
        const entry=at(index),child=entry?.child;
        assert(child&&entry.result&&boundedSourceId(child.id)&&boundedSourceId(child.visitId));
        // Freeze the identity/content shown during selection. If an underlying
        // entry is edited, reordered or replaced, require a fresh selection.
        const signature=JSON.stringify(child);
        entries.push({index,entry,signature});
        rows.push(Object.freeze({index,kind:single&&index===0?'single':'batch',name:typeof child.name==='string'?child.name.slice(0,100):'',caseId:typeof child.caseId==='string'?child.caseId.slice(0,100):'',date:typeof child.measurementDate==='string'?child.measurementDate.slice(0,10):''}));
    }
    return Object.freeze({offset,total,rows:Object.freeze(rows),async prepare(destination,lot,indices){
        assert(isCurrent()&&Array.isArray(indices)&&indices.length>0&&indices.length<=25&&new Set(indices).size===indices.length);
        const chosen=indices.map(index=>{
            const selected=entries.find(e=>e.index===index);
            assert(selected&&at(index)===selected.entry&&JSON.stringify(selected.entry.child)===selected.signature);
            return selected.entry;
        });
        const plan=await preparePersonalTransfer(source,destination,lot,chosen,core);
        assert(isCurrent()&&indices.every(index=>{const e=entries.find(r=>r.index===index);return at(index)===e.entry&&JSON.stringify(e.entry.child)===e.signature;}));
        return plan;
    }});
}
const transferUuidV8=/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function transferItemsShape(items){
    if(!Array.isArray(items)||items.length<1||items.length>25)return false;
    const visits=new Set();
    for(const item of items){
        if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).length!==3||
           !['subject_key','visit_key','observation'].every(k=>Object.hasOwn(item,k))||
           typeof item.subject_key!=='string'||!transferUuidV8.test(item.subject_key)||
           typeof item.visit_key!=='string'||!transferUuidV8.test(item.visit_key)||
           visits.has(item.visit_key)||!observationShape(item.observation))return false;
        visits.add(item.visit_key);
    }
    return new TextEncoder().encode(JSON.stringify(items)).byteLength<=131072;
}
const backupFields=Object.freeze(['lots','contributions','events','evidence','requests','items','decisions','materializations']);
const backupExact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const backupCipher=v=>typeof v==='string'&&v.length>=4&&v.length<=1500000&&v.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(v);
const backupHex=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const backupCount=v=>Number.isSafeInteger(v)&&v>=0&&v<=2048;
const backupDate=v=>typeof v==='string'&&v.length<=40&&Number.isFinite(Date.parse(v));
const backupScope=(v,s)=>s?.kind==='organization'&&uuid(s.accountId)&&uuid(s.organizationId)&&uuid(s.serviceId)&&v.organization_id===s.organizationId&&v.service_id===s.serviceId;
async function safeBackupEnvelope(v,scope){
    assert(backupExact(v,['format','version','backup_id','organization_id','service_id','created_at','counts','ciphertext','mac','digest'])&&v.format==='zscore-service-backup'&&v.version===1&&uuid(v.backup_id)&&backupScope(v,scope)&&backupDate(v.created_at)&&backupExact(v.counts,backupFields)&&backupFields.every(k=>backupCount(v.counts[k]))&&backupCipher(v.ciphertext)&&backupHex(v.mac)&&backupHex(v.digest),'invalid_response');
    const bytes=Uint8Array.from(atob(v.ciphertext),c=>c.charCodeAt(0));
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    assert(digest===v.digest,'invalid_response');
    return Object.freeze({...v,counts:Object.freeze({...v.counts})});
}

// H23 v2 transport is intentionally not yet exposed as a user-facing backup.
// Server authentication + exact chain and terminal verification are distinct
// from restoration. No plaintext clinical data, key, or full-file Blob.
const segmentKeys=['format','version','key_version','backup_id','organization_id','service_id','created_at','kind','sequence','previous_digest','dataset','row_count','complete','counts','segment_count','ciphertext','mac','cipher_digest','digest'];
const nonnegative=v=>Number.isSafeInteger(v)&&v>=0;
function serviceSegmentShape(v){
    if(!backupExact(v,segmentKeys)||v.format!=='zscore-service-segmented-backup'||v.version!==2||v.key_version!==1||
        ![v.backup_id,v.organization_id,v.service_id].every(uuid)||!backupDate(v.created_at)||!nonnegative(v.sequence)||
        !backupCipher(v.ciphertext)||v.ciphertext.length>750000||![v.mac,v.digest,v.cipher_digest].every(backupHex)||
        typeof v.complete!=='boolean'||!nonnegative(v.row_count)||v.row_count>64)return false;
    if(v.kind==='header')return v.sequence===0&&v.previous_digest===null&&v.dataset===null&&v.row_count===0&&!v.complete&&v.counts===null&&v.segment_count===null;
    if(v.sequence<1||!backupHex(v.previous_digest))return false;
    if(v.kind==='segment')return backupFields.includes(v.dataset)&&(v.row_count>0||v.complete)&&v.counts===null&&v.segment_count===null;
    return v.kind==='manifest'&&v.dataset===null&&v.row_count===0&&v.complete&&backupExact(v.counts,backupFields)&&
        backupFields.every(k=>nonnegative(v.counts[k]))&&v.segment_count===v.sequence-1&&v.segment_count>=backupFields.length;
}
async function safeServiceSegment(v,scope){
    assert(serviceSegmentShape(v)&&backupScope(v,scope),'invalid_response');
    // Snapshot the caller-owned envelope before hashing.
    const frame=Object.freeze({...v,counts:v.counts===null?null:Object.freeze({...v.counts})});
    const bytes=Uint8Array.from(atob(frame.ciphertext),c=>c.charCodeAt(0));
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    assert(digest===frame.cipher_digest,'invalid_response');
    return frame;
}
function serviceSegmentMetadata(frame){
    const {ciphertext,mac,...metadata}=frame;return metadata;
}
class ServiceSegmentChain {
    constructor(scope){
        assert(scope?.kind==='organization'&&[scope.accountId,scope.organizationId,scope.serviceId].every(uuid),'forbidden');
        this.scope=Object.freeze({...scope});this.header=null;this.last=null;this.dataset=0;this.counts=Object.fromEntries(backupFields.map(k=>[k,0]));this.manifest=null;
    }
    async accept(raw){
        const frame=await safeServiceSegment(raw,this.scope);
        assert(!this.manifest,'invalid_response');
        if(!this.header){assert(frame.kind==='header','invalid_response');this.header=this.last=frame;return frame;}
        assert(frame.backup_id===this.header.backup_id&&frame.created_at===this.header.created_at&&
            frame.sequence===this.last.sequence+1&&frame.previous_digest===this.last.digest,'invalid_response');
        if(frame.kind==='manifest'){
            assert(this.dataset===backupFields.length&&backupFields.every(k=>this.counts[k]===frame.counts[k]),'invalid_response');
            this.manifest=frame;
        }else{
            assert(frame.kind==='segment'&&this.dataset<backupFields.length&&frame.dataset===backupFields[this.dataset],'invalid_response');
            const count=this.counts[frame.dataset]+frame.row_count;
            assert(nonnegative(count),'invalid_response');this.counts[frame.dataset]=count;
            if(frame.complete)this.dataset++;
        }
        this.last=frame;return frame;
    }
    finish(){assert(this.manifest,'invalid_response');return this.manifest;}
}
// The browser stores only opaque request/session identifiers, never archive rows
// or credentials. A scope-bound lock prevents two tabs allocating different
// identities for the same archive. Without durable storage/locking, fail closed.
class SegmentedRestoreCheckpoint {
    static async run(scope,manifest,fn,{storage,locks}={}){
        assert(scope?.kind==='organization'&&[scope.accountId,scope.organizationId,scope.serviceId,manifest?.backup_id].every(uuid)&&backupHex(manifest?.digest)&&backupScope(manifest,scope),'forbidden');
        const key='zscore-restore-v2:'+await scientificDigest(JSON.stringify([scope.accountId,scope.organizationId,scope.serviceId,manifest.backup_id,manifest.digest]));
        try{storage=storage??globalThis.localStorage;locks=locks??globalThis.navigator?.locks;}catch(_){throw fail('recovery_storage');}
        assert(storage&&typeof storage.getItem==='function'&&typeof storage.setItem==='function'&&typeof storage.removeItem==='function'&&typeof locks?.request==='function','recovery_storage');
        return locks.request(key,{mode:'exclusive'},async()=>{
            const read=()=>{try{return storage.getItem(key);}catch(_){throw fail('recovery_storage');}};
            const valid=v=>backupExact(v,['stageKey','planKey','session','cancelling'])&&uuid(v.stageKey)&&uuid(v.planKey)&&(v.session===null||uuid(v.session))&&typeof v.cancelling==='boolean'&&(!v.cancelling||v.session!==null);
            let saved;
            const raw=read();
            if(raw!==null){try{saved=JSON.parse(raw);}catch(_){throw fail('recovery_invalid');}assert(valid(saved),'recovery_invalid');}
            else saved={stageKey:crypto.randomUUID(),planKey:crypto.randomUUID(),session:null,cancelling:false};
            const write=v=>{
                assert(valid(v),'recovery_invalid');
                const encoded=JSON.stringify(v);
                try{storage.setItem(key,encoded);}catch(_){throw fail('recovery_storage');}
                assert(read()===encoded,'recovery_storage');saved=Object.freeze({...v});return saved;
            };
            write(saved);
            const update=({session=saved.session,cancelling=saved.cancelling}={})=>{
                assert((saved.session===null||saved.session===session)&&(!saved.cancelling||cancelling),'recovery_invalid');
                return write({...saved,session,cancelling});
            };
            const clear=()=>{assert(saved.cancelling,'recovery_invalid');try{storage.removeItem(key);}catch(_){throw fail('recovery_storage');}assert(read()===null,'recovery_storage');};
            return fn(Object.freeze({...saved}),update,clear);
        });
    }
}

class SegmentedPublicationJournal {
    static expected(scope,sourceStage,sourcePlan,safetyStage,safetyPlan,requestKey){
        const B=SegmentedServiceBackup,params=B.publicationParams(scope,sourceStage,sourcePlan,safetyStage,safetyPlan,requestKey);
        const {target_org,target_service,...refs}=params;
        return this.validate({refs,manifest:sourcePlan.manifest_digest,revision:sourcePlan.target_revision,
            counts:Object.fromEntries(backupFields.map(k=>[k,sourcePlan.tables[k].missing]))});
    }
    static validate(v){
        const keys=['target_session','target_plan','expected_digest','target_safety_session','target_safety_plan','expected_safety_digest','request_key'];
        assert(backupExact(v,['refs','manifest','revision','counts'])&&backupExact(v.refs,keys)&&
            keys.every(k=>k.includes('digest')?backupHex(v.refs[k]):uuid(v.refs[k]))&&v.refs.target_session!==v.refs.target_safety_session&&
            backupHex(v.manifest)&&uuid(v.revision)&&backupExact(v.counts,backupFields)&&backupFields.every(k=>nonnegative(v.counts[k]))&&
            nonnegative(Object.values(v.counts).reduce((a,b)=>a+b,0)),'recovery_invalid');
        return Object.freeze({refs:Object.freeze({...v.refs}),manifest:v.manifest,revision:v.revision,counts:Object.freeze({...v.counts})});
    }
    static async run(scope,fn,{storage,locks}={}){
        assert(scope?.kind==='organization'&&[scope.accountId,scope.organizationId,scope.serviceId].every(uuid),'forbidden');
        const key='zscore-publication-v2:'+await scientificDigest(JSON.stringify([scope.accountId,scope.organizationId,scope.serviceId]));
        try{storage=storage??globalThis.localStorage;locks=locks??globalThis.navigator?.locks;}catch(_){throw fail('recovery_storage');}
        assert(storage&&typeof storage.getItem==='function'&&typeof storage.setItem==='function'&&typeof storage.removeItem==='function'&&typeof locks?.request==='function','recovery_storage');
        return locks.request(key,{mode:'exclusive'},async()=>{
            const read=()=>{try{return storage.getItem(key);}catch(_){throw fail('recovery_storage');}};
            let saved=null,raw=read();
            if(raw!==null){try{saved=this.validate(JSON.parse(raw));}catch(_){throw fail('recovery_invalid');}}
            const reserve=v=>{
                const checked=this.validate(v);
                if(saved){assert(JSON.stringify(canonicalEvidence(saved))===JSON.stringify(canonicalEvidence(checked)),'pending_request');return saved;}
                const encoded=JSON.stringify(checked);
                try{storage.setItem(key,encoded);}catch(_){throw fail('recovery_storage');}
                assert(read()===encoded,'recovery_storage');saved=checked;return saved;
            };
            const acknowledge=receipt=>{
                assert(saved,'pending_request');this.terminalReceipt(receipt,scope,saved);
                try{storage.removeItem(key);}catch(_){throw fail('recovery_storage');}
                assert(read()===null,'recovery_storage');saved=null;
            };
            return fn(saved,reserve,acknowledge);
        });
    }
    static receipt(raw,scope,record){
        const v=this.validate(record),B=SegmentedServiceBackup;
        const plan={manifest_digest:v.manifest,target_revision:v.revision,missing:Object.values(v.counts).reduce((a,b)=>a+b,0),
            tables:Object.fromEntries(backupFields.map(k=>[k,{missing:v.counts[k]}]))};
        return B.publicationReceipt(raw,scope,{...B.scopeParams(scope),...v.refs},plan);
    }
    static terminalReceipt(raw,scope,record){
        const v=this.validate(record);
        if(raw?.format!=='zscore-service-restore-abandoned')return this.receipt(raw,scope,v);
        assert(backupExact(raw,['format','version','organization_id','service_id','account_id','refs','created_at'])&&raw.version===2&&backupScope(raw,scope)&&raw.account_id===scope.accountId&&backupDate(raw.created_at)&&
            backupExact(raw.refs,Object.keys(v.refs))&&Object.keys(v.refs).every(k=>raw.refs[k]===v.refs[k]),'invalid_response');
        return Object.freeze({...raw,refs:Object.freeze({...raw.refs})});
    }
    static async terminal(client,scope,record,{abandon=false,confirmed=false,cancelled=()=>false}={}){
        const v=this.validate(record),B=SegmentedServiceBackup;
        B.current(client,scope,cancelled);
        assert(typeof abandon==='boolean'&&(!abandon||confirmed===true),'invalid_input');
        const raw=await client.rpc('collab_segmented_restore_terminal',{...B.scopeParams(scope),...v.refs,abandon});
        B.current(client,scope,cancelled);
        return !abandon&&raw===null?null:this.terminalReceipt(raw,scope,v);
    }
    static async request(client,scope,record,{publish=false,confirmed=false,cancelled=()=>false}={}){
        const v=this.validate(record),B=SegmentedServiceBackup;
        B.current(client,scope,cancelled);
        assert(!publish||confirmed===true,'invalid_input');
        const params=B.scopeParams(scope);
        const raw=await client.rpc(publish?'collab_publish_segmented_restore':'collab_segmented_restore_publication_receipt',
            publish?{...params,...v.refs}:{...params,request_key:v.refs.request_key});
        B.current(client,scope,cancelled);
        return !publish&&raw===null?null:this.receipt(raw,scope,v);
    }
}
class SegmentedServiceBackup {
    static magic='ZSCORESERVICE2\n';
    static maxFrame=1000000;
    static scopeParams(scope){return {target_org:scope.organizationId,target_service:scope.serviceId};}
    static current(client,scope,cancelled){
        if(cancelled())throw fail('backup_cancelled');
        assert(client?.state?.phase==='ready'&&client.state.accountId===scope.accountId,'forbidden');
    }
    static frameBytes(frame){
        const bytes=new TextEncoder().encode(JSON.stringify(frame));
        assert(bytes.length>0&&bytes.length<=this.maxFrame,'invalid_response');
        const result=new Uint8Array(4+bytes.length);new DataView(result.buffer).setUint32(0,bytes.length);result.set(bytes,4);return result;
    }
    static async *frames(file,{cancelled=()=>false}={}){
        assert(file instanceof Blob&&Number.isSafeInteger(file.size)&&file.size>this.magic.length,'invalid_input');
        assert(await file.slice(0,this.magic.length).text()===this.magic,'invalid_input');
        let offset=this.magic.length;
        while(offset<file.size){
            if(cancelled())throw fail('backup_cancelled');
            assert(file.size-offset>=4,'invalid_input');
            const size=new DataView(await file.slice(offset,offset+4).arrayBuffer()).getUint32(0);offset+=4;
            assert(size>0&&size<=this.maxFrame&&size<=file.size-offset,'invalid_input');
            let value;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.slice(offset,offset+size).arrayBuffer()));}
            catch(_){throw fail('invalid_input');}
            offset+=size;yield value;
        }
    }
    static async authenticate(client,chain,frame,cancelled){
        this.current(client,chain.scope,cancelled);
        const metadata=await client.rpc('collab_inspect_segmented_service_frame',{...this.scopeParams(chain.scope),envelope:frame});
        this.current(client,chain.scope,cancelled);
        assert(JSON.stringify(canonicalEvidence(metadata))===JSON.stringify(canonicalEvidence(serviceSegmentMetadata(frame))),'invalid_response');
    }
    static async inspect(client,scope,file,{cancelled=()=>false,progress=()=>{}}={}){
        const chain=new ServiceSegmentChain(scope);
        for await(const raw of this.frames(file,{cancelled})){
            const frame=await chain.accept(raw);await this.authenticate(client,chain,frame,cancelled);progress(frame.sequence);
        }
        this.current(client,chain.scope,cancelled);return chain.finish();
    }
    // Re-open the actual saved file and authenticate every frame against the
    // server. A different archive of the same service is not the safety copy.
    static async verifySafetyFile(client,scope,file,expected,{cancelled=()=>false,progress=()=>{}}={}){
        const actual=await this.inspect(client,scope,file,{cancelled,progress});
        assert(expected?.kind==='manifest'&&backupScope(expected,scope)&&
            actual.backup_id===expected.backup_id&&actual.digest===expected.digest&&
            actual.sequence===expected.sequence&&backupFields.every(k=>actual.counts[k]===expected.counts[k]),'invalid_input');
        return actual;
    }
    // Restore intake is intentionally isolated and not a published restore.
    // Each reselected prefix frame is authenticated against a persisted server
    // receipt. Only exact EOF permits the final staged acknowledgement.
    static stageStatus(raw,chain,frame,session=null){
        assert(backupExact(raw,['format','version','session_id','backup_id','organization_id','service_id','state','next_sequence','last_digest','manifest_digest','counts','source_created_at'])&&
            raw.format==='zscore-service-restore-stage'&&raw.version===2&&uuid(raw.session_id)&&(!session||raw.session_id===session)&&
            raw.backup_id===chain.header.backup_id&&backupScope(raw,chain.scope)&&['receiving','sealed','staged'].includes(raw.state)&&
            Number.isSafeInteger(raw.next_sequence)&&raw.next_sequence>=frame.sequence+1&&backupHex(raw.last_digest)&&
            backupExact(raw.counts,backupFields)&&backupFields.every(k=>nonnegative(raw.counts[k]))&&
            backupDate(raw.source_created_at)&&Date.parse(raw.source_created_at)===Date.parse(chain.header.created_at),'invalid_response');
        assert(raw.state==='receiving'?raw.manifest_digest===null:backupHex(raw.manifest_digest)&&raw.manifest_digest===raw.last_digest,'invalid_response');
        if(raw.next_sequence===frame.sequence+1){
            assert(raw.last_digest===frame.digest&&backupFields.every(k=>raw.counts[k]===chain.counts[k]),'invalid_response');
        }
        return Object.freeze({...raw,counts:Object.freeze({...raw.counts})});
    }
    static async stage(client,scope,file,{requestKey,cancelled=()=>false,progress=()=>{},checkpoint=()=>{}}={}){
        assert(uuid(requestKey),'invalid_input');
        const chain=new ServiceSegmentChain(scope);let status=null;
        for await(const raw of this.frames(file,{cancelled})){
            const frame=await chain.accept(raw);this.current(client,chain.scope,cancelled);
            const params=this.scopeParams(chain.scope),session=status?.session_id??null;
            const response=frame.kind==='header'?
                await client.rpc('collab_begin_segmented_service_restore',{...params,request_key:requestKey,envelope:frame}):
                await client.rpc('collab_append_segmented_service_restore',{...params,target_session:session,envelope:frame});
            this.current(client,chain.scope,cancelled);
            status=this.stageStatus(response,chain,frame,session);
            await checkpoint(Object.freeze({requestKey,sessionId:status.session_id,backupId:status.backup_id,sequence:frame.sequence,serverNext:status.next_sequence,digest:frame.digest}));
            progress(frame.sequence);
        }
        const manifest=chain.finish();
        assert(status&&['sealed','staged'].includes(status.state)&&status.next_sequence===manifest.sequence+1&&status.manifest_digest===manifest.digest,'invalid_response');
        this.current(client,chain.scope,cancelled);
        const result=await client.rpc('collab_confirm_segmented_service_restore',{...this.scopeParams(chain.scope),target_session:status.session_id,manifest_digest:manifest.digest});
        this.current(client,chain.scope,cancelled);
        status=this.stageStatus(result,chain,manifest,status.session_id);
        assert(status.state==='staged'&&status.manifest_digest===manifest.digest,'invalid_response');
        return status;
    }
    static planStatus(raw,scope,stage,prior=null){
        const fields=['missing','matching','conflicts','additional','dependency_errors'];
        assert(backupExact(raw,['format','version','plan_id','session_id','organization_id','service_id','manifest_digest','target_revision','phase','next_step','previous_digest','digest','tables',...fields,'eligible'])&&
            raw.format==='zscore-service-restore-plan'&&raw.version===2&&uuid(raw.plan_id)&&raw.session_id===stage.session_id&&backupScope(raw,scope)&&
            raw.manifest_digest===stage.manifest_digest&&uuid(raw.target_revision)&&['stage','live','done'].includes(raw.phase)&&Number.isSafeInteger(raw.next_step)&&raw.next_step>=1&&
            backupHex(raw.digest)&&(raw.next_step===1?raw.previous_digest===null:backupHex(raw.previous_digest))&&backupExact(raw.tables,backupFields),'invalid_response');
        const sums=Object.fromEntries(fields.map(k=>[k,0])),tables={};
        for(const dataset of backupFields){
            const v=raw.tables[dataset];
            assert(backupExact(v,fields)&&fields.every(k=>nonnegative(v[k])),'invalid_response');
            const classified=v.missing+v.matching+v.conflicts;
            assert(nonnegative(classified)&&classified<=stage.counts[dataset]&&v.dependency_errors<=classified&&
                (raw.phase==='stage'||classified===stage.counts[dataset]),'invalid_response');
            if(prior)assert(fields.every(k=>v[k]>=prior.tables[dataset][k]),'invalid_response');
            for(const k of fields)sums[k]+=v[k];tables[dataset]=Object.freeze({...v});
        }
        assert(fields.every(k=>nonnegative(sums[k])&&sums[k]===raw[k])&&typeof raw.eligible==='boolean'&&
            raw.eligible===(raw.phase==='done'&&raw.conflicts===0&&raw.dependency_errors===0),'invalid_response');
        if(prior)assert(raw.plan_id===prior.plan_id&&raw.target_revision===prior.target_revision&&raw.next_step===prior.next_step+1&&raw.previous_digest===prior.digest&&
            ['stage','live','done'].indexOf(raw.phase)>=['stage','live','done'].indexOf(prior.phase),'invalid_response');
        return Object.freeze({...raw,tables:Object.freeze(tables)});
    }
    // Plan is a comparison receipt, not a restoration authorization. Apply
    // must recheck the target revision, dependencies, permissions and safety copy.
    static async plan(client,scope,stage,{requestKey,cancelled=()=>false,progress=()=>{},checkpoint=()=>{}}={}){
        assert(stage?.state==='staged'&&uuid(stage.session_id)&&backupScope(stage,scope)&&backupHex(stage.manifest_digest)&&backupExact(stage.counts,backupFields)&&backupFields.every(k=>nonnegative(stage.counts[k]))&&uuid(requestKey),'invalid_input');
        const bound=Object.freeze({...scope}),source=Object.freeze({...stage,counts:Object.freeze({...stage.counts})});
        this.current(client,bound,cancelled);
        let response=await client.rpc('collab_begin_segmented_restore_plan',{...this.scopeParams(bound),target_session:source.session_id,request_key:requestKey});
        this.current(client,bound,cancelled);
        let plan=this.planStatus(response,bound,source);
        while(plan.phase!=='done'){
            await checkpoint(Object.freeze({requestKey,planId:plan.plan_id,sessionId:source.session_id,nextStep:plan.next_step,digest:plan.digest}));
            progress(plan.matching+plan.missing+plan.conflicts);
            this.current(client,bound,cancelled);
            response=await client.rpc('collab_next_segmented_restore_plan',{...this.scopeParams(bound),target_session:source.session_id,target_plan:plan.plan_id,expected_step:plan.next_step,previous_digest:plan.digest});
            this.current(client,bound,cancelled);plan=this.planStatus(response,bound,source,plan);
        }
        await checkpoint(Object.freeze({requestKey,planId:plan.plan_id,sessionId:source.session_id,nextStep:plan.next_step,digest:plan.digest}));
        return plan;
    }
    // Candidate server contract, deliberately not called by the user interface
    // until the SQL is qualified and deployed. A timeout is not a receipt.
    static publicationParams(scope,sourceStage,sourcePlan,safetyStage,safetyPlan,requestKey){
        assert(uuid(requestKey)&&sourceStage?.state==='staged'&&safetyStage?.state==='staged'&&sourceStage.session_id!==safetyStage.session_id,'invalid_input');
        const source=this.planStatus(sourcePlan,scope,sourceStage),safety=this.planStatus(safetyPlan,scope,safetyStage);
        assert(source.eligible&&safety.eligible&&source.target_revision===safety.target_revision&&safety.missing===0&&safety.additional===0,'invalid_input');
        return Object.freeze({...this.scopeParams(scope),target_session:source.session_id,target_plan:source.plan_id,expected_digest:source.digest,
            target_safety_session:safety.session_id,target_safety_plan:safety.plan_id,expected_safety_digest:safety.digest,request_key:requestKey});
    }
    static publicationReceipt(raw,scope,params,sourcePlan){
        assert(backupExact(raw,['format','version','organization_id','service_id','request_id','session_id','plan_id','plan_digest','manifest_digest','safety_session_id','safety_plan_id','safety_plan_digest','previous_revision','published_revision','inserted','tables','created_at'])&&
            raw.format==='zscore-service-restore-publication'&&raw.version===2&&backupScope(raw,scope)&&
            raw.request_id===params.request_key&&raw.session_id===params.target_session&&raw.plan_id===params.target_plan&&raw.plan_digest===params.expected_digest&&raw.manifest_digest===sourcePlan.manifest_digest&&
            raw.safety_session_id===params.target_safety_session&&raw.safety_plan_id===params.target_safety_plan&&raw.safety_plan_digest===params.expected_safety_digest&&
            raw.previous_revision===sourcePlan.target_revision&&uuid(raw.published_revision)&&backupDate(raw.created_at)&&
            nonnegative(raw.inserted)&&raw.inserted===sourcePlan.missing&&backupExact(raw.tables,backupFields)&&
            backupFields.every(k=>nonnegative(raw.tables[k])&&raw.tables[k]===sourcePlan.tables[k].missing)&&
            backupFields.reduce((sum,k)=>sum+raw.tables[k],0)===raw.inserted,'invalid_response');
        return Object.freeze({...raw,tables:Object.freeze({...raw.tables})});
    }
    static async publish(client,scope,sourceStage,sourcePlan,safetyStage,safetyPlan,{requestKey,confirmed=false,cancelled=()=>false}={}){
        assert(confirmed===true,'invalid_input');
        const bound=Object.freeze({...scope}),params=this.publicationParams(bound,sourceStage,sourcePlan,safetyStage,safetyPlan,requestKey),plan=this.planStatus(sourcePlan,bound,sourceStage);
        this.current(client,bound,cancelled);
        const raw=await client.rpc('collab_publish_segmented_restore',params);
        this.current(client,bound,cancelled);
        return this.publicationReceipt(raw,bound,params,plan);
    }
    static async publicationStatus(client,scope,sourceStage,sourcePlan,safetyStage,safetyPlan,{requestKey,cancelled=()=>false}={}){
        const bound=Object.freeze({...scope}),params=this.publicationParams(bound,sourceStage,sourcePlan,safetyStage,safetyPlan,requestKey),plan=this.planStatus(sourcePlan,bound,sourceStage);
        this.current(client,bound,cancelled);
        const raw=await client.rpc('collab_segmented_restore_publication_receipt',{...this.scopeParams(bound),request_key:requestKey});
        this.current(client,bound,cancelled);
        return raw===null?null:this.publicationReceipt(raw,bound,params,plan);
    }
    // Cancel/purge only the private temporary stage, in bounded RPCs.
    // Retrying uses the same session ID. Nothing in the live service is deleted.
    static async cancelStage(client,scope,sessionId,{cancelled=()=>false,progress=()=>{},maxSteps=128}={}){
        assert(uuid(sessionId)&&Number.isInteger(maxSteps)&&maxSteps>=1&&maxSteps<=128,'invalid_input');
        const bound=Object.freeze({...scope});let rows=0,frames=0;
        for(let step=0;step<maxSteps;step++){
            this.current(client,bound,cancelled);
            const r=await client.rpc('collab_cancel_segmented_service_restore',{...this.scopeParams(bound),target_session:sessionId});
            this.current(client,bound,cancelled);
            assert(backupExact(r,['session_id','removed_rows','removed_frames','remaining'])&&r.session_id===sessionId&&
                [r.removed_rows,r.removed_frames].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=256)&&typeof r.remaining==='boolean'&&
                (!r.remaining||r.removed_rows+r.removed_frames>0),'invalid_response');
            rows+=r.removed_rows;frames+=r.removed_frames;
            progress(Object.freeze({rows,frames,remaining:r.remaining}));
            if(!r.remaining)return Object.freeze({rows,frames,remaining:false});
        }
        return Object.freeze({rows,frames,remaining:true});
    }
    // Native file-backed output: no whole-archive Blob, no partial success.
    // A failed close or cancellation never returns a successful manifest.
    static async writeFile(client,scope,handle,{requestKey,cancelled=()=>false,progress=()=>{}}={}){
        assert(handle&&typeof handle.createWritable==='function'&&uuid(requestKey),'invalid_input');
        const bound=Object.freeze({...scope});
        this.current(client,bound,cancelled);
        const sink=await handle.createWritable({keepExistingData:false});
        let closed=false;
        try{
            assert(sink&&typeof sink.write==='function'&&typeof sink.close==='function'&&typeof sink.abort==='function','invalid_input');
            this.current(client,bound,cancelled);
            const manifest=await this.write(client,bound,sink,{requestKey,cancelled,progress});
            this.current(client,bound,cancelled);
            await sink.close();closed=true;
            this.current(client,bound,cancelled);
            return manifest;
        }catch(e){
            if(!closed&&typeof sink?.abort==='function'){try{await sink.abort();}catch(_){/* Preserve original failure. */}}
            throw e;
        }
    }
    // Sink is caller-owned, abortable, and must not publish until close succeeds.
    // Prefix resume copies a complete, server-authenticated prefix into a NEW
    // sink. It never truncates the source file. Restore permission is required
    // for prefix authentication; ordinary export only needs export permission.
    // Lost final response: replay the same sequence/previous digest on the server.
    static async write(client,scope,sink,{requestKey=null,prefix=null,cancelled=()=>false,progress=()=>{},checkpoint=()=>{}}={}){
        const chain=new ServiceSegmentChain(scope);
        const send=async frame=>{
            this.current(client,chain.scope,cancelled);await sink.write(this.frameBytes(frame));
            this.current(client,chain.scope,cancelled);
            await checkpoint(Object.freeze({backupId:frame.backup_id,sequence:frame.sequence,digest:frame.digest,complete:frame.kind==='manifest'}));
            progress(frame.sequence);
        };
        this.current(client,chain.scope,cancelled);
        assert(sink&&typeof sink.write==='function','invalid_input');
        if(prefix!==null){
            assert(requestKey===null,'invalid_input');
            await sink.write(new TextEncoder().encode(this.magic));
            for await(const raw of this.frames(prefix,{cancelled})){
                const frame=await chain.accept(raw);await this.authenticate(client,chain,frame,cancelled);await send(frame);
            }
            assert(chain.header,'invalid_input');
        }else{
            assert(uuid(requestKey),'invalid_input');
            const raw=await client.rpc('collab_begin_segmented_service_export',{...this.scopeParams(chain.scope),request_key:requestKey});
            const frame=await chain.accept(raw);
            this.current(client,chain.scope,cancelled);
            await sink.write(new TextEncoder().encode(this.magic));await send(frame);
        }
        while(!chain.manifest){
            this.current(client,chain.scope,cancelled);
            const raw=await client.rpc('collab_next_segmented_service_export',{...this.scopeParams(chain.scope),target_backup:chain.header.backup_id,expected_sequence:chain.last.sequence+1,previous_digest:chain.last.digest});
            const frame=await chain.accept(raw);await send(frame);
        }
        return chain.finish();
    }
}

// Opt-in, device-local automation while the authorized workspace is open.
// No timer or credentials survive close/reload. Never overwrite or purge files.
class AutomaticServiceBackup {
    #scope;#directory;#interval;#next;#running=false;#stopped=false;#last=null;
    constructor(scope,directory,hours,now=Date.now()){
        assert(scope?.kind==='organization'&&[scope.accountId,scope.organizationId,scope.serviceId].every(uuid)&&directory?.kind==='directory'&&typeof directory.getFileHandle==='function'&&[1,6,24].includes(hours)&&Number.isFinite(now),'invalid_input');
        this.#scope=Object.freeze({...scope});this.#directory=directory;this.#interval=hours*3600000;this.#next=now;
    }
    get status(){return Object.freeze({nextAt:this.#next,running:this.#running,stopped:this.#stopped,last:this.#last});}
    stop(){this.#stopped=true;}
    async tick(client,{active,clock=Date.now,locks=globalThis.navigator?.locks,progress=()=>{}}={}){
        assert(typeof active==='function'&&typeof clock==='function'&&locks&&typeof locks.request==='function','invalid_input');
        const current=()=>!this.#stopped&&active()&&client?.state?.phase==='ready'&&client.state.accountId===this.#scope.accountId;
        if(this.#running||this.#stopped||clock()<this.#next||!current())return null;
        this.#running=true;
        try{
            const name='zscore-auto-'+this.#scope.accountId+'-'+this.#scope.organizationId+'-'+this.#scope.serviceId;
            return await locks.request(name,{mode:'exclusive',ifAvailable:true},async lock=>{
                if(!lock||!current())return null;
                if(typeof this.#directory.queryPermission==='function')assert(await this.#directory.queryPermission({mode:'readwrite'})==='granted','backup_file_unconfirmed');
                const filename='zscore-service-auto-'+crypto.randomUUID()+'.zscore-service2.enc';
                try{await this.#directory.getFileHandle(filename,{create:false});throw fail('backup_file_unconfirmed');}
                catch(e){if(e?.name!=='NotFoundError')throw e;}
                const handle=await this.#directory.getFileHandle(filename,{create:true});
                assert((await handle.getFile()).size===0,'backup_file_unconfirmed');
                if(!current())throw fail('backup_cancelled');
                const manifest=await SegmentedServiceBackup.writeFile(client,this.#scope,handle,{requestKey:crypto.randomUUID(),cancelled:()=>!current(),progress});
                const actual=await SegmentedServiceBackup.verifySafetyFile(client,this.#scope,await handle.getFile(),manifest,{cancelled:()=>!current(),progress});
                if(!current())throw fail('backup_cancelled');
                this.#last=Object.freeze({filename,backupId:actual.backup_id,digest:actual.digest,at:clock()});
                this.#next=this.#last.at+this.#interval;return this.#last;
            });
        }catch(e){this.stop();throw e;}
        finally{this.#running=false;}
    }
}

async function verifySafetyBackup(file,expected,scope){
    assert(file instanceof Blob&&file.size>0&&file.size<=1550000,'invalid_input');
    let raw;try{raw=JSON.parse(await file.text());}catch(_){throw fail('invalid_input');}
    const actual=await safeBackupEnvelope(raw,scope);
    // The caller must supply the exact envelope just captured by the server.
    // A different archive for the same service is not a safety copy.
    assert(['format','version','backup_id','organization_id','service_id','created_at','ciphertext','mac','digest'].every(k=>actual[k]===expected[k])&&backupFields.every(k=>actual.counts[k]===expected.counts[k]),'invalid_input');
    return actual;
}
function safeBackupPlan(v,envelope,scope){
    assert(backupExact(v,['format','version','backup_id','organization_id','service_id','created_at','tables','missing','conflicts','current_state_digest','plan_digest'])&&v.format==='zscore-service-backup-plan'&&v.version===1&&backupScope(v,scope)&&v.backup_id===envelope.backup_id&&backupDate(v.created_at)&&Date.parse(v.created_at)===Date.parse(envelope.created_at)&&backupExact(v.tables,backupFields)&&backupHex(v.current_state_digest)&&backupHex(v.plan_digest),'invalid_response');
    let missing=0,conflicts=0;const tables={};
    for(const k of backupFields){const x=v.tables[k];assert(backupExact(x,['missing','matching','conflicts','additional'])&&Object.values(x).every(backupCount)&&x.missing+x.matching+x.conflicts===envelope.counts[k]&&x.matching+x.conflicts+x.additional<=2048,'invalid_response');missing+=x.missing;conflicts+=x.conflicts;tables[k]=Object.freeze({...x});}
    assert(v.missing===missing&&v.conflicts===conflicts,'invalid_response');
    return Object.freeze({...v,tables:Object.freeze(tables)});
}
function safeReceipt(v,scope){
    assert(backupExact(v,['format','version','organization_id','service_id','backup_id','safety_backup_id','plan_digest','inserted','created_at'])&&v.format==='zscore-service-restore-receipt'&&v.version===1&&backupScope(v,scope)&&uuid(v.backup_id)&&uuid(v.safety_backup_id)&&backupHex(v.plan_digest)&&Number.isSafeInteger(v.inserted)&&v.inserted>=0&&v.inserted<=16384&&backupDate(v.created_at),'invalid_response');
    return Object.freeze({...v});
}
function safeBackupReceipt(v,scope,plan,safety){
    const receipt=safeReceipt(v,scope);
    assert(receipt.backup_id===plan.backup_id&&receipt.safety_backup_id===safety.backup_id&&receipt.plan_digest===plan.plan_digest&&receipt.inserted===plan.missing,'invalid_response');
    return receipt;
}

// H26 contract for the local candidate. No UI request until the endpoint is
// qualified and deployed. Never accept arbitrary messages or clinical data.
const notificationKinds=Object.freeze(['contribution_correction','contribution_validated','contribution_refused','contribution_archived','transfer_accepted','transfer_partial','transfer_refused']);
function safeServiceNotifications(value,scope,params,reviewAllowed){
    const kinds=notificationKinds;
    const validCount=n=>Number.isSafeInteger(n)&&n>=0;
    assert(backupExact(value,['organization_id','service_id','account_id','from_date','truncated','items','pending_transfers','pending_contributions'])&&backupScope(value,scope)&&
        value.account_id===scope.accountId&&params.target_org===scope.organizationId&&params.target_service===scope.serviceId&&validISODate(params.from_date)&&value.from_date===params.from_date&&
        Number.isSafeInteger(params.page_size)&&params.page_size>=1&&params.page_size<=50&&typeof reviewAllowed==='boolean'&&
        typeof value.truncated==='boolean'&&Array.isArray(value.items)&&value.items.length<=params.page_size&&(!value.truncated||value.items.length===params.page_size)&&
        (reviewAllowed?[value.pending_transfers,value.pending_contributions].every(validCount):value.pending_transfers===null&&value.pending_contributions===null),'invalid_response');
    const seen=new Set();let lastTime=Infinity;
    const items=value.items.map(item=>{
        assert(backupExact(item,['kind','object_id','revision','created_at'])&&kinds.includes(item.kind)&&uuid(item.object_id)&&Number.isSafeInteger(item.revision)&&item.revision>=1&&
            (!item.kind.startsWith('transfer_')||item.revision===1)&&backupDate(item.created_at),'invalid_response');
        const time=Date.parse(item.created_at),key=item.kind+':'+item.object_id+':'+item.revision;
        assert(time<=lastTime&&time>=Date.parse(params.from_date+'T00:00:00Z')&&!seen.has(key),'invalid_response');
        seen.add(key);lastTime=time;return Object.freeze({...item});
    });
    return Object.freeze({...value,items:Object.freeze(items)});
}

function safeServiceNotificationPage(value,scope,params,reviewAllowed){
    const fields=['organization_id','service_id','account_id','from_date','truncated','items','pending_transfers','pending_contributions','only_unread','unread_count'];
    assert(backupExact(value,fields)&&typeof value.only_unread==='boolean'&&nonnegative(value.unread_count)&&Array.isArray(value.items)&&value.items.length<=50,'invalid_response');
    const {only_unread,unread_count,...old}=value;
    const items=value.items.map(item=>{
        assert(backupExact(item,['kind','object_id','revision','created_at','read'])&&typeof item.read==='boolean'&&(!only_unread||!item.read),'invalid_response');
        assert(!(item.kind===params.after_kind&&item.object_id===params.after_object&&item.revision===params.after_revision),'invalid_response');
        const {read,...rest}=item;return rest;
    });
    const checked=safeServiceNotifications({...old,items},scope,params,reviewAllowed);
    assert(unread_count>=value.items.filter(item=>!item.read).length,'invalid_response');
    return Object.freeze({...checked,only_unread,unread_count,items:Object.freeze(checked.items.map((item,i)=>Object.freeze({...item,read:value.items[i].read})))});
}
function safeServiceNotificationRange(value,scope,params,reviewAllowed){
    const fields=['organization_id','service_id','account_id','from_date','to_date','read_state_from','truncated','items','pending_transfers','pending_contributions','only_unread','unread_count'];
    assert(backupExact(value,fields)&&validISODate(params.to_date)&&value.to_date===params.to_date&&validISODate(value.read_state_from)&&typeof value.only_unread==='boolean'&&nonnegative(value.unread_count)&&Array.isArray(value.items),'invalid_response');
    const {to_date,read_state_from,only_unread,unread_count,...old}=value;
    const cutoff=Date.parse(read_state_from+'T00:00:00Z'),end=Date.parse(to_date+'T00:00:00Z')+86400000;
    const items=value.items.map(item=>{
        assert(backupExact(item,['kind','object_id','revision','created_at','read'])&&backupDate(item.created_at),'invalid_response');
        const time=Date.parse(item.created_at);
        assert(time<end&&(time<cutoff?item.read===null:typeof item.read==='boolean')&&(!only_unread||item.read===false),'invalid_response');
        assert(!(item.kind===params.after_kind&&item.object_id===params.after_object&&item.revision===params.after_revision),'invalid_response');
        const {read,...rest}=item;return rest;
    });
    const checked=safeServiceNotifications({...old,items},scope,params,reviewAllowed);
    assert(unread_count>=value.items.filter(item=>item.read===false).length,'invalid_response');
    return Object.freeze({...checked,to_date,read_state_from,only_unread,unread_count,items:Object.freeze(checked.items.map((item,i)=>Object.freeze({...item,read:value.items[i].read})))});
}
function safeRestoreReceiptRows(rows,scope,{target_request=null,after_request=null,page_size=20}={}){
    assert(Array.isArray(rows)&&Number.isSafeInteger(page_size)&&page_size>=1&&page_size<=50&&rows.length<=page_size&&(!target_request||rows.length<=1),'invalid_response');
    const seen=new Set();
    return Object.freeze(rows.map(row=>{
        assert(backupExact(row,['request_key','receipt'])&&uuid(row.request_key)&&row.request_key!==after_request&&!seen.has(row.request_key)&&(!target_request||row.request_key===target_request),'invalid_response');
        seen.add(row.request_key);
        return Object.freeze({request_key:row.request_key,receipt:safeReceipt(row.receipt,scope)});
    }));
}
function evidenceTextShape(value){
    return typeof value==='string'&&value.length>0&&value.length<=65536&&new TextEncoder().encode(value).byteLength<=65536;
}
function exactEvidence(observation,serialized){
    assert(evidenceTextShape(serialized));
    let value;try{value=JSON.parse(serialized);}catch(_){throw fail('invalid_input');}
    assert(value&&typeof value==='object'&&!Array.isArray(value));
    // Reproject the same observed inputs and scientific fields; exact canonical
    // bytes must match, rejecting extra fields, stale inputs and duplicate keys.
    assert(scientificSnapshot(observation,value.science,value.provenance)===serialized);
    return serialized;
}
async function safeStoredEvidence(value,observation,revision,actor){
    if(value===null)return null;
    try{
        assert(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===6&&['revision','evidence_text','evidence_digest','verification','captured_by','created_at'].every(k=>Object.hasOwn(value,k)));
        assert(Number.isSafeInteger(revision)&&revision>0&&value.revision===revision&&uuid(actor)&&value.captured_by===actor&&value.verification==='client_unverified'&&typeof value.created_at==='string'&&Number.isFinite(Date.parse(value.created_at)));
        assert(typeof value.evidence_digest==='string'&&/^[0-9a-f]{64}$/.test(value.evidence_digest));
        const serialized=exactEvidence(observation,value.evidence_text);
        assert(await scientificDigest(serialized)===value.evidence_digest);
        const body=JSON.parse(serialized);
        return Object.freeze({serialized,digest:value.evidence_digest,appVersion:body.provenance.appVersion,engineVersion:body.science.engineVersion,referenceFamily:body.science.referenceFamily,referenceVersion:body.science.referenceVersion});
    }catch(_){throw fail('invalid_response');}
}
async function transferSubmission(scope,lot,plan,requestKey){
    assert(scope?.kind==='organization'&&uuid(scope.accountId)&&uuid(scope.organizationId)&&uuid(scope.serviceId)&&uuid(lot)&&uuid(requestKey),'forbidden');
    assert(plan&&plan.format==='zscore-personal-transfer-plan'&&plan.version===1&&plan.source==='personal_local'&&plan.source_author==='unverified'&&Object.keys(plan).length===7);
    const dest=plan.destination;
    assert(dest&&Object.keys(dest).length===4&&dest.account_id===scope.accountId&&dest.organization_id===scope.organizationId&&dest.service_id===scope.serviceId&&dest.lot_id===lot,'forbidden');
    const payload=validatedRpc('collab_submit_personal_transfer',{target_org:dest.organization_id,target_service:dest.service_id,target_lot:lot,items:plan.items,request_key:requestKey});
    const body={format:plan.format,version:plan.version,source:plan.source,source_author:plan.source_author,destination:{...dest},items:payload.items};
    const fingerprint=plan.fingerprint;
    assert(typeof fingerprint==='string'&&/^[0-9a-f]{64}$/.test(fingerprint));
    const bytes=new TextEncoder().encode(JSON.stringify(canonicalEvidence(body)));
    assert(bytes.byteLength<=131072);
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    assert(digest===fingerprint);
    for(const item of payload.items){Object.freeze(item.observation);Object.freeze(item);}
    Object.freeze(payload.items);
    return Object.freeze(payload);
}
function validateField(type,value){
    if(type.endsWith('?'))return value===null||validateField(type.slice(0,-1),value);
    if(type.startsWith('optionalText'))return value===''||safeText(value,Number(type.slice(12)));
    if(type.startsWith('text'))return safeText(value,Number(type.slice(4)));
    if(type.startsWith('page'))return Number.isInteger(value)&&value>=1&&value<=Number(type.slice(4));
    switch(type){
    case 'uuid':return uuid(value);
    case 'email':return emailValue(value);
    case 'hex':return typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
    case 'isoDate':return validISODate(value);
    case 'boolean':return typeof value==='boolean';
    case 'notificationKind':return notificationKinds.includes(value);
    case 'backupCipher':return backupCipher(value);
    case 'serviceSegment':return serviceSegmentShape(value);
    case 'activityStatus':return ['submitted','correction','validated','refused','archived'].includes(value);
    case 'activityAction':return ['submit','validate','refuse','request_correction'].includes(value);
    case 'activityOffset':return Number.isInteger(value)&&value>=0&&value<=10000;
    case 'revision':return Number.isSafeInteger(value)&&value>=0;
    case 'positiveRevision':return Number.isSafeInteger(value)&&value>=1;
    case 'contributionAction':return ['edit','submit','request_correction','validate','refuse','archive'].includes(value);
    case 'observation':return observationShape(value);
    case 'fentonObservation':return fentonObservationShape(value);
    case 'fentonResult':return fentonResultShape(value);
    case 'transferItems':return transferItemsShape(value);
    case 'transferOrdinals':return Array.isArray(value)&&value.length<=25&&value.every(v=>Number.isInteger(v)&&v>=1&&v<=25)&&new Set(value).size===value.length;
    case 'evidenceText':return evidenceTextShape(value);
    case 'quota':return Number.isInteger(value)&&value>=1&&value<=10000;
    case 'restoreStatus':return ['active','suspended'].includes(value);
    case 'historyKind':return ['invitations','members','assignments'].includes(value);
    case 'orgDraft':return value&&Object.keys(value).length===3&&validateField('orgRole',value.role)&&validateField('status',value.status)&&validateField('text500',value.reason);
    case 'clinicalDraftChanges':return Array.isArray(value)&&value.length<=25&&new Set(value.map(v=>v?.service_id?.toLowerCase?.())).size===value.length&&value.every(v=>v&&Object.keys(v).length===4&&uuid(v.service_id)&&validateField('revision',v.expected_service_revision)&&validateField('revision',v.expected_revision)&&validateField('permissions',v.permissions)&&(!(v.permissions.review||v.permissions.export||v.permissions.restore)||v.permissions.read_all));
    case 'draftAssignments':return Array.isArray(value)&&(value.length===0||validateField('managementAssignmentChanges',value));
    case 'managementAssignmentChanges':return Array.isArray(value)&&value.length>=1&&value.length<=25&&new Set(value.map(v=>v?.service_id?.toLowerCase?.())).size===value.length&&value.every(v=>v&&Object.keys(v).length===4&&uuid(v.service_id)&&['reader','contributor','manager'].includes(v.role)&&['active','suspended','revoked'].includes(v.status)&&Number.isSafeInteger(v.expected_revision)&&v.expected_revision>=0&&(v.expected_revision>0||v.status==='active'));
    case 'assignmentChanges':return Array.isArray(value)&&value.length>=1&&value.length<=25&&new Set(value.map(v=>v?.service_id)).size===value.length&&value.every(v=>v&&Object.keys(v).length===4&&uuid(v.service_id)&&['reader','contributor','manager'].includes(v.role)&&['active','suspended'].includes(v.status)&&Number.isSafeInteger(v.expected_revision)&&v.expected_revision>=0);
    case 'directoryRole':return ['owner','admin','member'].includes(value);
    case 'orgRole':return ['admin','member'].includes(value);
    case 'serviceRole':return ['manager','contributor','reader'].includes(value);
    case 'status':return ['active','suspended','revoked'].includes(value);
    case 'decision':return ['accept','cancel'].includes(value);
    case 'permissions':return value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===permissionsKeys.length&&permissionsKeys.every(k=>Object.hasOwn(value,k)&&typeof value[k]==='boolean');
    default:return false;
    }
}
function validatedRpc(name,args){
    assert(Object.hasOwn(rpcFields,name),'unsupported_operation');
    assert(args!==null&&typeof args==='object'&&!Array.isArray(args));
    const spec=rpcFields[name],keys=Object.keys(spec);
    assert(Object.keys(args).length===keys.length&&keys.every(k=>Object.hasOwn(args,k)&&validateField(spec[k],args[k])));
    if(name==='collab_service_notification_page'||name==='collab_service_notification_range')assert([args.after_kind,args.after_object,args.after_revision].every(v=>v===null)||[args.after_kind,args.after_object,args.after_revision].every(v=>v!==null));
    if(name==='collab_service_notification_range'){const days=(Date.parse(args.to_date)-Date.parse(args.from_date))/86400000;assert(days>=0&&days<366);}
    if(name==='collab_service_restore_receipts')assert(args.target_request===null||args.after_request===null);
    if(name==='collab_service_activity'||name==='collab_service_activity_detail'||name==='collab_organization_management_overview'){const days=(Date.parse(args.to_date)-Date.parse(args.from_date))/86400000;assert(days>0&&days<=366);}
    if(name==='collab_change_shared_contribution'||name==='collab_change_shared_contribution_in_lot'){
        assert(args.operation==='edit'?args.new_observation!==null:args.new_observation===null);
        assert(args.operation==='submit'?args.reason===null:args.reason!==null);
    }
    if(name==='collab_write_evidenced_observation'){
        const create=args.target_contribution===null;
        assert(create?args.expected_revision===0&&args.subject_key!==null&&args.visit_key!==null&&args.reason===null:args.expected_revision>=1&&args.subject_key===null&&args.visit_key===null&&args.reason!==null);
        exactEvidence(args.observation,args.evidence_text);
    }
    if(name==='collab_write_fenton_observation'){
        const create=args.target_contribution===null;
        assert(create?args.expected_revision===0&&args.subject_key!==null&&args.visit_key!==null&&args.reason===null:args.expected_revision>=1&&args.subject_key===null&&args.visit_key===null&&args.reason!==null);
        const expectedMode=args.observation.growthProfile==='fenton-birthsize'?'birthsize':'growth';
        assert(args.fenton_result.fentonMode===expectedMode&&args.fenton_result.gaDays===args.observation.postmenstrualDays);
    }
    if(name==='collab_apply_member_edit'){assert(args.org_change!==null||args.changes.length>0);assert(args.changes.length>0?args.assignment_reason!==null:args.assignment_reason===null);if(args.org_change&&args.changes.length&&args.org_change.status!=='active')assert(args.changes.every(v=>v.status==='suspended'||v.status==='revoked'));}
    if(name==='collab_apply_member_edit_v2'){assert(args.org_change!==null||args.changes.length>0||args.clinical_changes.length>0);assert(args.changes.length||args.clinical_changes.length?args.assignment_reason!==null:args.assignment_reason===null);if(args.org_change&&args.org_change.status!=='active'){assert(args.clinical_changes.length===0&&args.changes.every(v=>v.status==='suspended'||v.status==='revoked'));}for(const item of args.clinical_changes){const change=args.changes.find(v=>v.service_id.toLowerCase()===item.service_id.toLowerCase());if(change)assert(change.status==='active'&&change.expected_revision===item.expected_service_revision);else assert(item.expected_service_revision>0);}}
    // Snapshot caller-owned observations, transfer items and permissions before any await.
    return Object.fromEntries(keys.map(k=>[k,spec[k]==='permissions'?Object.fromEntries(permissionsKeys.map(p=>[p,args[k][p]])):['observation','observation?','fentonObservation'].includes(spec[k])&&args[k]!==null?Object.fromEntries(Object.entries(args[k])):spec[k]==='fentonResult'?JSON.parse(JSON.stringify(args[k])):spec[k]==='transferItems'?args[k].map(item=>({subject_key:item.subject_key,visit_key:item.visit_key,observation:{...item.observation}})):spec[k]==='clinicalDraftChanges'?args[k].map(v=>({...v,permissions:{...v.permissions}})):spec[k]==='draftAssignments'?args[k].map(v=>({...v})):spec[k]==='orgDraft?'&&args[k]!==null?{...args[k]}:spec[k]==='transferOrdinals'?[...args[k]].sort((a,b)=>a-b):spec[k]==='serviceSegment'?{...args[k],counts:args[k].counts===null?null:{...args[k].counts}}:args[k]]));
}
// A recovery capsule is NOT a service backup or a personal archive.
// Initially only create operations are supported: the create RPC binds the lot
// on the server, whereas a change RPC currently identifies only the service and record.
const recoveryMagic='ZSCORECOLLABREC1\n',recoveryMagicV2='ZSCORECOLLABREC2\n',recoveryMaxBytes=262144;
function recoveryItem(scope,lot,item){
    assert(scope?.kind==='organization'&&[scope.accountId,scope.organizationId,scope.serviceId,lot].every(uuid),'forbidden');
    assert(item&&typeof item==='object'&&!Array.isArray(item)&&Object.keys(item).length===6&&['account','org','service','lot','name','payload'].every(k=>Object.hasOwn(item,k)));
    assert(item.account===scope.accountId&&item.org===scope.organizationId&&item.service===scope.serviceId&&item.lot===lot,'forbidden');
    assert(item.name==='collab_create_shared_contribution'||item.name==='collab_write_evidenced_observation'&&item.payload?.target_contribution===null);
    const payload=validatedRpc(item.name,item.payload);
    assert(payload.target_org===scope.organizationId&&payload.target_service===scope.serviceId&&payload.target_lot===lot,'forbidden');
    Object.freeze(payload.observation);
    return Object.freeze({account:item.account,org:item.org,service:item.service,lot:item.lot,name:item.name,payload:Object.freeze(payload)});
}
// Tab-only recovery extends the existing file creation contract; never allow an
// operation whose server RPC does not bind the original lot.
function sessionRecoveryItem(scope,lot,item){
    if(item?.name==='collab_create_shared_contribution'||item?.name==='collab_write_evidenced_observation'&&item.payload?.target_contribution===null)return recoveryItem(scope,lot,item);
    assert(scope?.kind==='organization'&&[scope.accountId,scope.organizationId,scope.serviceId,lot].every(uuid),'forbidden');
    assert(item&&typeof item==='object'&&!Array.isArray(item));
    const transfer=['collab_submit_personal_transfer','collab_review_personal_transfer'].includes(item.name);
    assert(transfer||item.name==='collab_write_evidenced_observation'&&item.payload?.target_contribution!==null);
    const fields=['account','org','service','lot','name','payload',...(transfer?['count']:[])];
    assert(Object.keys(item).length===fields.length&&fields.every(k=>Object.hasOwn(item,k)));
    assert(item.account===scope.accountId&&item.org===scope.organizationId&&item.service===scope.serviceId&&item.lot===lot,'forbidden');
    const payload=validatedRpc(item.name,item.payload);
    assert(payload.target_org===scope.organizationId&&payload.target_service===scope.serviceId&&payload.target_lot===lot,'forbidden');
    if(transfer){
        assert(Number.isSafeInteger(item.count)&&item.count>=1&&item.count<=25);
        if(item.name==='collab_submit_personal_transfer'){
            assert(payload.items.length===item.count);
            for(const v of payload.items){Object.freeze(v.observation);Object.freeze(v);}Object.freeze(payload.items);
        }else{
            assert(payload.accepted_ordinals.every(n=>n<=item.count));Object.freeze(payload.accepted_ordinals);
        }
    }else Object.freeze(payload.observation);
    return Object.freeze({account:item.account,org:item.org,service:item.service,lot:item.lot,name:item.name,...(transfer?{count:item.count}:{}),payload:Object.freeze(payload)});
}
function recoveryCrypto(){
    const implementation=typeof module!=='undefined'&&module.exports?require('./encrypted-backup.js').EncryptedBackup:globalThis.EncryptedBackup;
    assert(implementation&&typeof implementation.encrypt==='function'&&typeof implementation.decrypt==='function','recovery_invalid');
    return implementation;
}
async function sealClinicalRecovery(scope,lot,item,password){
    const checked=sessionRecoveryItem(scope,lot,item);
    const body=JSON.stringify(canonicalEvidence({format:'zscore-clinical-operation-recovery',version:2,item:checked}));
    assert(new TextEncoder().encode(body).byteLength<recoveryMaxBytes-4096);
    let encrypted;
    try{encrypted=await recoveryCrypto().encrypt(new Blob([body]),password);}catch(_){throw fail('recovery_invalid');}
    assert(encrypted.size+recoveryMagicV2.length<=recoveryMaxBytes,'recovery_invalid');
    return new Blob([recoveryMagicV2,encrypted],{type:'application/octet-stream'});
}
async function openClinicalRecovery(scope,lot,file,password){
    assert(file instanceof Blob&&file.size>recoveryMagic.length&&file.size<=recoveryMaxBytes,'recovery_invalid');
    const magic=await file.slice(0,recoveryMagic.length).text();
    assert(magic===recoveryMagic||magic===recoveryMagicV2,'recovery_invalid');
    let body;
    try{
        const plain=await recoveryCrypto().decrypt(file.slice(recoveryMagic.length),password);
        assert(plain.size<recoveryMaxBytes);
        body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await plain.arrayBuffer()));
    }catch(_){throw fail('recovery_invalid');}
    assert(body&&Object.keys(body).length===3&&Object.hasOwn(body,'item'),'recovery_invalid');
    if(magic===recoveryMagic){
        assert(body.format==='zscore-clinical-create-recovery'&&body.version===1,'recovery_invalid');
        return recoveryItem(scope,lot,body.item);
    }
    assert(body.format==='zscore-clinical-operation-recovery'&&body.version===2,'recovery_invalid');
    return sessionRecoveryItem(scope,lot,body.item);
}
// The only persistent data are a hashed scope, a random CAS token and the
// encrypted operation file. No auth session, password or decryption key.
class IndexedRecoveryStore {
    static open(){
        return new Promise((resolve,reject)=>{
            if(!globalThis.indexedDB){reject(fail('recovery_storage'));return;}
            const req=indexedDB.open('ZScoreNiger-encrypted-operation-v1',1);
            req.onupgradeneeded=()=>req.result.createObjectStore('pending',{keyPath:'slot'});
            req.onerror=req.onblocked=()=>reject(fail('recovery_storage'));
            req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(new IndexedRecoveryStore(db));};
        });
    }
    constructor(db){this.db=db;}
    close(){this.db.close();}
    #run(slot,mode,operation){
        return new Promise((resolve,reject)=>{
            let tx;try{tx=this.db.transaction(['pending'],mode);}catch(_){reject(fail('recovery_storage'));return;}
            let result,failed=null;
            const store=tx.objectStore('pending'),req=store.get(slot);
            req.onsuccess=()=>{try{result=operation(store,req.result??null);}catch(e){failed=e;tx.abort();}};
            tx.oncomplete=()=>resolve(result);
            tx.onerror=tx.onabort=()=>reject(failed||fail('recovery_storage'));
        });
    }
    read(slot){return this.#run(slot,'readonly',(_,old)=>old);}
    insert(record){return this.#run(record.slot,'readwrite',(store,old)=>{if(old)return old;store.add(record);return record;});}
    remove(slot,token){return this.#run(slot,'readwrite',(store,old)=>{if(!old)return true;if(old.token!==token)return false;store.delete(slot);return true;});}
}
class DurableClinicalRecovery {
    static async slot(scope,lot){
        assert(scope?.kind==='organization'&&[scope.accountId,scope.organizationId,scope.serviceId,lot].every(uuid),'forbidden');
        return scientificDigest(JSON.stringify(['zscore-pending-operation-v1',scope.accountId,scope.organizationId,scope.serviceId,lot]));
    }
    static async using(fn){const store=await IndexedRecoveryStore.open();try{return await fn(store);}finally{store.close();}}
    static checkedRecord(record,slot){
        if(record===null)return null;
        assert(record&&Object.keys(record).length===3&&record.slot===slot&&uuid(record.token)&&record.blob instanceof Blob&&record.blob.size>0&&record.blob.size<=recoveryMaxBytes,'recovery_invalid');
        return record;
    }
    static async status(store,scope,lot){
        const slot=await this.slot(scope,lot);
        return !!this.checkedRecord(await store.read(slot),slot);
    }
    static async load(store,scope,lot,password){
        const slot=await this.slot(scope,lot),record=this.checkedRecord(await store.read(slot),slot);
        if(!record)return null;
        return {item:await openClinicalRecovery(scope,lot,record.blob,password),token:record.token};
    }
    static sameItem(scope,lot,a,b){return JSON.stringify(canonicalEvidence(sessionRecoveryItem(scope,lot,a)))===JSON.stringify(canonicalEvidence(sessionRecoveryItem(scope,lot,b)));}
    static async prepare(store,scope,lot,item,password){
        const slot=await this.slot(scope,lot),checked=sessionRecoveryItem(scope,lot,item);
        let record=this.checkedRecord(await store.read(slot),slot);
        if(!record&&password==null)return null;
        assert(typeof password==='string'&&password.length>=12&&new TextEncoder().encode(password).length<=1024,'pending_request');
        if(!record){
            const candidate={slot,token:crypto.randomUUID(),blob:await sealClinicalRecovery(scope,lot,checked,password)};
            record=this.checkedRecord(await store.insert(candidate),slot);
            if(record.token===candidate.token)return record.token;
        }
        const original=await openClinicalRecovery(scope,lot,record.blob,password);
        assert(this.sameItem(scope,lot,original,checked),'pending_request');
        return record.token;
    }
    static async acknowledge(store,scope,lot,token){
        assert(uuid(token),'recovery_invalid');
        return store.remove(await this.slot(scope,lot),token);
    }
}

// H24 multi-operation recovery. Independent of the v1 single-operation DB:
// no upgrade, deletion, or migration of existing pending work. Each queued
// operation is individually authenticated and encrypted, not one large Blob.
// Only opaque hashes, sequence numbers and random CAS tokens remain clear.
const queueMagic='ZSCORECOLLABQUEUE1\n';
function queueOperation(scope,lot,item){
    if(item?.name!=='collab_change_shared_contribution')return sessionRecoveryItem(scope,lot,item);
    assert(scope?.kind==='organization'&&[scope.accountId,scope.organizationId,scope.serviceId,lot].every(uuid),'forbidden');
    assert(backupExact(item,['account','org','service','lot','name','payload']));
    assert(item.account===scope.accountId&&item.org===scope.organizationId&&item.service===scope.serviceId&&item.lot===lot,'forbidden');
    const payload=validatedRpc(item.name,item.payload);
    // Scientific edits must use the existing evidence-bearing RPC.
    assert(payload.target_org===scope.organizationId&&payload.target_service===scope.serviceId,'forbidden');
    assert(payload.operation!=='edit','invalid_input');
    return Object.freeze({...item,payload:Object.freeze(payload)});
}
async function scopedClinicalTransport(client,scope,lot,item){
    const checked=queueOperation(scope,lot,item);
    const name=checked.name==='collab_change_shared_contribution'?'collab_change_shared_contribution_in_lot':checked.name;
    const payload=name===checked.name?checked.payload:{...checked.payload,target_lot:lot};
    return client.rpc(name,validatedRpc(name,payload));
}
class IndexedClinicalQueue {
    static open(){
        return new Promise((resolve,reject)=>{
            if(!globalThis.indexedDB||!globalThis.IDBKeyRange){reject(fail('recovery_storage'));return;}
            const req=indexedDB.open('ZScoreNiger-encrypted-queue-v1',1);
            let failed=false;
            req.onupgradeneeded=()=>{
                const db=req.result,entries=db.createObjectStore('entries',{keyPath:['scope','sequence']});
                entries.createIndex('request',['scope','requestHash'],{unique:true});
                db.createObjectStore('counters',{keyPath:'scope'});
            };
            req.onerror=req.onblocked=()=>{failed=true;reject(fail('recovery_storage'));};
            req.onsuccess=()=>{const db=req.result;if(failed){db.close();return;}db.onversionchange=()=>db.close();resolve(new IndexedClinicalQueue(db));};
        });
    }
    constructor(db){this.db=db;}
    close(){this.db.close();}
    static range(scope){return IDBKeyRange.bound([scope,1],[scope,Number.MAX_SAFE_INTEGER]);}
    #run(mode,fn){
        return new Promise((resolve,reject)=>{
            let tx;try{tx=this.db.transaction(['entries','counters'],mode);}catch(_){reject(fail('recovery_storage'));return;}
            let result,error=null;
            const done=v=>{result=v;};
            const abort=e=>{error=e;try{tx.abort();}catch(_){reject(e);}};
            const read=(request,callback)=>{request.onsuccess=()=>{try{callback(request.result??null);}catch(e){abort(e);}};};
            tx.oncomplete=()=>resolve(result);
            tx.onerror=tx.onabort=()=>reject(error||fail('recovery_storage'));
            try{fn(tx.objectStore('entries'),tx.objectStore('counters'),read,done);}catch(e){abort(e);}
        });
    }
    peek(scope){return this.#run('readonly',(entries,_,read,done)=>read(entries.openCursor(IndexedClinicalQueue.range(scope)),c=>done(c?.value??null)));}
    append(record,expectedHead){
        return this.#run('readwrite',(entries,counters,read,done)=>{
            // Check the actual head in the same transaction as the append.
            // Concurrent first enqueues with differing passwords cannot mix.
            read(entries.openCursor(IndexedClinicalQueue.range(record.scope)),cursor=>{
                const head=cursor?.value??null;
                assert((head?.token??null)===expectedHead,'queue_changed');
                read(entries.index('request').get([record.scope,record.requestHash]),existing=>{
                    if(existing){done(existing);return;}
                    read(counters.get(record.scope),counter=>{
                        const sequence=counter?counter.next:1;
                        assert(Number.isSafeInteger(sequence)&&sequence>=1&&sequence<Number.MAX_SAFE_INTEGER,'recovery_storage');
                        const next={...record,sequence};
                        entries.add(next);counters.put({scope:record.scope,next:sequence+1});done(next);
                    });
                });
            });
        });
    }
    removeHead(scope,sequence,token,requestHash){
        return this.#run('readwrite',(entries,_,read,done)=>read(entries.openCursor(IndexedClinicalQueue.range(scope)),cursor=>{
            const head=cursor?.value;
            if(!head||head.sequence!==sequence||head.token!==token||head.requestHash!==requestHash){done(false);return;}
            cursor.delete();done(true);
        }));
    }
}
class DurableClinicalQueue {
    static async slot(scope,lot){
        assert(scope?.kind==='organization'&&[scope.accountId,scope.organizationId,scope.serviceId,lot].every(uuid),'forbidden');
        return scientificDigest(JSON.stringify(['zscore-operation-queue-v1',scope.accountId,scope.organizationId,scope.serviceId,lot]));
    }
    static requestHash(slot,key){assert(uuid(key),'recovery_invalid');return scientificDigest(JSON.stringify(['zscore-operation-request-v1',slot,key]));}
    static async using(fn){const store=await IndexedClinicalQueue.open();try{return await fn(store);}finally{store.close();}}
    static password(value){assert(typeof value==='string'&&value.length>=12&&new TextEncoder().encode(value).length<=1024,'recovery_invalid');}
    static record(value,slot){
        if(value===null)return null;
        assert(backupExact(value,['scope','sequence','token','requestHash','blob'])&&value.scope===slot&&uuid(value.token)&&backupHex(value.requestHash)&&
            Number.isSafeInteger(value.sequence)&&value.sequence>=1&&value.blob instanceof Blob&&value.blob.size>queueMagic.length&&value.blob.size<=recoveryMaxBytes,'recovery_invalid');
        return value;
    }
    static async seal(scope,lot,item,password){
        this.password(password);const checked=queueOperation(scope,lot,item);
        const body=JSON.stringify(canonicalEvidence({format:'zscore-clinical-queue-operation',version:1,item:checked}));
        assert(new TextEncoder().encode(body).byteLength<recoveryMaxBytes-4096,'recovery_invalid');
        let encrypted;try{encrypted=await recoveryCrypto().encrypt(new Blob([body]),password);}catch(_){throw fail('recovery_invalid');}
        assert(encrypted.size+queueMagic.length<=recoveryMaxBytes,'recovery_invalid');
        return new Blob([queueMagic,encrypted],{type:'application/octet-stream'});
    }
    static async openRecord(scope,lot,slot,value,password){
        this.password(password);const record=this.record(value,slot);if(!record)return null;
        let parsed;
        try{
            assert(await record.blob.slice(0,queueMagic.length).text()===queueMagic,'recovery_invalid');
            const body=await recoveryCrypto().decrypt(record.blob.slice(queueMagic.length),password);
            assert(body.size<recoveryMaxBytes,'recovery_invalid');
            parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await body.arrayBuffer()));
            assert(backupExact(parsed,['format','version','item'])&&parsed.format==='zscore-clinical-queue-operation'&&parsed.version===1,'recovery_invalid');
        }catch(_){throw fail('recovery_invalid');}
        const item=queueOperation(scope,lot,parsed.item);
        assert(await this.requestHash(slot,item.payload.request_key)===record.requestHash,'recovery_invalid');
        return Object.freeze({item,sequence:record.sequence,token:record.token,requestHash:record.requestHash});
    }
    static async status(store,scope,lot){return !!this.record(await store.peek(await this.slot(scope,lot)),await this.slot(scope,lot));}
    static async peek(store,scope,lot,password){
        const slot=await this.slot(scope,lot);
        return this.openRecord(scope,lot,slot,await store.peek(slot),password);
    }
    static async enqueue(store,scope,lot,item,password,{requireEmpty=false}={}){
        this.password(password);assert(typeof requireEmpty==='boolean','invalid_input');
        const slot=await this.slot(scope,lot),checked=queueOperation(scope,lot,item),requestHash=await this.requestHash(slot,checked.payload.request_key);
        const head=this.record(await store.peek(slot),slot);
        if(requireEmpty)assert(head===null,'pending_request');
        // Confirm the existing passphrase before adding anything to this scope.
        if(head)await this.openRecord(scope,lot,slot,head,password);
        const candidate={scope:slot,token:crypto.randomUUID(),requestHash,blob:await this.seal(scope,lot,checked,password)};
        const saved=await store.append(candidate,head?.token??null);
        const original=await this.openRecord(scope,lot,slot,saved,password);
        assert(JSON.stringify(canonicalEvidence(original.item))===JSON.stringify(canonicalEvidence(checked)),'pending_request');
        return original;
    }
    // One explicit replay, not unattended synchronization. The caller must
    // validate the operation-specific authoritative response before deletion.
    // Network loss / revocation / invalid response leave the head unchanged.
    static async replayNext(store,client,scope,lot,password,{confirmed=false,active=()=>true,verify,expectedToken=null,authorize=()=>true,dispatch=null}={}){
        assert(confirmed===true&&typeof active==='function'&&typeof verify==='function'&&typeof authorize==='function'&&(dispatch===null||typeof dispatch==='function')&&(expectedToken===null||uuid(expectedToken)),'invalid_input');
        const bound=Object.freeze({...scope}),slot=await this.slot(bound,lot);
        const current=()=>assert(active()&&client?.state?.phase==='ready'&&client.state.accountId===bound.accountId,'forbidden');
        current();
        const entry=await this.openRecord(bound,lot,slot,await store.peek(slot),password);
        if(!entry){assert(expectedToken===null,'queue_changed');return null;}
        assert(expectedToken===null||entry.token===expectedToken,'queue_changed');
        current();assert(await authorize(entry.item)===true,'forbidden');current();
        const response=await (dispatch?dispatch(entry.item):client.rpc(entry.item.name,entry.item.payload));current();
        assert(await verify(response,entry.item)===true,'invalid_response');current();
        // A confirmed remote write remains confirmed even if local storage
        // cleanup fails. The retained head must still block the next write.
        let removed=false;
        try{removed=await store.removeHead(slot,entry.sequence,entry.token,entry.requestHash);}catch(_){/* keep the confirmed response */}
        // Another tab may already have acknowledged the same request. It must
        // never cause this tab to delete the following operation.
        return Object.freeze({response,requestKey:entry.item.payload.request_key,sequence:entry.sequence,removed});
    }
}

// Read-only endpoints whose deployed SQL enforces session_ok(true) and scope.
const verifiedReadNames=new Set(['collab_list_my_organizations','collab_list_my_services','collab_service_catalog','collab_service_catalog_page','collab_my_pending_invitation_count','collab_my_pending_invitation_details','collab_invitation_numbered_page','collab_invitation_recent_history_page','collab_organization_history_page','collab_member_management_page','collab_list_ownership_offers','collab_organization_management_overview','collab_my_display_name','collab_service_activity','collab_service_activity_detail','collab_service_notification_page','collab_service_notification_range','collab_list_shared_lots','collab_service_workspace_context','collab_member_edit_assignment_page_v2']);
const VERIFIED_READ_WINDOW_MS=15000;
// Abandon only an explicitly lease-only read. The SDK may settle later even
// after abortSignal(); its result is never consumed and cannot modify client
// state. Auth inspections, mutations and uncertain receipts cannot use this.
function abortableSpeculativeRead(work,signal){
    if(!signal)return work();
    signal.throwIfAborted();
    return new Promise((resolve,reject)=>{
        const abort=()=>reject(signal.reason);
        signal.addEventListener('abort',abort,{once:true});
        Promise.resolve().then(()=>{signal.throwIfAborted();return work();}).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
    });
}
class CollaborationClient {
    #factory;#key;#sdk=null;#state=Object.freeze({phase:'signed_out',accountId:null,aal:null});#busy=false;#recovery=false;#enrollment=null;#accountEmail=null;#emailSnapshot=null;#storage=null;#authStore=null;#idleSdk=null;#idleStore=null;#readVerification=null;#reuseVerifiedReads;#readClock;
    constructor({createClient,publishableKey,authStorage=null,reuseVerifiedReads=false,readClock=()=>performance.now()}={}){
        assert(typeof createClient==='function','sdk_unavailable');
        assert(typeof publishableKey==='string'&&/^sb_publishable_[A-Za-z0-9_-]{16,256}$/.test(publishableKey),'invalid_public_key');
        this.#factory=createClient;this.#key=publishableKey;this.#reuseVerifiedReads=reuseVerifiedReads===true;this.#readClock=readClock;
        this.#storage=authStorage&&['getItem','setItem','removeItem'].every(k=>typeof authStorage[k]==='function')?authStorage:null;
    }
    get state(){return this.#state;}
    get accountEmail(){return this.#state.accountId?this.#accountEmail:null;}
    get emailContextSnapshot(){return this.#state.phase==='ready'&&this.#emailSnapshot?.accountId===this.#state.accountId?this.#emailSnapshot:null;}
    #set(phase,accountId=null,aal=null){this.#state=Object.freeze({phase,accountId,aal});return this.#state;}
    get hasStoredSession(){try{return !!this.#storage?.getItem(COLLAB_AUTH_STORAGE_KEY);}catch{return false;}}
    #client(persistent=false){
        if(!this.#sdk){
            const persist=Boolean(persistent&&this.#storage);
            if(persist&&this.#idleSdk){this.#sdk=this.#idleSdk;this.#authStore=this.#idleStore;this.#idleSdk=null;this.#idleStore=null;this.#authStore.resume();return this.#sdk;}
            this.#authStore=persist?scopedAuthStorage(this.#storage):null;
            const auth={persistSession:persist,autoRefreshToken:persist,detectSessionInUrl:false,flowType:'pkce'};
            if(persist){auth.storageKey=COLLAB_AUTH_STORAGE_KEY;auth.storage=this.#authStore.adapter;}
            this.#sdk=this.#factory(ZSCORE_COLLAB_URL,this.#key,{auth});
        }
        return this.#sdk;
    }
    #clearSavedSession(){if(this.#storage)for(const key of COLLAB_AUTH_KEYS)try{this.#storage.removeItem(key);}catch{}}
    #discard({preserveStored=false,reuseConfirmed=false}={}){
        const sdk=this.#sdk,store=this.#authStore;this.#readVerification=null;this.#sdk=null;this.#authStore=null;this.#recovery=false;this.#enrollment=null;this.#accountEmail=null;this.#emailSnapshot=null;this.#set('signed_out');
        store?.close(preserveStored);
        if(reuseConfirmed&&sdk&&store&&!this.#idleSdk){this.#idleSdk=sdk;this.#idleStore=store;return;}
        try{const cleanup=typeof sdk?.auth?.dispose==='function'?sdk.auth.dispose():sdk?.auth?.stopAutoRefresh?.();Promise.resolve(cleanup).catch(()=>{});}catch{}
    }
    async restoreSession(){
        return this.#exclusive(async()=>{
            this.#signedOut();
            if(!this.hasStoredSession)return this.#state;
            const sdk=this.#client(true);
            try{
                const stored=await this.#timed('auth.restore.getSession',()=>this.#authResult(sdk.auth.getSession()));
                if(!stored?.session){this.#discard();return this.#state;}
                // The local record is never proof of identity. Refresh also checks revocation.
                const refreshed=await this.#timed('auth.restore.refreshSession',()=>this.#authResult(sdk.auth.refreshSession()));
                assert(refreshed?.session,'unverified_session');
                return await this.#inspect();
            }catch(e){this.#discard({preserveStored:e?.code==='network_unavailable'||e?.code==='rate_limited'});throw e;}
        });
    }
    async #exclusive(fn,retainReadVerification=false){
        assert(!this.#busy,'operation_in_progress');
        if(!retainReadVerification)this.#readVerification=null;
        this.#busy=true;
        try{return await fn();}catch(e){this.#readVerification=null;throw e;}finally{this.#busy=false;}
    }
    // Local session is a bearer-continuity check, never independent identity proof.
    async #readBinding(){
        if(!this.#reuseVerifiedReads||typeof this.#sdk?.auth?.getSession!=='function')return null;
        try{const {session}=await this.#authResult(this.#sdk.auth.getSession());
            if(session?.user?.id!==this.#state.accountId||typeof session.access_token!=='string'||!session.access_token||!Number.isFinite(session.expires_at)||session.expires_at*1000-Date.now()<=5000)return null;
            return session.access_token;
        }catch(_){return null;}
    }
    // Scheduling hint only: the bearer and server authorization are still
    // checked by the exclusive read gate. Background work never renews the lease.
    get canReadAhead(){
        const lease=this.#readVerification,now=this.#readClock();
        return !!(this.#reuseVerifiedReads&&lease&&lease.sdk===this.#sdk&&lease.state===this.#state&&this.#state.phase==='ready'&&now>=lease.at&&now-lease.at<VERIFIED_READ_WINDOW_MS);
    }
    async #readIdentity(forceFresh=false,leaseOnly=false,signal=null){
        if(leaseOnly&&!this.canReadAhead)throw fail('speculation_deferred');
        const before=await abortableSpeculativeRead(()=>this.#readBinding(),leaseOnly?signal:null),lease=this.#readVerification,now=this.#readClock();
        if(!forceFresh&&before&&lease&&lease.sdk===this.#sdk&&lease.state===this.#state&&lease.token===before&&this.#state.phase==='ready'&&now>=lease.at&&now-lease.at<VERIFIED_READ_WINDOW_MS)return {state:this.#state,binding:before};
        if(leaseOnly)throw fail('speculation_deferred');
        this.#readVerification=null;
        const state=await this.#inspect({freshReadFactors:!!before&&!forceFresh}),after=await this.#readBinding();
        if(before&&before!==after)throw fail('unverified_session');
        if(before&&after&&state.phase==='ready'){this.#readVerification={sdk:this.#sdk,state,token:after,at:this.#readClock()};return {state,binding:after};}
        return {state,binding:null};
    }
    async #confirmReadBinding(binding){
        if(binding&&await this.#readBinding()!==binding)throw fail('unverified_session');
    }
    async #authResult(promise){
        let result;try{result=await promise;}catch(e){throw authError(e);}
        if(result?.error)throw authError(result.error);
        assert(result&&Object.hasOwn(result,'data'),'authentication_failed');return result.data;
    }
    async #hasVerifiedFactor(sdk){
        const factors=await this.#authResult(sdk.auth.mfa.listFactors());
        const all=factors?.all??factors?.totp;
        assert(Array.isArray(all),'invalid_response');
        return all.some(f=>f?.status==='verified');
    }
    async #timed(label,fn){const start=globalThis.ZScorePerformanceAudit===true?performance.now():null;try{return await fn();}finally{if(start!==null)try{console.debug('[ZScore perf]',label,Math.round(performance.now()-start));}catch(_){}}}
    async #inspect({freshReadFactors=false}={}){
        this.#readVerification=null;
        const sdk=this.#client();
        try{
            const {user}=await this.#timed('auth.getUser',()=>this.#authResult(sdk.auth.getUser()));
            assert(uuid(user?.id)&&user.email_confirmed_at&&!user.is_anonymous,'unverified_session');
            assert(!this.#state.accountId||this.#state.accountId===user.id,'unverified_session');
            const aal=await this.#timed('auth.assurance',()=>this.#authResult(sdk.auth.mfa.getAuthenticatorAssuranceLevel()));
            assert(['aal1','aal2'].includes(aal?.currentLevel),'unverified_session');
            // In the pinned SDK 2.120.0 listFactors() calls getUser() again
            // and classifies user.factors. Only an eligible bearer-bound read
            // can use that same freshly authenticated, well-formed factor list.
            // Missing/malformed data, mixed groups, writes and MFA flows keep
            // the existing independent factor query. The read gate checks the
            // bearer again and every authorized RPC still enforces session_ok.
            const factors=freshReadFactors&&Array.isArray(user.factors)&&user.factors.every(f=>f&&['verified','unverified'].includes(f.status))?user.factors:null;
            const needsFactor=aal.currentLevel==='aal1'&&(factors!==null?factors.some(f=>f.status==='verified'):await this.#timed('auth.factors',()=>this.#hasVerifiedFactor(sdk)));
            this.#accountEmail=emailValue(user.email)?user.email:null;
            const pending=typeof user.new_email==='string'&&user.new_email!==''?user.new_email:null;
            this.#emailSnapshot=this.#accountEmail&&(pending===null||emailValue(pending))?Object.freeze({accountId:user.id,current:this.#accountEmail,pending}):null;
            return this.#set(this.#recovery?'recovery':needsFactor?'mfa_required':'ready',user.id,aal.currentLevel);
        }catch(e){this.#discard({preserveStored:e?.code==='network_unavailable'||e?.code==='rate_limited'});throw e;}
    }
    #signedOut(){assert(this.#state.phase==='signed_out','sign_out_first');}
    async signUp(email,password,language='fr',captchaToken){
        assert(captchaToken==null||(typeof captchaToken==='string'&&captchaToken.length>0&&captchaToken.length<=4096),'invalid_input');
        assert(emailValue(email)&&passwordValue(password)&&['fr','en','ar'].includes(language));
        return this.#exclusive(async()=>{
            this.#signedOut();
            const sdk=this.#client();
            try{
                const data=await this.#authResult(sdk.auth.signUp({email:email.trim(),password,options:{data:{language},...(captchaToken?{captchaToken}:{})}}));
                if(data?.session){try{await sdk.auth.signOut({scope:'local'});}finally{this.#discard();}throw fail('email_confirmation_required');}
                // Generic response avoids exposing account existence.
                this.#discard();return {phase:'check_email'};
            }catch(e){this.#discard();throw e;}
        });
    }
    async signIn(email,password,captchaToken){
        assert(captchaToken==null||(typeof captchaToken==='string'&&captchaToken.length>0&&captchaToken.length<=4096),'invalid_input');
        assert(emailValue(email)&&passwordValue(password,1));
        return this.#exclusive(async()=>{
            this.#signedOut();
            try{await this.#authResult(this.#client(true).auth.signInWithPassword({email:email.trim(),password,...(captchaToken?{options:{captchaToken}}:{})}));return await this.#inspect();}
            catch(e){this.#discard();throw e;}
        });
    }
    async requestRecovery(email,captchaToken){
        assert(captchaToken==null||(typeof captchaToken==='string'&&captchaToken.length>0&&captchaToken.length<=4096),'invalid_input');
        assert(emailValue(email));
        return this.#exclusive(async()=>{
            this.#signedOut();
            this.#clearSavedSession();
            try{await this.#authResult(this.#client().auth.resetPasswordForEmail(email.trim(),...(captchaToken?[{captchaToken}]:[])));return {phase:'check_email'};}
            finally{this.#discard();}
        });
    }
    async verifyEmailCode(email,code,purpose){
        assert(emailValue(email)&&emailOtpValue(code)&&['signup','recovery'].includes(purpose));
        return this.#exclusive(async()=>{
            this.#signedOut();
            try{
                this.#recovery=purpose==='recovery';
                if(this.#recovery)this.#clearSavedSession();
                await this.#authResult(this.#client(!this.#recovery).auth.verifyOtp({email:email.trim(),token:code,type:purpose==='signup'?'email':'recovery'}));
                return await this.#inspect();
            }catch(e){this.#discard();throw e;}
        });
    }
    async resendConfirmation(email,captchaToken){
        assert(captchaToken==null||(typeof captchaToken==='string'&&captchaToken.length>0&&captchaToken.length<=4096),'invalid_input');
        assert(emailValue(email));
        return this.#exclusive(async()=>{
            this.#signedOut();
            try{await this.#authResult(this.#client().auth.resend({type:'signup',email:email.trim(),...(captchaToken?{options:{captchaToken}}:{})}));return {phase:'check_email'};}
            finally{this.#discard();}
        });
    }
    async listFactors(){
        return this.#exclusive(async()=>{
            assert(this.#state.accountId,'sign_in_required');await this.#inspect();
            const result=await this.#authResult(this.#client().auth.mfa.listFactors());
            return (result?.totp||[]).filter(f=>uuid(f.id)&&f.status==='verified').map(f=>({id:f.id,name:typeof f.friendly_name==='string'?f.friendly_name.slice(0,100):''}));
        });
    }
    async enrollTotp(){
        return this.#exclusive(async()=>{
            assert(this.#state.accountId&&!this.#recovery,'sign_in_required');
            await this.#inspect();
            assert(!this.#enrollment,'enrollment_in_progress');
            const sdk=this.#client(),existing=await this.#authResult(sdk.auth.mfa.listFactors());
            assert(Array.isArray(existing?.all??existing?.totp),'invalid_response');
            assert(!(existing.all??existing.totp).some(f=>f?.status==='verified')||this.#state.aal==='aal2','mfa_required');
            const result=await this.#authResult(sdk.auth.mfa.enroll({factorType:'totp',friendlyName:(existing.all??existing.totp).some(f=>f?.status==='verified')?'Z-Score Niger '+crypto.randomUUID().slice(0,8):'Z-Score Niger'}));
            assert(uuid(result?.id)&&typeof result?.totp?.secret==='string'&&/^[A-Z2-7]{16,128}$/i.test(result.totp.secret),'invalid_factor');
            this.#enrollment=result.id;
            // SVGo may prepend XML declarations and generator comments. Keep only the
            // SVG image, encoded locally; never inject it as markup or request a remote QR.
            const value=result.totp.qr_code;let qr=null;
            if(typeof value==='string'&&value.length<=1048576){
                let svg=value.trim();const prefix=/^data:image\/svg\+xml(?:;utf-8|;charset=utf-8)?,/i;
                if(prefix.test(svg)){svg=svg.replace(prefix,'').trim();if(!svg.startsWith('<'))try{svg=decodeURIComponent(svg);}catch{svg='';}}
                svg=svg.replace(/^\uFEFF/,'').trim();
                // Strip ordinary XML preamble, generator comments and the SVG 1.x external DTD.
                svg=svg.replace(/^(?:(?:<\?xml[^?]*\?>|<!--[\s\S]*?-->|<!DOCTYPE\s+svg\s+PUBLIC\s+"[^"]*"\s+"[^"]*"\s*>|<!DOCTYPE\s+svg\s+SYSTEM\s+"[^"]*"\s*>)\s*)+/i,'');
                if(/^<svg\b/i.test(svg)&&/<\/svg>\s*$/i.test(svg)&&!/<!(?:DOCTYPE|ENTITY)\b/i.test(svg))qr='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
            }
            return {id:result.id,secret:result.totp.secret,...(qr?{qr}:{})};
        });
    }
    async removeVerifiedTotp(targetFactor,proofFactor,code){
        assert(uuid(targetFactor)&&uuid(proofFactor)&&otpValue(code));
        return this.#exclusive(async()=>{
            assert(this.#state.phase==='ready'&&this.#state.aal==='aal2'&&!this.#enrollment,'mfa_required');
            const account=this.#state.accountId,sdk=this.#client();await this.#inspect();assert(this.#state.accountId===account&&this.#state.aal==='aal2','mfa_required');
            const before=await this.#authResult(sdk.auth.mfa.listFactors()),verified=(before?.totp??[]).filter(f=>f.status==='verified');
            assert(verified.some(f=>f.id===targetFactor)&&verified.some(f=>f.id===proofFactor),'invalid_factor');
            const challenge=await this.#authResult(sdk.auth.mfa.challenge({factorId:proofFactor}));assert(uuid(challenge?.id),'invalid_factor');
            await this.#authResult(sdk.auth.mfa.verify({factorId:proofFactor,challengeId:challenge.id,code}));
            await this.#inspect();assert(this.#state.accountId===account&&this.#state.aal==='aal2','mfa_required');
            await this.#authResult(sdk.auth.mfa.unenroll({factorId:targetFactor}));
            // Force fresh authentication after a security-factor change; never retain stale AAL claims.
            let confirmed=false;try{const result=await sdk.auth.signOut({scope:'global'});if(result?.error)throw fail('remote_signout_unconfirmed');confirmed=true;}
            finally{this.#clearSavedSession();this.#discard({reuseConfirmed:confirmed});}
            return {phase:'signed_out'};
        });
    }
    async cancelEnrollment(){
        return this.#exclusive(async()=>{
            assert(this.#enrollment&&this.#state.accountId,'no_enrollment');
            const account=this.#state.accountId,factorId=this.#enrollment;
            await this.#inspect();
            assert(this.#state.accountId===account&&this.#enrollment===factorId&&!this.#recovery,'invalid_factor');
            const sdk=this.#client();
            const reply=await sdk.rpc('collab_cancel_unverified_totp',{target_factor:factorId});
            if(reply?.error)throw rpcError(reply.error);
            if(reply?.data==='challenged'){
                // Preserve the existing supported Auth path after a challenge has been issued.
                // Never silently delete a challenged factor from the managed Auth schema:
                // an in-flight verification could still reference it.
                const factors=await this.#authResult(sdk.auth.mfa.listFactors());
                assert((factors?.all??[]).some(f=>f.id===factorId&&f.status==='unverified'&&f.factor_type==='totp'),'invalid_factor');
                await this.#authResult(sdk.auth.mfa.unenroll({factorId}));
            }else assert(reply?.data==='cancelled','invalid_response');
            this.#enrollment=null;
        });
    }
    async verifyTotp(factorId,code){
        assert(uuid(factorId)&&otpValue(code));
        return this.#exclusive(async()=>{
            assert(this.#state.accountId,'sign_in_required');await this.#inspect();
            const sdk=this.#client();
            if(factorId!==this.#enrollment){
                const result=await this.#authResult(sdk.auth.mfa.listFactors());
                assert((result?.totp||[]).some(f=>f.id===factorId&&f.status==='verified'),'invalid_factor');
            }
            const challenge=await this.#authResult(sdk.auth.mfa.challenge({factorId}));
            assert(uuid(challenge?.id),'invalid_factor');
            await this.#authResult(sdk.auth.mfa.verify({factorId,challengeId:challenge.id,code}));
            if(factorId===this.#enrollment)this.#enrollment=null;
            const state=await this.#inspect();assert(state.aal==='aal2','mfa_required');return state;
        });
    }
    async #emailChangeUser(){
        const account=this.#state.accountId;
        assert(this.#state.phase==='ready'&&account&&!this.#recovery,'mfa_required');
        await this.#inspect();
        assert(this.#state.phase==='ready'&&this.#state.accountId===account,'mfa_required');
        const snapshot=this.emailContextSnapshot;assert(snapshot?.accountId===account,'unverified_session');return snapshot;
    }
    async emailChangeContext(){return this.#exclusive(()=>this.#emailChangeUser());}
    async requestEmailChange(newEmail){
        assert(emailValue(newEmail));const next=newEmail.trim();
        return this.#exclusive(async()=>{
            const before=await this.#emailChangeUser();
            assert(before.current.toLowerCase()!==next.toLowerCase(),'invalid_input');
            // Do not silently replace an outstanding request for a different address.
            assert(before.pending===null||before.pending.toLowerCase()===next.toLowerCase(),'email_change_uncertain');
            await this.#authResult(this.#client().auth.updateUser({email:next}));
            const after=await this.#emailChangeUser();
            assert(after.accountId===before.accountId&&after.current===before.current&&after.pending?.toLowerCase()===next.toLowerCase(),'email_change_uncertain');
            return after;
        });
    }
    async cancelEmailChange(expected){
        assert(expected&&uuid(expected.accountId)&&emailValue(expected.current)&&emailValue(expected.pending));
        return this.#exclusive(async()=>{
            const before=await this.#emailChangeUser();
            assert(before.accountId===expected.accountId&&before.current===expected.current&&before.pending===expected.pending,'email_change_uncertain');
            let response;
            try{response=await this.#client().rpc('collab_cancel_my_email_change',{expected_current:before.current,expected_pending:before.pending});}
            catch(_){throw fail('email_change_uncertain');}
            if(response?.error){if(response.error.code==='40001')throw fail('email_change_uncertain');throw rpcError(response.error);}
            assert(response?.data===true,'email_change_uncertain');
            const after=await this.#emailChangeUser();
            assert(after.accountId===before.accountId&&after.current===before.current&&after.pending===null,'email_change_uncertain');
            return after;
        });
    }
    async confirmEmailChange(side,code,expected){
        assert(['old','new'].includes(side)&&emailOtpValue(code)&&expected&&uuid(expected.accountId)&&emailValue(expected.current)&&emailValue(expected.pending));
        return this.#exclusive(async()=>{
            const before=await this.#emailChangeUser();
            assert(before.accountId===expected.accountId&&before.current===expected.current&&before.pending===expected.pending,'email_change_uncertain');
            const sdk=this.#client(),address=side==='old'?before.current:before.pending;
            let reply;
            try{reply=await this.#authResult(sdk.auth.verifyOtp({email:address,token:code,type:'email_change'}));}
            catch(e){if(e.code==='network_unavailable')throw fail('email_change_uncertain');throw e;}
            // Never use a session returned by an email token to authorize another account.
            if(reply?.user?.id&&reply.user.id!==before.accountId){this.#discard();throw fail('unverified_session');}
            let user;
            try{({user}=await this.#authResult(sdk.auth.getUser()));}catch(e){this.#discard();throw fail('email_change_uncertain');}
            if(user?.id!==before.accountId||!user.email_confirmed_at||!emailValue(user.email)||user.is_anonymous){this.#discard();throw fail('unverified_session');}
            if(user.email.toLowerCase()===before.pending.toLowerCase()&&!user.new_email){
                try{const r=await sdk.auth.signOut({scope:'global'});if(r?.error)throw Error('logout');}
                catch{throw fail('email_changed_remote_signout_unconfirmed');}
                finally{this.#discard();}
                return {completed:true};
            }
            if(user.email!==before.current||user.new_email!==before.pending){this.#discard();throw fail('email_change_uncertain');}
            // The remaining verification uses an authenticated AAL2 session, not a token-only session.
            await this.#inspect();
            assert(this.#state.phase==='ready'&&this.#state.accountId===before.accountId,'mfa_required');
            return {completed:false,context:before};
        });
    }
    async changePassword(password,nonce=null){
        assert(passwordValue(password)&&(nonce===null||(typeof nonce==='string'&&/^(?:\d{6}|\d{8})$/.test(nonce))));
        return this.#exclusive(async()=>{
            assert(this.#state.accountId,'sign_in_required');await this.#inspect();
            const sdk=this.#client();
            if(await this.#hasVerifiedFactor(sdk))assert(this.#state.aal==='aal2','mfa_required');
            const params={password};if(nonce!==null)params.nonce=nonce;
            await this.#authResult(sdk.auth.updateUser(params));
            try{const r=await sdk.auth.signOut({scope:'global'});if(r?.error)throw fail('remote_signout_unconfirmed');}
            catch(_){throw fail('password_changed_remote_signout_unconfirmed');}
            finally{this.#discard();}
            return {phase:'signed_out'};
        });
    }
    async requestReauthentication(){
        return this.#exclusive(async()=>{
            assert(this.#state.accountId,'sign_in_required');await this.#inspect();
            const sdk=this.#client();
            if(await this.#hasVerifiedFactor(sdk))assert(this.#state.aal==='aal2','mfa_required');
            await this.#authResult(sdk.auth.reauthenticate());return {phase:'check_email'};
        });
    }
    async signOut({allDevices=false}={}){
        assert(typeof allDevices==='boolean');
        return this.#exclusive(async()=>{
            const sdk=this.#sdk;
            let confirmed=false;
            try{if(sdk){const r=await sdk.auth.signOut({scope:allDevices?'global':'local'});if(r?.error)throw fail('remote_signout_unconfirmed');confirmed=true;}return {phase:'signed_out'};}
            catch(_){throw fail('remote_signout_unconfirmed');}
            finally{this.#clearSavedSession();this.#discard({reuseConfirmed:confirmed});}
        });
    }
    async rpcReadGroup(reads,{signal,leaseOnly=false}={}){
        // Only dashboard metadata, scoped event aggregates and revision-checked member assignment settings, never patient records, backup or writes. Shared bounded identity verification for explicitly eligible reads.
        // Each RPC still independently enforces session, role and organization authorization in PostgreSQL.
        const allowed=new Set(['collab_list_my_organizations','collab_list_my_services','collab_service_catalog','collab_service_catalog_page','collab_my_quota_summary','collab_platform_is_admin','collab_my_pending_invitation_count','collab_my_pending_invitation_details','collab_invitation_numbered_page','collab_invitation_recent_history_page','collab_organization_history_page','collab_member_management_page','collab_member_edit_assignment_page_v2','collab_list_ownership_offers','collab_organization_management_overview','collab_my_display_name','collab_service_activity','collab_service_activity_detail','collab_service_notification_page','collab_service_notification_range','collab_list_shared_lots','collab_service_workspace_context','collab_service_restore_receipts']);
        assert(Array.isArray(reads)&&reads.length>0&&reads.length<=3&&reads.every(r=>Array.isArray(r)&&r.length===2&&allowed.has(r[0])),'unsupported_operation');
        const requests=reads.map(([name,args])=>[name,validatedRpc(name,args)]),share=this.#reuseVerifiedReads,reuse=share&&requests.every(([name])=>verifiedReadNames.has(name));
        assert(!leaseOnly||(signal&&reuse),'unsupported_operation');
        const receipt=requests.find(([name])=>name==='collab_service_restore_receipts');
        if(receipt){
            const context=requests.find(([name])=>name==='collab_service_workspace_context');
            assert(!signal&&!leaseOnly&&requests.length===2&&context&&receipt[1].target_request===null&&receipt[1].target_org===context[1].target_org&&receipt[1].target_service===context[1].target_service,'unsupported_operation');
        }
        return this.#exclusive(async()=>{
            signal?.throwIfAborted();
            assert(this.#state.phase==='ready','mfa_required');
            const account=this.#state.accountId,{state,binding}=share?await this.#readIdentity(!reuse,leaseOnly,signal):{state:await this.#inspect(),binding:null};
            assert(state.accountId===account&&state.phase==='ready','mfa_required');
            signal?.throwIfAborted();
            const sdk=this.#client();
            const results=await abortableSpeculativeRead(()=>Promise.allSettled(requests.map(async([name,payload])=>{
                let result;
                try{
                    result=await this.#timed('rpc.'+name,()=>{
                        const read=sdk.rpc(name,payload);
                        return signal?read.abortSignal(signal):read;
                    });
                }catch{signal?.throwIfAborted();throw fail('request_failed');}
                if(result?.error)throw rpcError(result.error);
                assert(result&&Object.hasOwn(result,'data'),'request_failed');return result.data;
            })),leaseOnly?signal:null);
            signal?.throwIfAborted();
            const rejected=results.find(r=>r.status==='rejected');if(rejected)throw rejected.reason;
            await abortableSpeculativeRead(()=>this.#confirmReadBinding(binding),leaseOnly?signal:null);
            signal?.throwIfAborted();
            assert(this.#state.accountId===account&&this.#state.phase==='ready','mfa_required');
            // A mixed read group still requires fresh identity. Its successful verification seeds subsequent eligible reads.
            return results.map(r=>r.value);
        },share);
    }
    async sendInvitationEmail(invitationId,tokenHex,language){
        assert(uuid(invitationId)&&typeof tokenHex==='string'&&/^[0-9a-f]{64}$/.test(tokenHex)&&['fr','en','ar'].includes(language));
        return this.#exclusive(async()=>{
            assert(this.#state.phase==='ready','mfa_required');
            const account=this.#state.accountId,state=await this.#inspect();
            assert(state.accountId===account&&state.phase==='ready','mfa_required');
            // A verified account plus its current SDK session supplies the explicit bearer.
            // One direct request: never replay a business invitation after a transport error.
            const {session}=await this.#authResult(this.#client().auth.getSession());
            assert(session?.user?.id===account&&typeof session.access_token==='string'&&session.access_token.length>0,'unverified_session');
            let response;
            try{response=await fetch(ZSCORE_COLLAB_URL+'/functions/v1/collaboration-invitation-email',{
                method:'POST',headers:{apikey:this.#key,authorization:'Bearer '+session.access_token,'content-type':'application/json'},
                body:JSON.stringify({invitation_id:invitationId,token_hex:tokenHex,preferred_language:language}),
                cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(50000)
            });}
            catch{console.warn('Z-Score invitation email: transport failure');return 'unknown';}
            assert(this.#state.accountId===account&&this.#state.phase==='ready','mfa_required');
            if(!response.ok){console.warn('Z-Score invitation email: HTTP '+response.status);return [401,403].includes(response.status)?'forbidden':'unknown';}
            let data;try{data=await response.json();}catch{console.warn('Z-Score invitation email: invalid response');return 'unknown';}
            const status=data?.status;
            return ['sent','failed','unknown','unavailable','forbidden','rate_limited'].includes(status)?status:'unknown';
        });
    }
    async sendOwnershipEmail(offerId,event,language){
        assert(uuid(offerId)&&['offered','accepted','cancelled'].includes(event)&&['fr','en','ar'].includes(language));
        return this.#exclusive(async()=>{
            assert(this.#state.phase==='ready','mfa_required');
            const account=this.#state.accountId,state=await this.#inspect();
            assert(state.accountId===account&&state.phase==='ready','mfa_required');
            const {session}=await this.#authResult(this.#client().auth.getSession());
            assert(session?.user?.id===account&&typeof session.access_token==='string'&&session.access_token.length>0,'unverified_session');
            let response;
            try{response=await fetch(ZSCORE_COLLAB_URL+'/functions/v1/collaboration-ownership-email',{method:'POST',headers:{apikey:this.#key,authorization:'Bearer '+session.access_token,'content-type':'application/json'},body:JSON.stringify({offer_id:offerId,event_name:event,preferred_language:language}),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(55000)});}catch{return 'unknown';}
            assert(this.#state.accountId===account&&this.#state.phase==='ready','mfa_required');
            if(!response.ok)return [401,403].includes(response.status)?'forbidden':'unknown';
            let data;try{data=await response.json();}catch{return 'unknown';}
            return ['sent','failed','unknown','unavailable','forbidden','rate_limited'].includes(data?.status)?data.status:'unknown';
        });
    }
    async rpc(name,args={}){
        const payload=validatedRpc(name,args),reuse=this.#reuseVerifiedReads&&verifiedReadNames.has(name);
        return this.#exclusive(async()=>{
            assert(this.#state.phase==='ready','mfa_required');
            const account=this.#state.accountId;
            if(name==='collab_write_evidenced_observation')assert(await scientificDigest(payload.evidence_text)===payload.evidence_digest);
            const {state,binding}=reuse?await this.#readIdentity():{state:await this.#inspect(),binding:null};
            assert(state.accountId===account&&state.phase==='ready','mfa_required');
            let result;try{result=await this.#timed('rpc.'+name,()=>this.#client().rpc(name,payload));}catch(_){throw fail('request_failed');}
            if(result?.error)throw rpcError(result.error);
            await this.#confirmReadBinding(binding);
            assert(result&&Object.hasOwn(result,'data'),'request_failed');
            return result.data;
        },reuse);
    }
}
if(typeof module!=='undefined'&&module.exports)module.exports={COLLAB_FENTON_ENABLED,CollaborationClient,validatedRpc,observationShape,fentonObservationShape,fentonResultShape,projectSharedObservation,projectSharedFentonObservation,scientificSnapshot,scientificDigest,evidenceData,evidenceScripts,preparePersonalTransfer,personalTransferSelection,recoveryItem,sealClinicalRecovery,openClinicalRecovery,transferSubmission,exactEvidence,safeStoredEvidence,sessionRecoveryItem,safeBackupEnvelope,verifySafetyBackup,safeBackupPlan,safeBackupReceipt,safeRestoreReceiptRows,DurableClinicalRecovery,safeServiceSegment,ServiceSegmentChain,SegmentedServiceBackup,AutomaticServiceBackup,SegmentedRestoreCheckpoint,SegmentedPublicationJournal,DurableClinicalQueue,validateQueueOperation:queueOperation,scopedClinicalTransport,safeServiceNotifications,safeServiceNotificationPage,safeServiceNotificationRange};
else {window.CollaborationClient=CollaborationClient;window.CollaborationObservation=Object.freeze({COLLAB_FENTON_ENABLED,shape:observationShape,fentonObservationShape,fentonResultShape,project:projectSharedObservation,projectFenton:projectSharedFentonObservation,snapshot:scientificSnapshot,digest:scientificDigest,evidenceData:Object.freeze([...evidenceData]),evidenceScripts:Object.freeze([...evidenceScripts]),preparePersonalTransfer,personalTransferSelection,recoveryItem,sealClinicalRecovery,openClinicalRecovery,transferSubmission,exactEvidence,safeStoredEvidence,sessionRecoveryItem,safeBackupEnvelope,verifySafetyBackup,safeBackupPlan,safeBackupReceipt,safeRestoreReceiptRows,DurableClinicalRecovery,safeServiceSegment,ServiceSegmentChain,SegmentedServiceBackup,AutomaticServiceBackup,SegmentedRestoreCheckpoint,SegmentedPublicationJournal,DurableClinicalQueue,validateQueueOperation:queueOperation,scopedClinicalTransport,safeServiceNotifications,safeServiceNotificationPage,safeServiceNotificationRange});}

})();
