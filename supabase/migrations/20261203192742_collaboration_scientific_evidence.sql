-- H21/C08: immutable, explicitly unverified client evidence tied to content events.
create table zscore_private.shared_scientific_evidence(
 organization_id uuid not null,service_id uuid not null,contribution_id uuid not null,
 revision bigint not null check(revision>0),
 captured_by uuid not null references auth.users(id) on delete restrict,
 evidence_text text not null check(octet_length(evidence_text) between 1 and 65536),
 evidence_digest text not null check(evidence_digest ~ '^[0-9a-f]{64}$'),
 verification text not null default 'client_unverified' check(verification='client_unverified'),
 created_at timestamptz not null default now(),
 foreign key(organization_id,service_id,contribution_id,revision) references zscore_private.shared_contribution_events(organization_id,service_id,contribution_id,revision) on delete restrict,
 primary key(organization_id,service_id,contribution_id,revision)
);
create index shared_scientific_evidence_actor_idx on zscore_private.shared_scientific_evidence(captured_by);
alter table zscore_private.shared_scientific_evidence enable row level security;
create policy shared_scientific_evidence_no_client on zscore_private.shared_scientific_evidence for all to authenticated using(false) with check(false);
revoke all on table zscore_private.shared_scientific_evidence from public,anon,authenticated,service_role;

create function zscore_private.validate_scientific_evidence(observation jsonb,evidence_text text,evidence_digest text) returns void
language plpgsql stable set search_path='' as $$
declare v jsonb;science jsonb;provenance jsonb;pins jsonb;k text;
begin
 if observation is null or evidence_text is null or octet_length(evidence_text) not between 1 and 65536 or evidence_digest is null or evidence_digest !~ '^[0-9a-f]{64}$' then raise exception 'invalid_evidence' using errcode='22023';end if;
 if encode(sha256(convert_to(evidence_text,'UTF8')),'hex')<>evidence_digest then raise exception 'invalid_evidence' using errcode='22023';end if;
 begin v:=evidence_text::jsonb;exception when invalid_text_representation then raise exception 'invalid_evidence' using errcode='22023';end;
 if jsonb_typeof(v) is distinct from 'object' then raise exception 'invalid_evidence' using errcode='22023';end if;
 if (select count(*) from jsonb_object_keys(v))<>4 or not(v ?& array['schemaVersion','observation','science','provenance']) or v->'schemaVersion' is distinct from '1'::jsonb or v->'observation' is distinct from observation then raise exception 'invalid_evidence' using errcode='22023';end if;
 perform zscore_private.validate_shared_observation(observation);
 science:=v->'science';provenance:=v->'provenance';
 if jsonb_typeof(science) is distinct from 'object' or jsonb_typeof(provenance) is distinct from 'object' then raise exception 'invalid_evidence' using errcode='22023';end if;
 if science->'schemaVersion' is distinct from '4'::jsonb or science->'percentileVersion' is distinct from '1'::jsonb or jsonb_typeof(science->'nutrition'->'reference') is distinct from 'string' then raise exception 'invalid_evidence' using errcode='22023';end if;
 foreach k in array array['engineVersion','referenceFamily','referenceVersion'] loop
  if jsonb_typeof(science->k) is distinct from 'string' or char_length(science->>k) not between 1 and 160 then raise exception 'invalid_evidence' using errcode='22023';end if;
 end loop;
 for k in select jsonb_object_keys(science) loop
  if k not in ('schemaVersion','percentileVersion','engineVersion','referenceFamily','referenceVersion','ageInMonths','applicableIndicators','profileContext','weightForAge','heightForAge','weightForHeight','bmiForAge','bmi','correctedHeight','warnings','status','nutrition','additionalGrowth','intergrowthContext') then raise exception 'invalid_evidence' using errcode='22023';end if;
 end loop;
 if (select count(*) from jsonb_object_keys(provenance))<>3 or not(provenance ?& array['appVersion','data','scripts']) or jsonb_typeof(provenance->'appVersion') is distinct from 'string' or provenance->>'appVersion' !~ '^[0-9]{1,8}[.][0-9]{1,8}[.][0-9]{1,8}$' then raise exception 'invalid_evidence' using errcode='22023';end if;
 pins:=provenance->'data';
 if jsonb_typeof(pins) is distinct from 'object' then raise exception 'invalid_evidence' using errcode='22023';end if;
 if (select count(*) from jsonb_object_keys(pins))<>8 then raise exception 'invalid_evidence' using errcode='22023';end if;
 foreach k in array array['data/who-manifest.json','data/who-official.json','data/who-2007-manifest.json','data/who-2007.json','data/who-additional-manifest.json','data/who-additional.json','data/cdc-growth-manifest.json','data/cdc-growth.json'] loop
  if jsonb_typeof(pins->k) is distinct from 'string' or pins->>k !~ '^[0-9a-f]{64}$' then raise exception 'invalid_evidence' using errcode='22023';end if;
 end loop;
 pins:=provenance->'scripts';
 if jsonb_typeof(pins) is distinct from 'object' then raise exception 'invalid_evidence' using errcode='22023';end if;
 if (select count(*) from jsonb_object_keys(pins))<>15 then raise exception 'invalid_evidence' using errcode='22023';end if;
 foreach k in array array['js/services/pcima-niger.js','js/services/pcima-niger-2025.js','js/services/nutrition-assessment.js','js/services/supplementary-growth.js','js/services/growth-profile.js','js/services/clinical-engine.js','js/services/reference-2007.js','js/services/reference-cdc.js','js/services/reference-intergrowth.js','js/services/intergrowth-visit.js','js/services/intergrowth-result.js','js/services/growth-engine.js','js/services/collaboration-client.js','js/workspace-app.js','js/workspace-bootstrap.js'] loop
  if jsonb_typeof(pins->k) is distinct from 'string' or pins->>k !~ '^sha256-[A-Za-z0-9+/]{43}=$' then raise exception 'invalid_evidence' using errcode='22023';end if;
 end loop;
