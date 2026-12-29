-- Rollback script for Migration #54 (20261229023821_collaboration_fenton_2025; originally staged as 20261226000000)
-- Reversibility guarantee:
-- - Drops ONLY the 3 Fenton collaborative RPCs, helper functions, and zscore_private.shared_fenton_results.
-- - Restores zscore_private.validate_shared_observation(jsonb) to its exact pre-#54 definition (migration #53).
-- - Leaves ALL WHO, CDC, INTERGROWTH, organization, service, membership, and shared lot tables 100% untouched.
--
-- WARNING: Execute ONLY if reverting collaborative Fenton 2025. Verify backup before dropping shared_fenton_results.

begin;

drop function if exists public.collab_write_fenton_observation(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,bigint,text,jsonb,uuid);
drop function if exists public.collab_read_fenton_result(uuid,uuid,uuid,uuid,bigint);
drop function if exists public.collab_export_fenton_lot_results(uuid,uuid,uuid);
drop function if exists zscore_private.write_fenton_observation(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,bigint,text,jsonb,uuid);
drop function if exists zscore_private.read_fenton_result(uuid,uuid,uuid,uuid,bigint);
drop function if exists zscore_private.export_fenton_lot_results(uuid,uuid,uuid);
drop function if exists zscore_private.fenton_request_digest(uuid,uuid,uuid,uuid,uuid,uuid,bigint,text,jsonb,jsonb);
drop function if exists zscore_private.validate_fenton_provenance(jsonb,jsonb);
drop table if exists zscore_private.shared_fenton_results;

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
 if profile not in ('who','us','intergrowth') or v->>'gender' not in ('M','F') or v->>'position' not in ('','L','H') or v->>'oedema' not in ('','n','y') then raise exception 'invalid_observation' using errcode='22023';end if;
 for k,x in select key,value from jsonb_each(v) loop
  if k in ('schemaVersion','growthProfile','ageMode','measurementDate','gender','position','oedema') then continue;
  elsif k='birthDate' then
   if jsonb_typeof(x)<>'string' then raise exception 'invalid_observation' using errcode='22023';end if;
  elsif k in ('ageYears','ageMonths','ageDays','ageTotalMonths','postmenstrualDays','gestationalAgeWeeks','gestationalAgeDays','weight','height','muac','headCircumference','tricepsSkinfold','subscapularSkinfold') then
   if jsonb_typeof(x)<>'number' then raise exception 'invalid_observation' using errcode='22023';end if;
   n:=(x#>>'{}')::numeric;
   if n<0 or n>1000000000 then raise exception 'invalid_observation' using errcode='22023';end if;
   if k in ('ageYears','ageMonths','ageDays','postmenstrualDays','gestationalAgeWeeks','gestationalAgeDays') and trunc(n)<>n then raise exception 'invalid_observation' using errcode='22023';end if;
   if (k='muac' and n not between 50 and 400) or (k in ('tricepsSkinfold','subscapularSkinfold') and n not between 1.8 and 40) or (k='headCircumference' and profile<>'intergrowth' and n not between 25 and 64) then raise exception 'invalid_observation' using errcode='22023';end if;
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
 if profile<>'who' and v->>'careProtocol' in ('niger2023','niger2025') then raise exception 'invalid_observation' using errcode='22023';end if;
 if profile='intergrowth' then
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

commit;
