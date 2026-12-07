-- H23: bounded authenticated opaque backup of entire clinical service state.
-- No membership/Auth restoration, no plaintext to client, no overwrite of existing records.
create table zscore_private.service_backup_keys(singleton boolean primary key default true check(singleton),encryption_key bytea not null check(octet_length(encryption_key)=32),mac_key bytea not null check(octet_length(mac_key)=32));
alter table zscore_private.service_backup_keys enable row level security;
create policy service_backup_keys_no_client on zscore_private.service_backup_keys for all to authenticated using(false) with check(false);
revoke all on table zscore_private.service_backup_keys from public,anon,authenticated,service_role;
insert into zscore_private.service_backup_keys(singleton,encryption_key,mac_key) values(true,extensions.gen_random_bytes(32),extensions.gen_random_bytes(32));
create table zscore_private.service_backup_actions(
 id uuid primary key default gen_random_uuid(),organization_id uuid not null,service_id uuid not null,actor_id uuid not null references auth.users(id) on delete restrict,
 action text not null check(action in ('export','restore')),backup_id uuid not null,backup_digest text not null check(backup_digest ~ '^[0-9a-f]{64}$'),state_digest text not null check(state_digest ~ '^[0-9a-f]{64}$'),
 request_id uuid,receipt jsonb not null check(jsonb_typeof(receipt)='object' and pg_column_size(receipt)<=8192),created_at timestamptz not null default now(),
 foreign key(organization_id,service_id) references public.collab_services(organization_id,id) on delete restrict,unique(organization_id,actor_id,request_id),
 check((action='export' and request_id is null) or (action='restore' and request_id is not null))
);
create index service_backup_actions_actor_idx on zscore_private.service_backup_actions(organization_id,actor_id,created_at);
create index service_backup_actions_scope_idx on zscore_private.service_backup_actions(organization_id,service_id,backup_id);
create index service_backup_actions_actor_fk_idx on zscore_private.service_backup_actions(actor_id);
alter table zscore_private.service_backup_actions enable row level security;
create policy service_backup_actions_no_client on zscore_private.service_backup_actions for all to authenticated using(false) with check(false);
revoke all on table zscore_private.service_backup_actions from public,anon,authenticated,service_role;
create function zscore_private.authorize_service_backup(target_org uuid,target_service uuid,permission text) returns uuid language plpgsql stable set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or target_org is null or target_service is null or permission is null or permission not in ('export','restore') or not zscore_private.session_ok(true)
 or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin')
 or not(zscore_private.clinical_allowed(target_org,target_service,'read_all') and zscore_private.clinical_allowed(target_org,target_service,permission)) then raise exception 'forbidden' using errcode='42501';end if;
 return actor;