end$$;
revoke execute on function zscore_private.validate_scientific_evidence(jsonb,text,text) from public,anon,authenticated,service_role;

create function zscore_private.write_evidenced_observation(target_org uuid,target_service uuid,target_lot uuid,target_contribution uuid,subject_key uuid,visit_key uuid,observation jsonb,expected_revision bigint,reason text,evidence_text text,evidence_digest text,request_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();prior zscore_private.shared_contribution_events%rowtype;proof zscore_private.shared_scientific_evidence%rowtype;result jsonb;cid uuid;rev bigint;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_lot is null or expected_revision is null or request_key is null then raise exception 'invalid_input' using errcode='22023';end if;
 if target_contribution is null then
  if expected_revision<>0 or subject_key is null or visit_key is null or reason is not null then raise exception 'invalid_input' using errcode='22023';end if;
 else
  if expected_revision<1 or subject_key is not null or visit_key is not null or reason is null then raise exception 'invalid_input' using errcode='22023';end if;
 end if;
 if not(zscore_private.clinical_allowed(target_org,target_service,'contribute') and zscore_private.clinical_allowed(target_org,target_service,'read_own')) then raise exception 'forbidden' using errcode='42501';end if;
 perform zscore_private.validate_scientific_evidence(observation,evidence_text,evidence_digest);
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 if not(zscore_private.clinical_allowed(target_org,target_service,'contribute') and zscore_private.clinical_allowed(target_org,target_service,'read_own')) then raise exception 'forbidden' using errcode='42501';end if;
 if target_contribution is not null and not exists(select 1 from zscore_private.shared_contributions c where c.organization_id=target_org and c.service_id=target_service and c.lot_id=target_lot and c.id=target_contribution and c.created_by=actor) then raise exception 'forbidden' using errcode='42501';end if;
 select * into prior from zscore_private.shared_contribution_events e where e.organization_id=target_org and e.actor_id=actor and e.request_id=request_key;
 if found then
  select * into proof from zscore_private.shared_scientific_evidence x where x.organization_id=prior.organization_id and x.service_id=prior.service_id and x.contribution_id=prior.contribution_id and x.revision=prior.revision;
  if proof.contribution_id is null or proof.evidence_digest<>evidence_digest or proof.evidence_text<>evidence_text then raise exception 'request_conflict' using errcode='23505';end if;
 end if;
 if target_contribution is null then
  result:=zscore_private.create_shared_contribution(target_org,target_service,target_lot,subject_key,visit_key,observation,request_key);
 else
  result:=zscore_private.change_shared_contribution(target_org,target_service,target_contribution,'edit',expected_revision,observation,reason,request_key);
 end if;
 cid:=(result->>'id')::uuid;rev:=(result->>'revision')::bigint;
 if not exists(select 1 from zscore_private.shared_contributions c where c.organization_id=target_org and c.service_id=target_service and c.lot_id=target_lot and c.id=cid and c.created_by=actor) then raise exception 'forbidden' using errcode='42501';end if;
 if proof.contribution_id is null then
  insert into zscore_private.shared_scientific_evidence(organization_id,service_id,contribution_id,revision,captured_by,evidence_text,evidence_digest) values(target_org,target_service,cid,rev,actor,evidence_text,evidence_digest);
 end if;
 return result||jsonb_build_object('evidence_digest',evidence_digest,'verification','client_unverified');
end$$;
create function zscore_private.read_scientific_evidence(target_org uuid,target_service uuid,target_lot uuid,target_contribution uuid,target_revision bigint) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();c zscore_private.shared_contributions%rowtype;proof zscore_private.shared_scientific_evidence%rowtype;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_lot is null or target_contribution is null or target_revision is null or target_revision<1 then raise exception 'invalid_input' using errcode='22023';end if;
 select * into c from zscore_private.shared_contributions t where t.organization_id=target_org and t.service_id=target_service and t.lot_id=target_lot and t.id=target_contribution;
 if c.id is null or not ((c.created_by=actor and zscore_private.clinical_allowed(target_org,target_service,'read_own')) or (c.status<>'draft' and zscore_private.clinical_allowed(target_org,target_service,'read_all'))) then raise exception 'forbidden' using errcode='42501';end if;
 select * into proof from zscore_private.shared_scientific_evidence t where t.organization_id=target_org and t.service_id=target_service and t.contribution_id=target_contribution and t.revision=target_revision;
 if proof.contribution_id is null then return null;end if;
 return jsonb_build_object('revision',proof.revision,'evidence_text',proof.evidence_text,'evidence_digest',proof.evidence_digest,'verification',proof.verification,'captured_by',proof.captured_by,'created_at',proof.created_at);
end$$;
create function public.collab_write_evidenced_observation(target_org uuid,target_service uuid,target_lot uuid,target_contribution uuid,subject_key uuid,visit_key uuid,observation jsonb,expected_revision bigint,reason text,evidence_text text,evidence_digest text,request_key uuid) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.write_evidenced_observation(target_org,target_service,target_lot,target_contribution,subject_key,visit_key,observation,expected_revision,reason,evidence_text,evidence_digest,request_key)$$;
create function public.collab_read_scientific_evidence(target_org uuid,target_service uuid,target_lot uuid,target_contribution uuid,target_revision bigint) returns jsonb language sql stable security invoker set search_path='' as $$select zscore_private.read_scientific_evidence(target_org,target_service,target_lot,target_contribution,target_revision)$$;
revoke execute on function zscore_private.write_evidenced_observation(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,bigint,text,text,text,uuid),zscore_private.read_scientific_evidence(uuid,uuid,uuid,uuid,bigint),public.collab_write_evidenced_observation(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,bigint,text,text,text,uuid),public.collab_read_scientific_evidence(uuid,uuid,uuid,uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function zscore_private.write_evidenced_observation(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,bigint,text,text,text,uuid),zscore_private.read_scientific_evidence(uuid,uuid,uuid,uuid,bigint),public.collab_write_evidenced_observation(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,bigint,text,text,text,uuid),public.collab_read_scientific_evidence(uuid,uuid,uuid,uuid,bigint) to authenticated;
