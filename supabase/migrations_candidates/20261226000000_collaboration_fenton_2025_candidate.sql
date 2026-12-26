-- CANDIDATE MIGRATION ONLY (NOT in supabase/migrations/ — DO NOT APPLY TO PRODUCTION WITHOUT EXPLICIT AUTHORIZATION)
-- Z-Score Niger R0.189 (C06) — Complete Collaborative Fenton 2025 Support
--
-- 1. Extends zscore_private.validate_shared_observation(jsonb) for 'fenton-growth' / 'fenton-birthsize'
--    (ageMode='pma', 154..350d, canonical g/cm bounds, zero clinical protocol/MUAC/skinfolds/oedema).
-- 2. Adds zscore_private.validate_fenton_provenance(jsonb, jsonb) enforcing cross-coherence between
--    observation and API result provenance (mode, GA, bounded indicators, recalculateLocally=false, nutrition=null).
-- 3. Adds zscore_private.shared_fenton_results with composite FK directly to
--    zscore_private.shared_contribution_events(organization_id, service_id, contribution_id, revision)
--    so cross-organization / cross-service / orphan-revision inserts are physically impossible.
-- 4. Adds security-definer RPCs mirroring 20261203192742_collaboration_scientific_evidence.sql:
--    - public.collab_write_fenton_observation
--    - public.collab_read_fenton_result
--    - public.collab_export_fenton_lot_results
-- 5. Keeps default-deny RLS on zscore_private.shared_fenton_results (no direct table access).