end$$;
create function zscore_private.service_backup_state(target_org uuid,target_service uuid) returns jsonb language plpgsql volatile set search_path='' set timezone='UTC' as $$
declare n bigint;b bigint;total bigint:=0;state jsonb;
begin
 select count(*),coalesce(sum(octet_length(to_jsonb(q)::text)),0) into n,b from (select * from zscore_private.shared_lots t where t.organization_id=target_org and t.service_id=target_service limit 2049) q;
 total:=total+b;if n>2048 or total>1048576 then raise exception 'backup_size_limit' using errcode='54000';end if;
 select count(*),coalesce(sum(octet_length(to_jsonb(q)::text)),0) into n,b from (select * from zscore_private.shared_contributions t where t.organization_id=target_org and t.service_id=target_service limit 2049) q;
 total:=total+b;if n>2048 or total>1048576 then raise exception 'backup_size_limit' using errcode='54000';end if;
 select count(*),coalesce(sum(octet_length(to_jsonb(q)::text)),0) into n,b from (select * from zscore_private.shared_contribution_events t where t.organization_id=target_org and t.service_id=target_service limit 2049) q;
 total:=total+b;if n>2048 or total>1048576 then raise exception 'backup_size_limit' using errcode='54000';end if;
 select count(*),coalesce(sum(octet_length(to_jsonb(q)::text)),0) into n,b from (select * from zscore_private.shared_scientific_evidence t where t.organization_id=target_org and t.service_id=target_service limit 2049) q;
 total:=total+b;if n>2048 or total>1048576 then raise exception 'backup_size_limit' using errcode='54000';end if;
 select count(*),coalesce(sum(octet_length(to_jsonb(q)::text)),0) into n,b from (select * from zscore_private.personal_transfer_requests t where t.organization_id=target_org and t.service_id=target_service limit 2049) q;
 total:=total+b;if n>2048 or total>1048576 then raise exception 'backup_size_limit' using errcode='54000';end if;
 select count(*),coalesce(sum(octet_length(to_jsonb(q)::text)),0) into n,b from (select * from zscore_private.personal_transfer_items t where t.organization_id=target_org and t.service_id=target_service limit 2049) q;
 total:=total+b;if n>2048 or total>1048576 then raise exception 'backup_size_limit' using errcode='54000';end if;
 select count(*),coalesce(sum(octet_length(to_jsonb(q)::text)),0) into n,b from (select * from zscore_private.personal_transfer_decisions t where t.organization_id=target_org and t.service_id=target_service limit 2049) q;
 total:=total+b;if n>2048 or total>1048576 then raise exception 'backup_size_limit' using errcode='54000';end if;
 select count(*),coalesce(sum(octet_length(to_jsonb(q)::text)),0) into n,b from (select * from zscore_private.personal_transfer_materializations t where t.organization_id=target_org and t.service_id=target_service limit 2049) q;
 total:=total+b;if n>2048 or total>1048576 then raise exception 'backup_size_limit' using errcode='54000';end if;
 state:=jsonb_build_object('lots',(select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from zscore_private.shared_lots t where t.organization_id=target_org and t.service_id=target_service),
  'contributions',(select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from zscore_private.shared_contributions t where t.organization_id=target_org and t.service_id=target_service),
  'events',(select coalesce(jsonb_agg(to_jsonb(t) order by t.contribution_id,t.revision), '[]'::jsonb) from zscore_private.shared_contribution_events t where t.organization_id=target_org and t.service_id=target_service),
  'evidence',(select coalesce(jsonb_agg(to_jsonb(t) order by t.contribution_id,t.revision), '[]'::jsonb) from zscore_private.shared_scientific_evidence t where t.organization_id=target_org and t.service_id=target_service),
  'requests',(select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from zscore_private.personal_transfer_requests t where t.organization_id=target_org and t.service_id=target_service),
  'items',(select coalesce(jsonb_agg(to_jsonb(t) order by t.transfer_id,t.ordinal), '[]'::jsonb) from zscore_private.personal_transfer_items t where t.organization_id=target_org and t.service_id=target_service),
  'decisions',(select coalesce(jsonb_agg(to_jsonb(t) order by t.transfer_id), '[]'::jsonb) from zscore_private.personal_transfer_decisions t where t.organization_id=target_org and t.service_id=target_service),
  'materializations',(select coalesce(jsonb_agg(to_jsonb(t) order by t.transfer_id,t.ordinal), '[]'::jsonb) from zscore_private.personal_transfer_materializations t where t.organization_id=target_org and t.service_id=target_service));
 if octet_length(state::text)>1040000 then raise exception 'backup_size_limit' using errcode='54000';end if;
 return state;
end$$;
create function zscore_private.create_service_backup(target_org uuid,target_service uuid) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare actor uuid;k zscore_private.service_backup_keys%rowtype;state jsonb;body jsonb;bid uuid:=gen_random_uuid();captured timestamptz;cipher bytea;digest text;mac text;counts jsonb;sd text;
begin
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'export');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'export');
 if (select count(*) from zscore_private.service_backup_actions a where a.organization_id=target_org and a.actor_id=actor and a.action='export' and a.created_at>now()-interval '1 hour')>=6 then raise exception 'quota_or_rate_limit' using errcode='54000';end if;
 state:=zscore_private.service_backup_state(target_org,target_service);captured:=clock_timestamp();counts:=jsonb_build_object('lots',jsonb_array_length(state->'lots'),'contributions',jsonb_array_length(state->'contributions'),'events',jsonb_array_length(state->'events'),'evidence',jsonb_array_length(state->'evidence'),'requests',jsonb_array_length(state->'requests'),'items',jsonb_array_length(state->'items'),'decisions',jsonb_array_length(state->'decisions'),'materializations',jsonb_array_length(state->'materializations'));
 body:=jsonb_build_object('format','zscore-service-backup','version',1,'backup_id',bid,'organization_id',target_org,'service_id',target_service,'created_at',captured,'tables',state);
 if octet_length(body::text)>1048576 then raise exception 'backup_size_limit' using errcode='54000';end if;
 select * into strict k from zscore_private.service_backup_keys where singleton;
 cipher:=extensions.pgp_sym_encrypt(body::text,encode(k.encryption_key,'hex'),'cipher-algo=aes256,compress-algo=0');
 digest:=encode(sha256(cipher),'hex');mac:=encode(extensions.hmac(cipher,k.mac_key,'sha256'),'hex');sd:=encode(sha256(convert_to(state::text,'UTF8')),'hex');
 insert into zscore_private.service_backup_actions(organization_id,service_id,actor_id,action,backup_id,backup_digest,state_digest,receipt) values(target_org,target_service,actor,'export',bid,digest,sd,counts);
 return jsonb_build_object('format','zscore-service-backup','version',1,'backup_id',bid,'organization_id',target_org,'service_id',target_service,'created_at',captured,'counts',counts,'ciphertext',replace(encode(cipher,'base64'),chr(10),''),'mac',mac,'digest',digest);
