-- Synthetic-only contribution workflow; science remains in the existing engine.
create function zscore_private.validate_shared_observation(v jsonb) returns void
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

create table zscore_private.shared_contributions(
 id uuid primary key default gen_random_uuid(), organization_id uuid not null, service_id uuid not null, lot_id uuid not null,
 subject_id uuid not null, visit_id uuid not null, created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 revision bigint not null default 1 check(revision>0),
 status text not null default 'draft' check(status in ('draft','submitted','correction','validated','refused','archived')),
 observation jsonb not null check(jsonb_typeof(observation)='object' and pg_column_size(observation)<=8192),
 foreign key(organization_id,service_id,lot_id) references zscore_private.shared_lots(organization_id,service_id,id) on delete restrict,
 unique(organization_id,service_id,visit_id), unique(organization_id,service_id,id)
);
create index shared_contributions_lot_cursor_idx on zscore_private.shared_contributions(organization_id,service_id,lot_id,id);
create index shared_contributions_author_idx on zscore_private.shared_contributions(created_by);
create table zscore_private.shared_contribution_events(
 organization_id uuid not null,service_id uuid not null,contribution_id uuid not null,
 actor_id uuid not null references auth.users(id) on delete restrict,request_id uuid not null,
 request_digest text not null check(request_digest ~ '^[0-9a-f]{64}$'),revision bigint not null check(revision>0),
 action text not null check(action in ('create','edit','submit','request_correction','validate','refuse','archive')),
 status text not null check(status in ('draft','submitted','correction','validated','refused','archived')),
 reason text check(reason is null or (char_length(trim(reason)) between 1 and 500 and octet_length(reason)<=2000)),
 observation jsonb check(observation is null or (jsonb_typeof(observation)='object' and pg_column_size(observation)<=8192)),
 created_at timestamptz not null default now(),
 foreign key(organization_id,service_id,contribution_id) references zscore_private.shared_contributions(organization_id,service_id,id) on delete restrict,
 primary key(organization_id,service_id,contribution_id,revision),unique(organization_id,actor_id,request_id)
);
create index shared_contribution_events_actor_idx on zscore_private.shared_contribution_events(actor_id);
create index shared_contribution_events_rate_idx on zscore_private.shared_contribution_events(organization_id,actor_id,created_at);
alter table zscore_private.shared_contributions enable row level security;
alter table zscore_private.shared_contribution_events enable row level security;
create policy shared_contributions_no_client on zscore_private.shared_contributions for all to authenticated using(false) with check(false);
create policy shared_contribution_events_no_client on zscore_private.shared_contribution_events for all to authenticated using(false) with check(false);
revoke all on table zscore_private.shared_contributions,zscore_private.shared_contribution_events from public,anon,authenticated,service_role;