create or replace function zscore_private.validate_shared_observation(v jsonb) returns void
language plpgsql stable set search_path='' as $$
declare k text; x jsonb; n numeric; profile text; mode text; measured date; born date; days numeric; months numeric; pma numeric; gestation numeric;
begin
 if v is null or jsonb_typeof(v)<>'object' or pg_column_size(v)>8192 then raise exception 'invalid_observation' using errcode='22023';end if;
 if not (v ?& array['schemaVersion','growthProfile','ageMode','measurementDate','gender','position','oedema']) or v->'schemaVersion'<>'1'::jsonb then raise exception 'invalid_observation' using errcode='22023';end if;
 foreach k in array array['growthProfile','ageMode','measurementDate','gender','position','oedema'] loop
  if jsonb_typeof(v->k) is distinct from 'string' then raise exception 'invalid_observation' using errcode='22023';end if;
 end loop;
 profile:=v->>'growthProfile';mode:=v->>'ageMode';
 if profile not in ('who','us','intergrowth','fenton-growth','fenton-birthsize') or v->>'gender' not in ('M','F') or v->>'position' not in ('','L','H') or v->>'oedema' not in ('','n','y') then raise exception 'invalid_observation' using errcode='22023';end if;
 for k,x in select key,value from jsonb_each(v) loop
  if k in ('schemaVersion','growthProfile','ageMode','measurementDate','gender','position','oedema') then continue;
  elsif k='birthDate' then
   if jsonb_typeof(x)<>'string' then raise exception 'invalid_observation' using errcode='22023';end if;
  elsif k in ('ageYears','ageMonths','ageDays','ageTotalMonths','postmenstrualDays','gestationalAgeWeeks','gestationalAgeDays','weight','height','muac','headCircumference','tricepsSkinfold','subscapularSkinfold') then
   if jsonb_typeof(x)<>'number' then raise exception 'invalid_observation' using errcode='22023';end if;
   n:=(x#>>'{}')::numeric;
   if n<0 or n>1000000000 then raise exception 'invalid_observation' using errcode='22023';end if;
   if k in ('ageYears','ageMonths','ageDays','postmenstrualDays','gestationalAgeWeeks','gestationalAgeDays') and trunc(n)<>n then raise exception 'invalid_observation' using errcode='22023';end if;
   if (k='muac' and n not between 50 and 400) or (k in ('tricepsSkinfold','subscapularSkinfold') and n not between 1.8 and 40) or (k='headCircumference' and profile not in ('intergrowth','fenton-growth','fenton-birthsize') and n not between 25 and 64) then raise exception 'invalid_observation' using errcode='22023';end if;
  elsif k in ('cannotDrink','vomitsEverything','convulsions','lethargy','acuteProblem','breastfeeding','feedingDifficulty','recentWeightLoss','poorWeightGain','medicalSocialProblem','mixedMalnutrition','prematureOrLowBirthWeight','maternalRisk','maternalDanger','previousSevereWasting','moderateRelapse','notRecovering','comorbidity','highRiskContext') then
   if jsonb_typeof(x)<>'string' or x#>>'{}' not in ('','n','y') then raise exception 'invalid_observation' using errcode='22023';end if;
  elsif k='appetite' then
   if jsonb_typeof(x)<>'string' or x#>>'{}' not in ('','good','poor') then raise exception 'invalid_observation' using errcode='22023';end if;
  elsif k='oedemaGrade' then
   if jsonb_typeof(x)<>'string' or x#>>'{}' not in ('','1','2','3') then raise exception 'invalid_observation' using errcode='22023';end if;
  elsif k='furtherAssessment' then
   if jsonb_typeof(x)<>'string' or x#>>'{}' not in ('','n','y','cleared') then raise exception 'invalid_observation' using errcode='22023';end if;
  elsif k='careProtocol' then
   if jsonb_typeof(x)<>'string' or x#>>'{}' not in ('','who2023','niger2023','niger2025') then raise exception 'invalid_observation' using errcode='22023';end if;
  else raise exception 'invalid_observation' using errcode='22023';end if;
 end loop;
 if v->>'measurementDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid_observation' using errcode='22023';end if;
 begin measured:=(v->>'measurementDate')::date;exception when datetime_field_overflow or invalid_datetime_format then raise exception 'invalid_observation' using errcode='22023';end;
 if measured>current_date+1 then raise exception 'invalid_observation' using errcode='22023';end if;
 if mode='dates' then
  if not(v?'birthDate') or v->>'birthDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or v ?| array['ageYears','ageMonths','ageDays','ageTotalMonths'] then raise exception 'invalid_observation' using errcode='22023';end if;
  begin born:=(v->>'birthDate')::date;exception when datetime_field_overflow or invalid_datetime_format then raise exception 'invalid_observation' using errcode='22023';end;
  days:=measured-born;
 elsif mode='days' then
  if not(v?'ageDays') or v ?| array['birthDate','ageYears','ageMonths','ageTotalMonths'] then raise exception 'invalid_observation' using errcode='22023';end if;
  days:=(v->>'ageDays')::numeric;
 elsif mode='months' then
  if not(v ?& array['ageYears','ageMonths']) or v ?| array['birthDate','ageDays','ageTotalMonths'] or (v->>'ageYears')::numeric not between 0 and 19 or (v->>'ageMonths')::numeric not between 0 and 11 then raise exception 'invalid_observation' using errcode='22023';end if;
  months:=(v->>'ageYears')::numeric*12+(v->>'ageMonths')::numeric;
 elsif mode='totalMonths' then
  if not(v?'ageTotalMonths') or v ?| array['birthDate','ageYears','ageMonths','ageDays'] then raise exception 'invalid_observation' using errcode='22023';end if;
  months:=(v->>'ageTotalMonths')::numeric;
 elsif mode<>'pma' then raise exception 'invalid_observation' using errcode='22023';end if;
 if v->>'oedema'='n' and (coalesce(v->>'oedemaGrade','')<>'' or v->>'mixedMalnutrition'='y') then raise exception 'invalid_observation' using errcode='22023';end if;
 if profile<>'who' and coalesce(v->>'careProtocol','') in ('niger2023','niger2025') then raise exception 'invalid_observation' using errcode='22023';end if;
 if profile in ('fenton-growth','fenton-birthsize') then
  if mode<>'pma' or not(v?'postmenstrualDays') then raise exception 'invalid_observation' using errcode='22023';end if;
  if coalesce(v->>'careProtocol','')<>'' or v ?| array['birthDate','ageYears','ageMonths','ageDays','ageTotalMonths','muac','tricepsSkinfold','subscapularSkinfold','oedemaGrade','appetite'] then
   raise exception 'invalid_observation' using errcode='22023';
  end if;
  if v->>'position'='H' or coalesce(v->>'oedema','')='y' then raise exception 'invalid_observation' using errcode='22023';end if;
  pma:=(v->>'postmenstrualDays')::numeric;
  if pma not between 154 and 350 then raise exception 'invalid_observation' using errcode='22023';end if;
  if v ?& array['gestationalAgeWeeks','gestationalAgeDays'] then
   if (v->>'gestationalAgeWeeks')::numeric*7+(v->>'gestationalAgeDays')::numeric <> pma then raise exception 'invalid_observation' using errcode='22023';end if;
  end if;
  if not(v ?| array['weight','height','headCircumference']) then raise exception 'invalid_observation' using errcode='22023';end if;
  if (v?'weight' and (v->>'weight')::numeric not between 100 and 15000) then raise exception 'invalid_observation' using errcode='22023';end if;
  if (v?'height' and (v->>'height')::numeric not between 15 and 100) then raise exception 'invalid_observation' using errcode='22023';end if;
  if (v?'headCircumference' and (v->>'headCircumference')::numeric not between 10 and 70) then raise exception 'invalid_observation' using errcode='22023';end if;
 elsif profile='intergrowth' then
  if mode not in ('dates','days','pma') or v ?| array['tricepsSkinfold','subscapularSkinfold','ageYears','ageMonths','ageTotalMonths'] or not(v ?| array['weight','height','headCircumference']) then raise exception 'invalid_observation' using errcode='22023';end if;
  if (v?'weight' and (v->>'weight')::numeric<=0) or (v?'height' and ((v->>'height')::numeric<=0 or v->>'position'='H')) or (v?'headCircumference' and (v->>'headCircumference')::numeric<=0) then raise exception 'invalid_observation' using errcode='22023';end if;
  if mode='pma' then
   if not(v?'postmenstrualDays') or v ?| array['birthDate','ageDays','gestationalAgeWeeks','gestationalAgeDays'] then raise exception 'invalid_observation' using errcode='22023';end if;
   pma:=(v->>'postmenstrualDays')::numeric;
  else
   if not(v ?& array['gestationalAgeWeeks','gestationalAgeDays']) or (v->>'gestationalAgeWeeks')::numeric not between 0 and 36 or (v->>'gestationalAgeDays')::numeric not between 0 and 6 or days not between 0 and 448 then raise exception 'invalid_observation' using errcode='22023';end if;
   gestation:=(v->>'gestationalAgeWeeks')::numeric*7+(v->>'gestationalAgeDays')::numeric;
   if gestation<=0 then raise exception 'invalid_observation' using errcode='22023';end if;
   pma:=gestation+days;
   if v?'postmenstrualDays' and (v->>'postmenstrualDays')::numeric<>pma then raise exception 'invalid_observation' using errcode='22023';end if;
  end if;
  if pma not between 189 and 448 then raise exception 'invalid_observation' using errcode='22023';end if;
 else
  if mode='pma' or v ?| array['gestationalAgeWeeks','gestationalAgeDays','postmenstrualDays'] or not(v ?& array['weight','height']) or (v->>'weight')::numeric not between 50 and 300000 or (v->>'height')::numeric not between 30 and 250 then raise exception 'invalid_observation' using errcode='22023';end if;
  months:=coalesce(months,days/30.4375);
  if months is null or months<0 or months>=(case when profile='us' then 240 else 229 end) then raise exception 'invalid_observation' using errcode='22023';end if;
 end if;
end$$;
revoke execute on function zscore_private.validate_shared_observation(jsonb) from public,anon,authenticated,service_role;

create or replace function zscore_private.validate_fenton_provenance(p jsonb, obs jsonb default null) returns void
language plpgsql immutable set search_path='' as $$
declare ind jsonb; k text; m jsonb; st text; zv numeric; pv numeric; expected_mode text;
begin
 if p is null or jsonb_typeof(p)<>'object' or pg_column_size(p)>8192 then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 if p->>'referenceFamily'<>'FENTON2025' or p->>'source'<>'fenton-official-api' then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 if p->>'fentonMode' not in ('growth','birthsize') then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 if p->>'status' not in ('complete','out_of_range','offline','uncertain','failed') then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 if (p->'recalculateLocally') is distinct from 'false'::jsonb then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 if p ? 'nutrition' and jsonb_typeof(p->'nutrition')<>'null' then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 if coalesce(p->>'apiVersion','') !~ '^[0-9]{1,3}(\.[0-9]{1,4}){1,4}$' then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 ind:=p->'indicators';
 if jsonb_typeof(ind) is distinct from 'object' then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 for k in select jsonb_object_keys(ind) loop
  if k not in ('wfa','hcfa','lhfa') then raise exception 'invalid_fenton_result' using errcode='22023';end if;
  m:=ind->k;
  if jsonb_typeof(m)='null' then continue;end if;
  if jsonb_typeof(m)<>'object' then raise exception 'invalid_fenton_result' using errcode='22023';end if;
  st:=m->>'status';
  if st not in ('ok','missing','aboveRange','belowRange','unavailable') then raise exception 'invalid_fenton_result' using errcode='22023';end if;
  if st='ok' then
   if coalesce(m->>'z','') !~ '^-?(0|[1-9][0-9]*)(\.[0-9]+)?$' then raise exception 'invalid_fenton_result' using errcode='22023';end if;
   zv:=(m->>'z')::numeric;
   if abs(zv)>25 then raise exception 'invalid_fenton_result' using errcode='22023';end if;
   if m ? 'percentile' and jsonb_typeof(m->'percentile')<>'null' and coalesce(m->>'percentile','')<>'' then
    if (m->>'percentile') !~ '^-?(0|[1-9][0-9]*)(\.[0-9]+)?$' then raise exception 'invalid_fenton_result' using errcode='22023';end if;
    pv:=(m->>'percentile')::numeric;
    if pv<0 or pv>100 then raise exception 'invalid_fenton_result' using errcode='22023';end if;
   end if;
  elsif m ? 'marker' and jsonb_typeof(m->'marker')<>'null' and m->>'marker' not in ('~','↑','↓') then
   raise exception 'invalid_fenton_result' using errcode='22023';
  end if;
 end loop;
 if obs is not null then
  expected_mode:=case when obs->>'growthProfile'='fenton-birthsize' then 'birthsize' else 'growth' end;
  if obs->>'growthProfile' not in ('fenton-growth','fenton-birthsize') then raise exception 'invalid_fenton_result' using errcode='22023';end if;
  if p->>'fentonMode'<>expected_mode then raise exception 'invalid_fenton_result' using errcode='22023';end if;
  if p ? 'gaDays' and (p->>'gaDays')::numeric <> (obs->>'postmenstrualDays')::numeric then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 end if;
end$$;
revoke execute on function zscore_private.validate_fenton_provenance(jsonb,jsonb) from public,anon,authenticated,service_role;

create table if not exists zscore_private.shared_fenton_results(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 service_id uuid not null,
 contribution_id uuid not null,
 contribution_revision bigint not null check(contribution_revision>0),
 fenton_mode text not null check(fenton_mode in ('growth','birthsize')),
 reference_family text not null default 'FENTON2025' check(reference_family='FENTON2025'),
 reference_version text not null check(length(reference_version) between 1 and 80),
 api_version text not null check(api_version ~ '^[0-9]{1,3}(\.[0-9]{1,4}){1,4}$'),
 source text not null default 'fenton-official-api' check(source='fenton-official-api'),
 status text not null check(status in ('complete','out_of_range','offline','uncertain','failed')),
 ga_days integer not null check(ga_days between 154 and 350),
 result_payload jsonb not null check(jsonb_typeof(result_payload)='object' and pg_column_size(result_payload)<=8192),
 result_digest text not null check(result_digest ~ '^[0-9a-f]{64}$'),
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 recalculate_locally boolean not null default false check(recalculate_locally=false),
 foreign key(organization_id,service_id,contribution_id,contribution_revision)
  references zscore_private.shared_contribution_events(organization_id,service_id,contribution_id,revision) on delete restrict,
 unique(organization_id,service_id,contribution_id,contribution_revision)
);
create index if not exists shared_fenton_results_actor_idx on zscore_private.shared_fenton_results(created_by);
alter table zscore_private.shared_fenton_results enable row level security;
drop policy if exists shared_fenton_results_deny_all on zscore_private.shared_fenton_results;
create policy shared_fenton_results_deny_all on zscore_private.shared_fenton_results for all to authenticated using(false) with check(false);
revoke all on table zscore_private.shared_fenton_results from public,anon,authenticated,service_role;

create or replace function zscore_private.write_fenton_observation(
 target_org uuid,target_service uuid,target_lot uuid,target_contribution uuid,
 subject_key uuid,visit_key uuid,observation jsonb,expected_revision bigint,
 reason text,fenton_result jsonb,request_key uuid
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();prior zscore_private.shared_contribution_events%rowtype;
 existing_res zscore_private.shared_fenton_results%rowtype;
 result jsonb;cid uuid;rev bigint;digest text;ga integer;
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
 digest:=encode(extensions.digest(convert_to(fenton_result::text,'UTF8'),'sha256'),'hex');
 ga:=(observation->>'postmenstrualDays')::integer;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 if not(zscore_private.clinical_allowed(target_org,target_service,'contribute') and zscore_private.clinical_allowed(target_org,target_service,'read_own')) then raise exception 'forbidden' using errcode='42501';end if;
 if target_contribution is not null and not exists(select 1 from zscore_private.shared_contributions c where c.organization_id=target_org and c.service_id=target_service and c.lot_id=target_lot and c.id=target_contribution and c.created_by=actor) then raise exception 'forbidden' using errcode='42501';end if;
 select * into prior from zscore_private.shared_contribution_events e where e.organization_id=target_org and e.actor_id=actor and e.request_id=request_key;
 if found then
  select * into existing_res from zscore_private.shared_fenton_results r where r.organization_id=prior.organization_id and r.service_id=prior.service_id and r.contribution_id=prior.contribution_id and r.contribution_revision=prior.revision;
  if existing_res.id is null or existing_res.result_digest<>digest then raise exception 'request_conflict' using errcode='23505';end if;
  return jsonb_build_object('id',prior.contribution_id,'revision',prior.revision,'status',prior.status,'result_digest',existing_res.result_digest,'idempotent',true);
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
  reference_version,api_version,status,ga_days,result_payload,result_digest,created_by
 ) values (
  target_org,target_service,cid,rev,fenton_result->>'fentonMode',
  coalesce(nullif(left(fenton_result->>'referenceVersion',80),''),'Fenton 2025'),
  fenton_result->>'apiVersion',fenton_result->>'status',ga,fenton_result,digest,actor
 );
 return result||jsonb_build_object('result_digest',digest,'reference_family','FENTON2025','recalculate_locally',false);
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
  'source',r.source,'status',r.status,'ga_days',r.ga_days,'result_payload',r.result_payload,
  'result_digest',r.result_digest,'recalculate_locally',false,'created_by',r.created_by,'created_at',r.created_at
 );