end$$;
create function zscore_private.decode_service_backup(target_org uuid,target_service uuid,ciphertext text,mac text) returns jsonb language plpgsql stable set search_path='' set timezone='UTC' as $$
declare k zscore_private.service_backup_keys%rowtype;cipher bytea;body jsonb;plain text;field text;
begin
 if ciphertext is null or char_length(ciphertext) not between 4 and 1500000 or char_length(ciphertext)%4<>0 or ciphertext !~ '^[A-Za-z0-9+/]+={0,2}$' or mac is null or mac !~ '^[0-9a-f]{64}$' then raise exception 'invalid_backup' using errcode='22023';end if;
 select * into strict k from zscore_private.service_backup_keys where singleton;
 begin
  cipher:=decode(ciphertext,'base64');if encode(extensions.hmac(cipher,k.mac_key,'sha256'),'hex')<>mac then raise exception 'invalid_backup' using errcode='22023';end if;
  plain:=extensions.pgp_sym_decrypt(cipher,encode(k.encryption_key,'hex'));if octet_length(plain)>1048576 then raise exception 'invalid_backup' using errcode='22023';end if;body:=plain::jsonb;
 exception when others then raise exception 'invalid_backup' using errcode='22023';end;
 if body->>'format' is distinct from 'zscore-service-backup' or body->'version' is distinct from '1'::jsonb or jsonb_typeof(body->'tables') is distinct from 'object' then raise exception 'invalid_backup' using errcode='22023';end if;
 if body->>'organization_id' is distinct from target_org::text or body->>'service_id' is distinct from target_service::text then raise exception 'forbidden' using errcode='42501';end if;
 if (select count(*) from jsonb_object_keys(body->'tables'))<>8 then raise exception 'invalid_backup' using errcode='22023';end if;
 foreach field in array array['lots','contributions','events','evidence','requests','items','decisions','materializations'] loop
  if jsonb_typeof(body->'tables'->field) is distinct from 'array' then raise exception 'invalid_backup' using errcode='22023';end if;
  if jsonb_array_length(body->'tables'->field)>2048 then raise exception 'invalid_backup' using errcode='22023';end if;
 end loop;return body;