create function zscore_private.create_shared_contribution(target_org uuid,target_service uuid,target_lot uuid,subject_key uuid,visit_key uuid,observation jsonb,request_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();prior zscore_private.shared_contribution_events%rowtype;new_id uuid;digest text;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_lot is null or subject_key is null or visit_key is null or request_key is null then raise exception 'invalid_input' using errcode='22023';end if;
 if not zscore_private.clinical_allowed(target_org,target_service,'contribute') then raise exception 'forbidden' using errcode='42501';end if;
 perform zscore_private.validate_shared_observation(observation);
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 if not zscore_private.clinical_allowed(target_org,target_service,'contribute') then raise exception 'forbidden' using errcode='42501';end if;
 if not exists(select 1 from zscore_private.shared_lots l where l.organization_id=target_org and l.service_id=target_service and l.id=target_lot) then raise exception 'forbidden' using errcode='42501';end if;
 digest:=encode(sha256(convert_to(jsonb_build_object('action','create','org',target_org,'service',target_service,'lot',target_lot,'subject',subject_key,'visit',visit_key,'observation',observation)::text,'UTF8')),'hex');
 select * into prior from zscore_private.shared_contribution_events e where e.organization_id=target_org and e.actor_id=actor and e.request_id=request_key;
 if found then
  if prior.request_digest<>digest then raise exception 'request_conflict' using errcode='23505';end if;
  return jsonb_build_object('id',prior.contribution_id,'revision',prior.revision,'status',prior.status);
 end if;
 if (select count(*) from zscore_private.shared_contribution_events e where e.organization_id=target_org and e.actor_id=actor and e.created_at>now()-interval '1 hour')>=300 then raise exception 'quota_or_rate_limit' using errcode='54000';end if;
 insert into zscore_private.shared_contributions(organization_id,service_id,lot_id,subject_id,visit_id,created_by,observation) values(target_org,target_service,target_lot,subject_key,visit_key,actor,observation) returning id into new_id;
 insert into zscore_private.shared_contribution_events(organization_id,service_id,contribution_id,actor_id,request_id,request_digest,revision,action,status,observation) values(target_org,target_service,new_id,actor,request_key,digest,1,'create','draft',observation);
 return jsonb_build_object('id',new_id,'revision',1,'status','draft');
end$$;

create function zscore_private.change_shared_contribution(target_org uuid,target_service uuid,target_contribution uuid,operation text,expected_revision bigint,new_observation jsonb,reason text,request_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();item zscore_private.shared_contributions%rowtype;prior zscore_private.shared_contribution_events%rowtype;digest text;next_status text;next_revision bigint;permission text;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_contribution is null or request_key is null or expected_revision is null or expected_revision<1 or operation is null or operation not in ('edit','submit','request_correction','validate','refuse','archive') then raise exception 'invalid_input' using errcode='22023';end if;
 if operation='edit' then perform zscore_private.validate_shared_observation(new_observation);elsif new_observation is not null then raise exception 'invalid_input' using errcode='22023';end if;
 if operation='submit' then
  if reason is not null then raise exception 'invalid_input' using errcode='22023';end if;
 elsif reason is null or char_length(trim(reason)) not between 1 and 500 or octet_length(reason)>2000 then raise exception 'invalid_input' using errcode='22023';end if;
 permission:=case when operation in ('edit','submit') then 'contribute' else 'review' end;
 if not zscore_private.clinical_allowed(target_org,target_service,permission) then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 if not zscore_private.clinical_allowed(target_org,target_service,permission) then raise exception 'forbidden' using errcode='42501';end if;
 select * into item from zscore_private.shared_contributions c where c.organization_id=target_org and c.service_id=target_service and c.id=target_contribution for update;
 if item.id is null or (permission='contribute' and item.created_by<>actor) or (permission='review' and (item.created_by=actor or not zscore_private.clinical_allowed(target_org,target_service,'read_all'))) then raise exception 'forbidden' using errcode='42501';end if;
 digest:=encode(sha256(convert_to(jsonb_build_object('action',operation,'org',target_org,'service',target_service,'contribution',target_contribution,'expected',expected_revision,'observation',new_observation,'reason',trim(reason))::text,'UTF8')),'hex');
 select * into prior from zscore_private.shared_contribution_events e where e.organization_id=target_org and e.actor_id=actor and e.request_id=request_key;
 if found then
  if prior.request_digest<>digest then raise exception 'request_conflict' using errcode='23505';end if;
  return jsonb_build_object('id',prior.contribution_id,'revision',prior.revision,'status',prior.status);
 end if;
 if item.revision<>expected_revision then raise exception 'contribution_revision_conflict' using errcode='40001';end if;
 if (operation in ('edit','submit') and item.status not in ('draft','correction')) or (operation in ('request_correction','validate','refuse') and item.status<>'submitted') or (operation='archive' and item.status not in ('validated','refused')) then raise exception 'invalid_state' using errcode='22023';end if;
 if (select count(*) from zscore_private.shared_contribution_events e where e.organization_id=target_org and e.actor_id=actor and e.created_at>now()-interval '1 hour')>=300 then raise exception 'quota_or_rate_limit' using errcode='54000';end if;
 next_revision:=item.revision+1;
 next_status:=case operation when 'edit' then item.status when 'submit' then 'submitted' when 'request_correction' then 'correction' when 'validate' then 'validated' when 'refuse' then 'refused' when 'archive' then 'archived' end;
 update zscore_private.shared_contributions c set revision=next_revision,status=next_status,observation=coalesce(new_observation,item.observation),updated_at=now() where c.id=item.id;
 insert into zscore_private.shared_contribution_events(organization_id,service_id,contribution_id,actor_id,request_id,request_digest,revision,action,status,reason,observation) values(target_org,target_service,item.id,actor,request_key,digest,next_revision,operation,next_status,trim(reason),new_observation);
 return jsonb_build_object('id',item.id,'revision',next_revision,'status',next_status);
end$$;

create function zscore_private.list_shared_contributions(target_org uuid,target_service uuid,target_lot uuid,after_id uuid,page_size integer)
returns table(id uuid,subject_id uuid,visit_id uuid,created_by uuid,created_at timestamptz,updated_at timestamptz,revision bigint,status text,observation jsonb)
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();own_ok boolean;all_ok boolean;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_lot is null or page_size is null or page_size not between 1 and 50 then raise exception 'invalid_input' using errcode='22023';end if;
 own_ok:=zscore_private.clinical_allowed(target_org,target_service,'read_own');all_ok:=zscore_private.clinical_allowed(target_org,target_service,'read_all');
 if not(own_ok or all_ok) then raise exception 'forbidden' using errcode='42501';end if;
 if not exists(select 1 from zscore_private.shared_lots l where l.organization_id=target_org and l.service_id=target_service and l.id=target_lot) then raise exception 'forbidden' using errcode='42501';end if;
 return query select c.id,c.subject_id,c.visit_id,c.created_by,c.created_at,c.updated_at,c.revision,c.status,c.observation from zscore_private.shared_contributions c
 where c.organization_id=target_org and c.service_id=target_service and c.lot_id=target_lot and (after_id is null or c.id>after_id) and ((own_ok and c.created_by=actor) or (all_ok and c.status<>'draft')) order by c.id limit page_size;
end$$;
create function zscore_private.list_shared_contribution_history(target_org uuid,target_service uuid,target_contribution uuid,after_revision bigint,page_size integer)
returns table(revision bigint,action text,status text,actor_id uuid,created_at timestamptz,reason text,observation jsonb)
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();item zscore_private.shared_contributions%rowtype;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_contribution is null or after_revision is null or after_revision<0 or page_size is null or page_size not between 1 and 50 then raise exception 'invalid_input' using errcode='22023';end if;
 select * into item from zscore_private.shared_contributions c where c.organization_id=target_org and c.service_id=target_service and c.id=target_contribution;
 if item.id is null or not ((item.created_by=actor and zscore_private.clinical_allowed(target_org,target_service,'read_own')) or (item.status<>'draft' and zscore_private.clinical_allowed(target_org,target_service,'read_all'))) then raise exception 'forbidden' using errcode='42501';end if;
 return query select e.revision,e.action,e.status,e.actor_id,e.created_at,e.reason,e.observation from zscore_private.shared_contribution_events e where e.organization_id=target_org and e.service_id=target_service and e.contribution_id=target_contribution and e.revision>after_revision order by e.revision limit page_size;
end$$;
create function public.collab_create_shared_contribution(target_org uuid,target_service uuid,target_lot uuid,subject_key uuid,visit_key uuid,observation jsonb,request_key uuid) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.create_shared_contribution(target_org,target_service,target_lot,subject_key,visit_key,observation,request_key)$$;
create function public.collab_change_shared_contribution(target_org uuid,target_service uuid,target_contribution uuid,operation text,expected_revision bigint,new_observation jsonb,reason text,request_key uuid) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.change_shared_contribution(target_org,target_service,target_contribution,operation,expected_revision,new_observation,reason,request_key)$$;
create function public.collab_list_shared_contributions(target_org uuid,target_service uuid,target_lot uuid,after_id uuid,page_size integer)
returns table(id uuid,subject_id uuid,visit_id uuid,created_by uuid,created_at timestamptz,updated_at timestamptz,revision bigint,status text,observation jsonb)
language sql stable security invoker set search_path='' as $$select * from zscore_private.list_shared_contributions(target_org,target_service,target_lot,after_id,page_size)$$;
create function public.collab_list_shared_contribution_history(target_org uuid,target_service uuid,target_contribution uuid,after_revision bigint,page_size integer)
returns table(revision bigint,action text,status text,actor_id uuid,created_at timestamptz,reason text,observation jsonb)
language sql stable security invoker set search_path='' as $$select * from zscore_private.list_shared_contribution_history(target_org,target_service,target_contribution,after_revision,page_size)$$;
revoke execute on function zscore_private.create_shared_contribution(uuid,uuid,uuid,uuid,uuid,jsonb,uuid),zscore_private.change_shared_contribution(uuid,uuid,uuid,text,bigint,jsonb,text,uuid),zscore_private.list_shared_contributions(uuid,uuid,uuid,uuid,integer),zscore_private.list_shared_contribution_history(uuid,uuid,uuid,bigint,integer),public.collab_create_shared_contribution(uuid,uuid,uuid,uuid,uuid,jsonb,uuid),public.collab_change_shared_contribution(uuid,uuid,uuid,text,bigint,jsonb,text,uuid),public.collab_list_shared_contributions(uuid,uuid,uuid,uuid,integer),public.collab_list_shared_contribution_history(uuid,uuid,uuid,bigint,integer) from public,anon,authenticated,service_role;
grant execute on function zscore_private.create_shared_contribution(uuid,uuid,uuid,uuid,uuid,jsonb,uuid),zscore_private.change_shared_contribution(uuid,uuid,uuid,text,bigint,jsonb,text,uuid),zscore_private.list_shared_contributions(uuid,uuid,uuid,uuid,integer),zscore_private.list_shared_contribution_history(uuid,uuid,uuid,bigint,integer),public.collab_create_shared_contribution(uuid,uuid,uuid,uuid,uuid,jsonb,uuid),public.collab_change_shared_contribution(uuid,uuid,uuid,text,bigint,jsonb,text,uuid),public.collab_list_shared_contributions(uuid,uuid,uuid,uuid,integer),public.collab_list_shared_contribution_history(uuid,uuid,uuid,bigint,integer) to authenticated;