end$$;

create or replace function zscore_private.export_fenton_lot_results(
 target_org uuid,target_service uuid,target_lot uuid
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();rows_json jsonb;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_lot is null then raise exception 'invalid_input' using errcode='22023';end if;
 if not zscore_private.clinical_allowed(target_org,target_service,'export') then raise exception 'forbidden' using errcode='42501';end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'contribution_id',latest.contribution_id,'contribution_revision',latest.contrib_rev,'result_revision',latest.result_rev,
  'status',latest.status,'observation',latest.observation,'fenton_result',latest.result_payload,
  'result_digest',latest.result_digest,'reference_family','FENTON2025','recalculate_locally',false
 ) order by latest.contribution_id),'[]'::jsonb)
 into rows_json
 from (
  select distinct on (r.contribution_id)
   r.contribution_id, c.revision as contrib_rev, r.contribution_revision as result_rev,
   c.status, c.observation, r.result_payload, r.result_digest
  from zscore_private.shared_fenton_results r
  join zscore_private.shared_contributions c
    on c.organization_id=r.organization_id and c.service_id=r.service_id and c.id=r.contribution_id
  where r.organization_id=target_org and r.service_id=target_service and c.lot_id=target_lot
    and r.contribution_revision<=c.revision
    and (c.created_by=actor or c.status<>'draft')
  order by r.contribution_id, r.contribution_revision desc
 ) latest;
 return jsonb_build_object('schema','zscore-fenton-lot-export-v1','referenceFamily','FENTON2025','recalculateLocally',false,'items',rows_json);