end$$;
create function zscore_private.plan_service_backup(body jsonb,state jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare summary jsonb:='{}';m bigint;e bigint;x bigint;missing_total bigint:=0;conflict_total bigint:=0;plan jsonb;
begin
 select count(*) filter(where c.v is null),count(*) filter(where c.v=s.v),count(*) filter(where c.v is not null and c.v<>s.v) into m,e,x from jsonb_array_elements(body->'tables'->'lots') s(v) left join jsonb_array_elements(state->'lots') c(v) on c.v->>'id'=s.v->>'id';
 summary:=summary||jsonb_build_object('lots',jsonb_build_object('missing',m,'matching',e,'conflicts',x,'additional',jsonb_array_length(state->'lots')-e-x));missing_total:=missing_total+m;conflict_total:=conflict_total+x;
 select count(*) filter(where c.v is null),count(*) filter(where c.v=s.v),count(*) filter(where c.v is not null and c.v<>s.v) into m,e,x from jsonb_array_elements(body->'tables'->'contributions') s(v) left join jsonb_array_elements(state->'contributions') c(v) on c.v->>'id'=s.v->>'id';
 summary:=summary||jsonb_build_object('contributions',jsonb_build_object('missing',m,'matching',e,'conflicts',x,'additional',jsonb_array_length(state->'contributions')-e-x));missing_total:=missing_total+m;conflict_total:=conflict_total+x;
 select count(*) filter(where c.v is null),count(*) filter(where c.v=s.v),count(*) filter(where c.v is not null and c.v<>s.v) into m,e,x from jsonb_array_elements(body->'tables'->'events') s(v) left join jsonb_array_elements(state->'events') c(v) on c.v->>'contribution_id'=s.v->>'contribution_id' and c.v->>'revision'=s.v->>'revision';
 summary:=summary||jsonb_build_object('events',jsonb_build_object('missing',m,'matching',e,'conflicts',x,'additional',jsonb_array_length(state->'events')-e-x));missing_total:=missing_total+m;conflict_total:=conflict_total+x;
 select count(*) filter(where c.v is null),count(*) filter(where c.v=s.v),count(*) filter(where c.v is not null and c.v<>s.v) into m,e,x from jsonb_array_elements(body->'tables'->'evidence') s(v) left join jsonb_array_elements(state->'evidence') c(v) on c.v->>'contribution_id'=s.v->>'contribution_id' and c.v->>'revision'=s.v->>'revision';
 summary:=summary||jsonb_build_object('evidence',jsonb_build_object('missing',m,'matching',e,'conflicts',x,'additional',jsonb_array_length(state->'evidence')-e-x));missing_total:=missing_total+m;conflict_total:=conflict_total+x;
 select count(*) filter(where c.v is null),count(*) filter(where c.v=s.v),count(*) filter(where c.v is not null and c.v<>s.v) into m,e,x from jsonb_array_elements(body->'tables'->'requests') s(v) left join jsonb_array_elements(state->'requests') c(v) on c.v->>'id'=s.v->>'id';
 summary:=summary||jsonb_build_object('requests',jsonb_build_object('missing',m,'matching',e,'conflicts',x,'additional',jsonb_array_length(state->'requests')-e-x));missing_total:=missing_total+m;conflict_total:=conflict_total+x;
 select count(*) filter(where c.v is null),count(*) filter(where c.v=s.v),count(*) filter(where c.v is not null and c.v<>s.v) into m,e,x from jsonb_array_elements(body->'tables'->'items') s(v) left join jsonb_array_elements(state->'items') c(v) on c.v->>'transfer_id'=s.v->>'transfer_id' and c.v->>'ordinal'=s.v->>'ordinal';
 summary:=summary||jsonb_build_object('items',jsonb_build_object('missing',m,'matching',e,'conflicts',x,'additional',jsonb_array_length(state->'items')-e-x));missing_total:=missing_total+m;conflict_total:=conflict_total+x;
 select count(*) filter(where c.v is null),count(*) filter(where c.v=s.v),count(*) filter(where c.v is not null and c.v<>s.v) into m,e,x from jsonb_array_elements(body->'tables'->'decisions') s(v) left join jsonb_array_elements(state->'decisions') c(v) on c.v->>'transfer_id'=s.v->>'transfer_id';
 summary:=summary||jsonb_build_object('decisions',jsonb_build_object('missing',m,'matching',e,'conflicts',x,'additional',jsonb_array_length(state->'decisions')-e-x));missing_total:=missing_total+m;conflict_total:=conflict_total+x;
 select count(*) filter(where c.v is null),count(*) filter(where c.v=s.v),count(*) filter(where c.v is not null and c.v<>s.v) into m,e,x from jsonb_array_elements(body->'tables'->'materializations') s(v) left join jsonb_array_elements(state->'materializations') c(v) on c.v->>'transfer_id'=s.v->>'transfer_id' and c.v->>'ordinal'=s.v->>'ordinal';
 summary:=summary||jsonb_build_object('materializations',jsonb_build_object('missing',m,'matching',e,'conflicts',x,'additional',jsonb_array_length(state->'materializations')-e-x));missing_total:=missing_total+m;conflict_total:=conflict_total+x;
 plan:=jsonb_build_object('format','zscore-service-backup-plan','version',1,'backup_id',body->'backup_id','organization_id',body->'organization_id','service_id',body->'service_id','created_at',body->'created_at','tables',summary,'missing',missing_total,'conflicts',conflict_total,'current_state_digest',encode(sha256(convert_to(state::text,'UTF8')),'hex'));
 return plan||jsonb_build_object('plan_digest',encode(sha256(convert_to(plan::text,'UTF8')),'hex'));
end$$;
create function zscore_private.inspect_service_backup(target_org uuid,target_service uuid,ciphertext text,mac text) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare actor uuid;body jsonb;state jsonb;
begin
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');
 body:=zscore_private.decode_service_backup(target_org,target_service,ciphertext,mac);state:=zscore_private.service_backup_state(target_org,target_service);
 return zscore_private.plan_service_backup(body,state);
end$$;
create function zscore_private.restore_service_backup(target_org uuid,target_service uuid,ciphertext text,mac text,expected_plan_digest text,safety_backup_id uuid,request_key uuid) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare actor uuid;body jsonb;state jsonb;plan jsonb;after_plan jsonb;bid uuid;digest text;prior zscore_private.service_backup_actions%rowtype;receipt jsonb;r zscore_private.shared_contributions%rowtype;source_obs jsonb;final_obs jsonb;
begin
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');
 perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 if expected_plan_digest is null or expected_plan_digest !~ '^[0-9a-f]{64}$' or safety_backup_id is null or request_key is null then raise exception 'invalid_input' using errcode='22023';end if;
 body:=zscore_private.decode_service_backup(target_org,target_service,ciphertext,mac);bid:=(body->>'backup_id')::uuid;digest:=encode(sha256(decode(ciphertext,'base64')),'hex');
 select * into prior from zscore_private.service_backup_actions a where a.organization_id=target_org and a.actor_id=actor and a.request_id=request_key;
 if found then
  if prior.action<>'restore' or prior.service_id<>target_service or prior.backup_id<>bid or prior.backup_digest<>digest or prior.receipt->>'plan_digest' is distinct from expected_plan_digest or prior.receipt->>'safety_backup_id' is distinct from safety_backup_id::text then raise exception 'request_conflict' using errcode='23505';end if;return prior.receipt;
 end if;
 if (select count(*) from zscore_private.service_backup_actions a where a.organization_id=target_org and a.actor_id=actor and a.action='restore' and a.created_at>now()-interval '1 hour')>=6 then raise exception 'quota_or_rate_limit' using errcode='54000';end if;
 state:=zscore_private.service_backup_state(target_org,target_service);plan:=zscore_private.plan_service_backup(body,state);
 if plan->>'plan_digest' is distinct from expected_plan_digest or (plan->>'conflicts')::bigint<>0 then raise exception 'backup_conflict' using errcode='40001';end if;
 if not exists(select 1 from zscore_private.service_backup_actions a where a.organization_id=target_org and a.service_id=target_service and a.actor_id=actor and a.action='export' and a.backup_id=safety_backup_id and a.state_digest=plan->>'current_state_digest' and a.created_at>now()-interval '30 minutes') then raise exception 'safety_backup_required' using errcode='40001';end if;
 -- The materialization FK is deferred. Keep the visit reservation trigger enabled.
 insert into zscore_private.shared_lots select s.* from jsonb_populate_recordset(null::zscore_private.shared_lots,body->'tables'->'lots') s where not exists(select 1 from zscore_private.shared_lots t where t.organization_id=target_org and t.service_id=target_service and t.id=s.id);
 insert into zscore_private.personal_transfer_requests select s.* from jsonb_populate_recordset(null::zscore_private.personal_transfer_requests,body->'tables'->'requests') s where not exists(select 1 from zscore_private.personal_transfer_requests t where t.organization_id=target_org and t.service_id=target_service and t.id=s.id);
 insert into zscore_private.personal_transfer_items select s.* from jsonb_populate_recordset(null::zscore_private.personal_transfer_items,body->'tables'->'items') s where not exists(select 1 from zscore_private.personal_transfer_items t where t.organization_id=target_org and t.service_id=target_service and t.transfer_id=s.transfer_id and t.ordinal=s.ordinal);
 insert into zscore_private.personal_transfer_decisions select s.* from jsonb_populate_recordset(null::zscore_private.personal_transfer_decisions,body->'tables'->'decisions') s where not exists(select 1 from zscore_private.personal_transfer_decisions t where t.organization_id=target_org and t.service_id=target_service and t.transfer_id=s.transfer_id);
 insert into zscore_private.personal_transfer_materializations select s.* from jsonb_populate_recordset(null::zscore_private.personal_transfer_materializations,body->'tables'->'materializations') s where not exists(select 1 from zscore_private.personal_transfer_materializations t where t.organization_id=target_org and t.service_id=target_service and t.transfer_id=s.transfer_id and t.ordinal=s.ordinal);
 for r in select s.* from jsonb_populate_recordset(null::zscore_private.shared_contributions,body->'tables'->'contributions') s where not exists(select 1 from zscore_private.shared_contributions t where t.organization_id=target_org and t.service_id=target_service and t.id=s.id) loop
  final_obs:=r.observation;
  select t.observation into source_obs from zscore_private.personal_transfer_materializations m join zscore_private.personal_transfer_items t on t.organization_id=m.organization_id and t.service_id=m.service_id and t.transfer_id=m.transfer_id and t.ordinal=m.ordinal where m.organization_id=target_org and m.service_id=target_service and m.contribution_id=r.id;
  if found then r.observation:=source_obs;end if;
  insert into zscore_private.shared_contributions(id,organization_id,service_id,lot_id,subject_id,visit_id,created_by,created_at,updated_at,revision,status,observation) values(r.id,r.organization_id,r.service_id,r.lot_id,r.subject_id,r.visit_id,r.created_by,r.created_at,r.updated_at,r.revision,r.status,r.observation);
  if r.observation<>final_obs then update zscore_private.shared_contributions set observation=final_obs where organization_id=target_org and service_id=target_service and id=r.id;end if;
 end loop;
 insert into zscore_private.shared_contribution_events select s.* from jsonb_populate_recordset(null::zscore_private.shared_contribution_events,body->'tables'->'events') s where not exists(select 1 from zscore_private.shared_contribution_events t where t.organization_id=target_org and t.service_id=target_service and t.contribution_id=s.contribution_id and t.revision=s.revision);
 insert into zscore_private.shared_scientific_evidence select s.* from jsonb_populate_recordset(null::zscore_private.shared_scientific_evidence,body->'tables'->'evidence') s where not exists(select 1 from zscore_private.shared_scientific_evidence t where t.organization_id=target_org and t.service_id=target_service and t.contribution_id=s.contribution_id and t.revision=s.revision);
 after_plan:=zscore_private.plan_service_backup(body,zscore_private.service_backup_state(target_org,target_service));
 if (after_plan->>'missing')::bigint<>0 or (after_plan->>'conflicts')::bigint<>0 then raise exception 'backup_conflict' using errcode='40001';end if;
 receipt:=jsonb_build_object('format','zscore-service-restore-receipt','version',1,'organization_id',target_org,'service_id',target_service,'backup_id',bid,'safety_backup_id',safety_backup_id,'plan_digest',expected_plan_digest,'inserted',(plan->>'missing')::bigint,'created_at',clock_timestamp());
 insert into zscore_private.service_backup_actions(organization_id,service_id,actor_id,action,backup_id,backup_digest,state_digest,request_id,receipt) values(target_org,target_service,actor,'restore',bid,digest,after_plan->>'current_state_digest',request_key,receipt);
 return receipt;
end$$;
create function public.collab_create_service_backup(target_org uuid,target_service uuid) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.create_service_backup(target_org,target_service)$$;
create function public.collab_inspect_service_backup(target_org uuid,target_service uuid,ciphertext text,mac text) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.inspect_service_backup(target_org,target_service,ciphertext,mac)$$;
create function public.collab_restore_service_backup(target_org uuid,target_service uuid,ciphertext text,mac text,expected_plan_digest text,safety_backup_id uuid,request_key uuid) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.restore_service_backup(target_org,target_service,ciphertext,mac,expected_plan_digest,safety_backup_id,request_key)$$;
revoke execute on function zscore_private.authorize_service_backup(uuid,uuid,text),zscore_private.service_backup_state(uuid,uuid),zscore_private.decode_service_backup(uuid,uuid,text,text),zscore_private.plan_service_backup(jsonb,jsonb) from public,anon,authenticated,service_role;
revoke execute on function zscore_private.create_service_backup(uuid,uuid),zscore_private.inspect_service_backup(uuid,uuid,text,text),zscore_private.restore_service_backup(uuid,uuid,text,text,text,uuid,uuid),public.collab_create_service_backup(uuid,uuid),public.collab_inspect_service_backup(uuid,uuid,text,text),public.collab_restore_service_backup(uuid,uuid,text,text,text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.create_service_backup(uuid,uuid),zscore_private.inspect_service_backup(uuid,uuid,text,text),zscore_private.restore_service_backup(uuid,uuid,text,text,text,uuid,uuid),public.collab_create_service_backup(uuid,uuid),public.collab_inspect_service_backup(uuid,uuid,text,text),public.collab_restore_service_backup(uuid,uuid,text,text,text,uuid,uuid) to authenticated;
