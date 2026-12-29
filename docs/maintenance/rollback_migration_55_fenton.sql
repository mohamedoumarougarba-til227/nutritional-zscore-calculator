-- Non-destructive Rollback script for Migration #55 (20261229154609_fenton_collaboration_revision_gate)
-- Reversibility guarantee:
-- - Drops ONLY the #55 constraint trigger, control singleton table, and helper functions.
-- - Restores the exact #54 definitions of write_fenton_observation, read_fenton_result,
--   and export_fenton_lot_results.
-- - NEVER deletes or alters ANY row in zscore_private.shared_fenton_results or shared_contributions.

begin;

drop trigger if exists require_fenton_event_evidence on zscore_private.shared_contribution_events;
drop function if exists zscore_private.require_fenton_event_evidence();
drop function if exists zscore_private.fenton_collaboration_allowed();
drop table if exists zscore_private.fenton_collaboration_control;

create or replace function zscore_private.write_fenton_observation(
 target_org uuid,target_service uuid,target_lot uuid,target_contribution uuid,
 subject_key uuid,visit_key uuid,observation jsonb,expected_revision bigint,
 reason text,fenton_result jsonb,request_key uuid
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();prior zscore_private.shared_contribution_events%rowtype;
 existing_res zscore_private.shared_fenton_results%rowtype;
 stored_payload jsonb; result jsonb; cid uuid; rev bigint;
 res_digest text; req_digest text; ga integer;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_lot is null or expected_revision is null or request_key is null then raise exception 'invalid_input' using errcode='22023';end if;
 if target_contribution is null then
  if expected_revision<>0 or subject_key is null or visit_key is null or reason is not null then raise exception 'invalid_input' using errcode='22023';end if;
 else
  if expected_revision<1 or subject_key is not null or visit_key is not null or reason is null then raise exception 'invalid_input' using errcode='22023';end if;
 end if;
 if not(zscore_private.clinical_allowed(target_org,target_service,'contribute') and zscore_private.clinical_allowed(target_org,target_service,'read_own')) then raise exception 'forbidden' using errcode='42501';end if;
 perform zscore_private.validate_shared_observation(observation);
 perform zscore_private.validate_fenton_provenance(fenton_result, observation);
 stored_payload:=fenton_result || jsonb_build_object('verification','client_unverified');
 res_digest:=encode(extensions.digest(convert_to(stored_payload::text,'UTF8'),'sha256'),'hex');
 req_digest:=zscore_private.fenton_request_digest(target_org,target_service,target_lot,target_contribution,subject_key,visit_key,expected_revision,reason,observation,stored_payload);
 ga:=(observation->>'postmenstrualDays')::integer;

 perform pg_advisory_xact_lock(hashtextextended('zscore-fenton-req:'||actor::text||':'||request_key::text,0));
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));

 if not(zscore_private.clinical_allowed(target_org,target_service,'contribute') and zscore_private.clinical_allowed(target_org,target_service,'read_own')) then raise exception 'forbidden' using errcode='42501';end if;
 if not exists(select 1 from zscore_private.shared_lots l where l.organization_id=target_org and l.service_id=target_service and l.id=target_lot) then raise exception 'forbidden' using errcode='42501';end if;
 if target_contribution is not null and not exists(select 1 from zscore_private.shared_contributions c where c.organization_id=target_org and c.service_id=target_service and c.lot_id=target_lot and c.id=target_contribution and c.created_by=actor) then raise exception 'forbidden' using errcode='42501';end if;

 select * into prior from zscore_private.shared_contribution_events e where e.actor_id=actor and e.request_id=request_key limit 1;
 if found then
  if prior.organization_id is distinct from target_org or prior.service_id is distinct from target_service then
   raise exception 'request_conflict' using errcode='23505';
  end if;
  select * into existing_res from zscore_private.shared_fenton_results r
   where r.organization_id=prior.organization_id and r.service_id=prior.service_id
     and r.contribution_id=prior.contribution_id and r.contribution_revision=prior.revision;
  if existing_res.id is null or existing_res.request_payload_digest is distinct from req_digest or existing_res.result_digest is distinct from res_digest then
   raise exception 'request_conflict' using errcode='23505';
  end if;
  return jsonb_build_object(
   'id',prior.contribution_id,'revision',prior.revision,'status',prior.status,
   'result_digest',existing_res.result_digest,'request_payload_digest',existing_res.request_payload_digest,
   'reference_family','FENTON2025','verification',existing_res.verification,'attested_by_server',false,
   'recalculate_locally',false,'idempotent',true
  );
 end if;

 if target_contribution is null then
  result:=zscore_private.create_shared_contribution(target_org,target_service,target_lot,subject_key,visit_key,observation,request_key);
 else
  result:=zscore_private.change_shared_contribution(target_org,target_service,target_contribution,'edit',expected_revision,observation,reason,request_key);
 end if;
 cid:=(result->>'id')::uuid;rev:=(result->>'revision')::bigint;
 if not exists(select 1 from zscore_private.shared_contributions c where c.organization_id=target_org and c.service_id=target_service and c.lot_id=target_lot and c.id=cid and c.created_by=actor) then raise exception 'forbidden' using errcode='42501';end if;
 insert into zscore_private.shared_fenton_results(
  organization_id,service_id,contribution_id,contribution_revision,fenton_mode,
  reference_version,api_version,verification,status,ga_days,result_payload,result_digest,request_payload_digest,created_by
 ) values (
  target_org,target_service,cid,rev,stored_payload->>'fentonMode',
  coalesce(nullif(left(stored_payload->>'referenceVersion',80),''),'Fenton 2025'),
  stored_payload->>'apiVersion','client_unverified',stored_payload->>'status',ga,stored_payload,res_digest,req_digest,actor
 );
 return result||jsonb_build_object(
  'result_digest',res_digest,'request_payload_digest',req_digest,
  'reference_family','FENTON2025','verification','client_unverified','attested_by_server',false,'recalculate_locally',false
 );