end$$;

create or replace function public.collab_write_fenton_observation(
 target_org uuid,target_service uuid,target_lot uuid,target_contribution uuid,
 subject_key uuid,visit_key uuid,observation jsonb,expected_revision bigint,
 reason text,fenton_result jsonb,request_key uuid
) returns jsonb language sql security invoker set search_path='' as $$
 select zscore_private.write_fenton_observation(target_org,target_service,target_lot,target_contribution,subject_key,visit_key,observation,expected_revision,reason,fenton_result,request_key)
$$;
create or replace function public.collab_read_fenton_result(
 target_org uuid,target_service uuid,target_lot uuid,target_contribution uuid,target_revision bigint
) returns jsonb language sql stable security invoker set search_path='' as $$
 select zscore_private.read_fenton_result(target_org,target_service,target_lot,target_contribution,target_revision)
$$;
create or replace function public.collab_export_fenton_lot_results(
 target_org uuid,target_service uuid,target_lot uuid
) returns jsonb language sql stable security invoker set search_path='' as $$
 select zscore_private.export_fenton_lot_results(target_org,target_service,target_lot)
$$;

revoke execute on function
 zscore_private.write_fenton_observation(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,bigint,text,jsonb,uuid),
 zscore_private.read_fenton_result(uuid,uuid,uuid,uuid,bigint),
 zscore_private.export_fenton_lot_results(uuid,uuid,uuid),
 public.collab_write_fenton_observation(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,bigint,text,jsonb,uuid),
 public.collab_read_fenton_result(uuid,uuid,uuid,uuid,bigint),
 public.collab_export_fenton_lot_results(uuid,uuid,uuid)
from public,anon,authenticated,service_role;

grant execute on function
 zscore_private.write_fenton_observation(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,bigint,text,jsonb,uuid),
 zscore_private.read_fenton_result(uuid,uuid,uuid,uuid,bigint),
 zscore_private.export_fenton_lot_results(uuid,uuid,uuid),
 public.collab_write_fenton_observation(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,bigint,text,jsonb,uuid),
 public.collab_read_fenton_result(uuid,uuid,uuid,uuid,bigint),
 public.collab_export_fenton_lot_results(uuid,uuid,uuid)
to authenticated;
