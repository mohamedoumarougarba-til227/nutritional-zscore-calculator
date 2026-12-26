-- CANDIDATE MIGRATION ONLY (NOT in supabase/migrations/ — DO NOT APPLY TO PRODUCTION WITHOUT EXPLICIT AUTHORIZATION)
-- Z-Score Niger R0.188 — Collaborative Fenton 2025 Support
--
-- Extends zscore_private.validate_shared_observation(jsonb) to validate Fenton 2025
-- ('fenton-growth', 'fenton-birthsize') observations with strict ageMode='pma' (154..350d),
-- canonical anthropometric bounds (weight g, height cm, headCircumference cm), empty careProtocol,
-- and zero clinical nutrition inference.
-- Adds zscore_private.validate_fenton_provenance(jsonb) and a companion table
-- zscore_private.shared_fenton_results (default-deny RLS, tied to shared_contributions)
-- to persist official Fenton API results with provenance, version, markers, and
-- recalculateLocally = false without altering WHO/CDC/INTERGROWTH records.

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
  -- Strict Fenton 2025 isolation: pma only, 154..350d, canonical g/cm bounds, no clinical protocol/skinfolds/MUAC.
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

create or replace function zscore_private.validate_fenton_provenance(p jsonb) returns void
language plpgsql immutable set search_path='' as $$
begin
 if p is null or jsonb_typeof(p)<>'object' or pg_column_size(p)>8192 then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 if p->>'referenceFamily'<>'FENTON2025' or p->>'source'<>'fenton-official-api' then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 if p->>'fentonMode' not in ('growth','birthsize') then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 if p->>'status' not in ('complete','out_of_range','offline','uncertain','failed') then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 if (p->'recalculateLocally') is distinct from 'false'::jsonb then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 if p ? 'nutrition' and jsonb_typeof(p->'nutrition')<>'null' then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 if coalesce(p->>'apiVersion','') !~ '^[0-9]{1,3}(\.[0-9]{1,4}){1,4}$' then raise exception 'invalid_fenton_result' using errcode='22023';end if;
 if jsonb_typeof(p->'indicators') is distinct from 'object' then raise exception 'invalid_fenton_result' using errcode='22023';end if;
end$$;
revoke execute on function zscore_private.validate_fenton_provenance(jsonb) from public,anon,authenticated,service_role;

create table if not exists zscore_private.shared_fenton_results(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 service_id uuid not null,
 contribution_id uuid not null references zscore_private.shared_contributions(id) on delete cascade,
 contribution_revision bigint not null check(contribution_revision>0),
 fenton_mode text not null check(fenton_mode in ('growth','birthsize')),
 reference_family text not null default 'FENTON2025' check(reference_family='FENTON2025'),
 reference_version text not null check(length(reference_version) between 1 and 80),
 api_version text not null check(api_version ~ '^[0-9]{1,3}(\.[0-9]{1,4}){1,4}$'),
 source text not null default 'fenton-official-api' check(source='fenton-official-api'),
 status text not null check(status in ('complete','out_of_range','offline','uncertain','failed')),
 ga_days integer not null check(ga_days between 154 and 350),
 result_payload jsonb not null,
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 recalculate_locally boolean not null default false check(recalculate_locally=false),
 unique(contribution_id, contribution_revision)
);

alter table zscore_private.shared_fenton_results enable row level security;
revoke all on table zscore_private.shared_fenton_results from public, anon, authenticated, service_role;

-- Service-scoped RLS policy placeholder (default-deny until RPC surface is explicitly authorized):
drop policy if exists shared_fenton_results_deny_all on zscore_private.shared_fenton_results;
create policy shared_fenton_results_deny_all on zscore_private.shared_fenton_results
 as restrictive for all to public using (false) with check (false);