end$$;

create or replace function zscore_private.read_fenton_result(
 target_org uuid,target_service uuid,target_lot uuid,target_contribution uuid,target_revision bigint
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();c zscore_private.shared_contributions%rowtype;r zscore_private.shared_fenton_results%rowtype;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_lot is null or target_contribution is null or target_revision is null or target_revision<1 then raise exception 'invalid_input' using errcode='22023';end if;
 select * into c from zscore_private.shared_contributions t where t.organization_id=target_org and t.service_id=target_service and t.lot_id=target_lot and t.id=target_contribution;
 if c.id is null or not ((c.created_by=actor and zscore_private.clinical_allowed(target_org,target_service,'read_own')) or (c.status<>'draft' and zscore_private.clinical_allowed(target_org,target_service,'read_all'))) then raise exception 'forbidden' using errcode='42501';end if;
 select * into r from zscore_private.shared_fenton_results t where t.organization_id=target_org and t.service_id=target_service and t.contribution_id=target_contribution and t.contribution_revision=target_revision;
 if r.id is null then return null;end if;
 return jsonb_build_object(
  'contribution_id',r.contribution_id,'revision',r.contribution_revision,'fenton_mode',r.fenton_mode,
  'reference_family',r.reference_family,'reference_version',r.reference_version,'api_version',r.api_version,
  'source',r.source,'verification',r.verification,'attested_by_server',false,'status',r.status,'ga_days',r.ga_days,
  'result_payload',r.result_payload,'result_digest',r.result_digest,'request_payload_digest',r.request_payload_digest,
  'recalculate_locally',false,'created_by',r.created_by,'created_at',r.created_at
 );
end$$;

create or replace function zscore_private.export_fenton_lot_results(
 target_org uuid,target_service uuid,target_lot uuid
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();rows_json jsonb; can_read_all boolean; can_read_own boolean;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_lot is null then raise exception 'invalid_input' using errcode='22023';end if;
 if not zscore_private.clinical_allowed(target_org,target_service,'export') then raise exception 'forbidden' using errcode='42501';end if;
 if not exists(select 1 from zscore_private.shared_lots l where l.organization_id=target_org and l.service_id=target_service and l.id=target_lot) then
  raise exception 'forbidden' using errcode='42501';
 end if;
 can_read_all:=zscore_private.clinical_allowed(target_org,target_service,'read_all');
 can_read_own:=zscore_private.clinical_allowed(target_org,target_service,'read_own');
 select coalesce(jsonb_agg(jsonb_build_object(
  'contribution_id',latest.contribution_id,'contribution_revision',latest.contrib_rev,'result_revision',latest.result_rev,
  'status',latest.status,'observation',latest.observation,'fenton_result',latest.result_payload,
  'result_digest',latest.result_digest,'request_payload_digest',latest.request_payload_digest,
  'reference_family','FENTON2025','verification',latest.verification,'attested_by_server',false,'recalculate_locally',false
 ) order by latest.contribution_id),'[]'::jsonb)
 into rows_json
 from (
  select distinct on (r.contribution_id)
   r.contribution_id, c.revision as contrib_rev, r.contribution_revision as result_rev,
   c.status, c.observation, r.result_payload, r.result_digest, r.request_payload_digest, r.verification
  from zscore_private.shared_fenton_results r
  join zscore_private.shared_contributions c
    on c.organization_id=r.organization_id and c.service_id=r.service_id and c.id=r.contribution_id
  where r.organization_id=target_org and r.service_id=target_service and c.lot_id=target_lot
    and r.contribution_revision<=c.revision
    and ((c.created_by=actor and can_read_own) or (c.status<>'draft' and can_read_all))
  order by r.contribution_id, r.contribution_revision desc
 ) latest;
 return jsonb_build_object(
  'schema','zscore-fenton-lot-export-v1','referenceFamily','FENTON2025',
  'verification','client_unverified','attestedByServer',false,
  'recalculateLocally',false,'items',rows_json
 );
end$$;

commit;
