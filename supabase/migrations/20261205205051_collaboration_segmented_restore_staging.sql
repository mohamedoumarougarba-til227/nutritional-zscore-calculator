-- H23: authenticated, resumable restore intake. No writes to live clinical
-- tables, no publication, no overwrite, no clinical-gate change.
create table zscore_private.segmented_restore_sessions(
 session_id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,service_id uuid not null,actor_id uuid not null references auth.users(id) on delete restrict,
 request_key uuid not null,backup_id uuid not null,source_revision uuid not null,source_created_at timestamptz not null,
 created_at timestamptz not null default clock_timestamp(),expires_at timestamptz not null,
 state text not null default 'receiving' check(state in ('receiving','sealed','staged','cancelled','expired')),
 dataset integer not null default 1 check(dataset between 1 and 9),
 last_key uuid,last_subkey bigint,
 next_sequence bigint not null default 1 check(next_sequence between 1 and 9007199254740991),
 last_digest text not null check(last_digest~'^[0-9a-f]{64}$'),
 manifest_digest text check(manifest_digest~'^[0-9a-f]{64}$'),
 counts jsonb not null default '{"lots":0,"contributions":0,"events":0,"evidence":0,"requests":0,"items":0,"decisions":0,"materializations":0}'::jsonb check(jsonb_typeof(counts)='object' and pg_column_size(counts)<=4096),
 check((last_key is null)=(last_subkey is null)),
 foreign key(organization_id,service_id) references public.collab_services(organization_id,id) on delete restrict,
 unique(organization_id,actor_id,request_key)
);
create index segmented_restore_actor_idx on zscore_private.segmented_restore_sessions(actor_id,organization_id,created_at);
create index segmented_restore_scope_idx on zscore_private.segmented_restore_sessions(organization_id,service_id,actor_id,created_at);
create index segmented_restore_expiry_idx on zscore_private.segmented_restore_sessions(expires_at);
create table zscore_private.segmented_restore_frames(
 session_id uuid not null references zscore_private.segmented_restore_sessions(session_id) on delete restrict,
 sequence bigint not null check(sequence>=0),digest text not null check(digest~'^[0-9a-f]{64}$'),
 cipher_digest text not null check(cipher_digest~'^[0-9a-f]{64}$'),primary key(session_id,sequence)
);
create table zscore_private.segmented_restore_rows(
 session_id uuid not null references zscore_private.segmented_restore_sessions(session_id) on delete restrict,
 dataset integer not null check(dataset between 1 and 8),row_key uuid not null,row_subkey bigint not null check(row_subkey>=0),
 body jsonb not null check(jsonb_typeof(body)='object' and octet_length(body::text)<=524288),
 primary key(session_id,dataset,row_key,row_subkey)
);
alter table zscore_private.segmented_restore_sessions enable row level security;
alter table zscore_private.segmented_restore_frames enable row level security;
alter table zscore_private.segmented_restore_rows enable row level security;
create policy segmented_restore_sessions_no_client on zscore_private.segmented_restore_sessions for all to authenticated using(false) with check(false);
create policy segmented_restore_frames_no_client on zscore_private.segmented_restore_frames for all to authenticated using(false) with check(false);
create policy segmented_restore_rows_no_client on zscore_private.segmented_restore_rows for all to authenticated using(false) with check(false);
revoke all on table zscore_private.segmented_restore_sessions,zscore_private.segmented_restore_frames,zscore_private.segmented_restore_rows from public,anon,authenticated,service_role;

create function zscore_private.segmented_restore_status(s zscore_private.segmented_restore_sessions) returns jsonb
language sql stable set search_path='' set timezone='UTC' as $$
 select jsonb_build_object('format','zscore-service-restore-stage','version',2,'session_id',s.session_id,'backup_id',s.backup_id,
 'organization_id',s.organization_id,'service_id',s.service_id,'state',s.state,'next_sequence',s.next_sequence,'last_digest',s.last_digest,
 'manifest_digest',s.manifest_digest,'counts',s.counts,'source_created_at',s.source_created_at)
$$;
create function zscore_private.check_segmented_restore_body(b jsonb) returns void
language plpgsql immutable set search_path='' as $$
begin
 if jsonb_typeof(b) is distinct from 'object' or not(b ?& array['format','version','key_version','backup_id','organization_id','service_id','revision_id','created_at','kind','sequence','previous_digest','dataset','row_count','complete','counts','segment_count','rows'])
 or (select count(*) from jsonb_object_keys(b))<>17 or jsonb_typeof(b->'sequence') is distinct from 'number'
 or coalesce(b->>'sequence','')!~'^[0-9]{1,16}$' or (b->>'sequence')::bigint>9007199254740990
 or jsonb_typeof(b->'row_count') is distinct from 'number' or coalesce(b->>'row_count','')!~'^[0-9]{1,2}$' or (b->>'row_count')::integer>64
 or jsonb_typeof(b->'complete') is distinct from 'boolean' or jsonb_typeof(b->'created_at') is distinct from 'string'
 then raise exception 'invalid_segment' using errcode='22023';end if;
end$$;
-- The archive was authenticated using the original service keys. Require the
-- exact current row type and canonical representation, not merely a subset
-- accepted by jsonb_populate_record. Relationships are qualified separately.
create function zscore_private.check_segmented_restore_row(target_org uuid,target_service uuid,dataset integer,v jsonb) returns jsonb
language plpgsql stable set search_path='' set timezone='UTC' as $$
declare
 tables constant text[]:=array['shared_lots','shared_contributions','shared_contribution_events','shared_scientific_evidence','personal_transfer_requests','personal_transfer_items','personal_transfer_decisions','personal_transfer_materializations']::text[];
 keys constant text[]:=array['id','id','contribution_id','contribution_id','id','transfer_id','transfer_id','transfer_id']::text[];
 subkeys constant text[]:=array[null,null,'revision','revision',null,'ordinal',null,'ordinal']::text[];
 typed jsonb;k uuid;n bigint;
begin
 if dataset is null or dataset not between 1 and 8 or jsonb_typeof(v) is distinct from 'object' or octet_length(v::text)>524288
 or v->>'organization_id' is distinct from target_org::text or v->>'service_id' is distinct from target_service::text
 then raise exception 'invalid_segment_row' using errcode='22023';end if;
 begin
  execute format('select to_jsonb(q) from jsonb_populate_record(null::zscore_private.%I,$1) q',tables[dataset]) into typed using v;
  k:=(v->>keys[dataset])::uuid;
  n:=case when subkeys[dataset] is null then 0 else (v->>subkeys[dataset])::bigint end;
 exception when others then raise exception 'invalid_segment_row' using errcode='22023';end;
 if typed is distinct from v or k is null or n is null or n<0 or (subkeys[dataset] is not null and n<1)
 then raise exception 'invalid_segment_row' using errcode='22023';end if;
 return jsonb_build_object('key',k,'subkey',n);
end$$;

create function zscore_private.begin_segmented_service_restore(target_org uuid,target_service uuid,request_key uuid,envelope jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare actor uuid;b jsonb;s zscore_private.segmented_restore_sessions%rowtype;bid uuid;source_rev uuid;source_time timestamptz;
begin
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');
 perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 if request_key is null then raise exception 'invalid_input' using errcode='22023';end if;
 b:=zscore_private.decode_service_segment(target_org,target_service,envelope);perform zscore_private.check_segmented_restore_body(b);
 if b->>'kind' is distinct from 'header' or b->'sequence' is distinct from '0'::jsonb or b->'previous_digest' is distinct from 'null'::jsonb
 or b->'dataset' is distinct from 'null'::jsonb or b->'row_count' is distinct from '0'::jsonb or b->'complete' is distinct from 'false'::jsonb
 or b->'counts' is distinct from 'null'::jsonb or b->'segment_count' is distinct from 'null'::jsonb or b->'rows' is distinct from 'null'::jsonb
 then raise exception 'invalid_segment' using errcode='22023';end if;
 begin bid:=(b->>'backup_id')::uuid;source_rev:=(b->>'revision_id')::uuid;source_time:=(b->>'created_at')::timestamptz;
 exception when others then raise exception 'invalid_segment' using errcode='22023';end;
 if bid is null or source_rev is null or source_time is null or not isfinite(source_time) then raise exception 'invalid_segment' using errcode='22023';end if;
 select * into s from zscore_private.segmented_restore_sessions x where x.organization_id=target_org and x.actor_id=actor and x.request_key=begin_segmented_service_restore.request_key for update;
 if found then
  if s.service_id<>target_service or s.backup_id<>bid or s.source_revision<>source_rev or s.source_created_at<>source_time or s.state not in ('receiving','sealed','staged') or s.expires_at<=clock_timestamp()
  or not exists(select 1 from zscore_private.segmented_restore_frames f where f.session_id=s.session_id and f.sequence=0 and f.digest=envelope->>'digest' and f.cipher_digest=envelope->>'cipher_digest')
  then raise exception 'request_conflict' using errcode='23505';end if;
  return zscore_private.segmented_restore_status(s);
 end if;
 if (select count(*) from zscore_private.segmented_restore_sessions x where x.organization_id=target_org and x.actor_id=actor and x.created_at>clock_timestamp()-interval '1 hour')>=6
 or (select count(*) from zscore_private.segmented_restore_sessions x where x.organization_id=target_org and x.actor_id=actor and x.state in ('receiving','sealed','staged') and x.expires_at>clock_timestamp())>=2
 then raise exception 'quota_or_rate_limit' using errcode='54000';end if;
 insert into zscore_private.segmented_restore_sessions(organization_id,service_id,actor_id,request_key,backup_id,source_revision,source_created_at,expires_at,last_digest)
 values(target_org,target_service,actor,request_key,bid,source_rev,source_time,clock_timestamp()+interval '24 hours',envelope->>'digest') returning * into s;
 insert into zscore_private.segmented_restore_frames(session_id,sequence,digest,cipher_digest) values(s.session_id,0,envelope->>'digest',envelope->>'cipher_digest');
 return zscore_private.segmented_restore_status(s);
end$$;

create function zscore_private.append_segmented_service_restore(target_org uuid,target_service uuid,target_session uuid,envelope jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare actor uuid;s zscore_private.segmented_restore_sessions%rowtype;b jsonb;seq bigint;n integer;done boolean;v jsonb;identity jsonb;k uuid;subkey bigint;dataset_name text;
 datasets constant text[]:=array['lots','contributions','events','evidence','requests','items','decisions','materializations']::text[];
begin
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 select * into s from zscore_private.segmented_restore_sessions x where x.session_id=target_session and x.organization_id=target_org and x.service_id=target_service and x.actor_id=actor for update;
 if not found or s.state not in ('receiving','sealed','staged') or s.expires_at<=clock_timestamp() then raise exception 'forbidden' using errcode='42501';end if;
 b:=zscore_private.decode_service_segment(target_org,target_service,envelope);perform zscore_private.check_segmented_restore_body(b);
 if b->>'backup_id' is distinct from s.backup_id::text or b->>'revision_id' is distinct from s.source_revision::text or (b->>'created_at')::timestamptz is distinct from s.source_created_at
 then raise exception 'invalid_segment' using errcode='22023';end if;
 seq:=(b->>'sequence')::bigint;
 if seq<s.next_sequence then
  if not exists(select 1 from zscore_private.segmented_restore_frames f where f.session_id=s.session_id and f.sequence=seq and f.digest=envelope->>'digest' and f.cipher_digest=envelope->>'cipher_digest')
   then raise exception 'request_conflict' using errcode='23505';end if;
  return zscore_private.segmented_restore_status(s);
 end if;
 if s.state<>'receiving' or seq<>s.next_sequence or b->>'previous_digest' is distinct from s.last_digest then raise exception 'request_conflict' using errcode='23505';end if;
 if b->>'kind'='manifest' then
  if s.dataset<>9 or b->'counts' is distinct from s.counts or b->'segment_count' is distinct from to_jsonb(seq-1)
  or b->'dataset' is distinct from 'null'::jsonb or b->'row_count' is distinct from '0'::jsonb or b->'complete' is distinct from 'true'::jsonb or b->'rows' is distinct from 'null'::jsonb
  then raise exception 'invalid_segment_manifest' using errcode='22023';end if;
  s.state:='sealed';s.manifest_digest:=envelope->>'digest';
 else
  if b->>'kind' is distinct from 'segment' or s.dataset>8 or b->>'dataset' is distinct from datasets[s.dataset]
  or b->'counts' is distinct from 'null'::jsonb or b->'segment_count' is distinct from 'null'::jsonb or jsonb_typeof(b->'rows') is distinct from 'array'
  then raise exception 'invalid_segment' using errcode='22023';end if;
  n:=jsonb_array_length(b->'rows');done:=(b->>'complete')::boolean;
  if n>64 or n<>(b->>'row_count')::integer or (n=0 and not done) then raise exception 'invalid_segment' using errcode='22023';end if;
  dataset_name:=datasets[s.dataset];
  for v in select value from jsonb_array_elements(b->'rows') loop
   identity:=zscore_private.check_segmented_restore_row(target_org,target_service,s.dataset,v);
   k:=(identity->>'key')::uuid;subkey:=(identity->>'subkey')::bigint;
   if s.last_key is not null and (k,subkey)<=(s.last_key,s.last_subkey) then raise exception 'duplicate_or_unordered_restore_row' using errcode='23505';end if;
   insert into zscore_private.segmented_restore_rows(session_id,dataset,row_key,row_subkey,body) values(s.session_id,s.dataset,k,subkey,v);
   s.last_key:=k;s.last_subkey:=subkey;
  end loop;
  s.counts:=jsonb_set(s.counts,array[dataset_name],to_jsonb((s.counts->>dataset_name)::bigint+n));
  if (s.counts->>dataset_name)::bigint>9007199254740991 then raise exception 'counter_overflow' using errcode='54000';end if;
  if done then s.dataset:=s.dataset+1;s.last_key:=null;s.last_subkey:=null;end if;
 end if;
 insert into zscore_private.segmented_restore_frames(session_id,sequence,digest,cipher_digest) values(s.session_id,seq,envelope->>'digest',envelope->>'cipher_digest');
 update zscore_private.segmented_restore_sessions x set state=s.state,dataset=s.dataset,last_key=s.last_key,last_subkey=s.last_subkey,
 counts=s.counts,next_sequence=seq+1,last_digest=envelope->>'digest',manifest_digest=s.manifest_digest,expires_at=clock_timestamp()+interval '24 hours'
 where x.session_id=s.session_id returning * into s;
 return zscore_private.segmented_restore_status(s);
end$$;

-- The application confirms only after exact EOF. Even after confirmation the
-- stage remains isolated: dependency and conflict planning precedes publishing.
create function zscore_private.confirm_segmented_service_restore(target_org uuid,target_service uuid,target_session uuid,manifest_digest text)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare actor uuid;s zscore_private.segmented_restore_sessions%rowtype;
begin
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 select * into s from zscore_private.segmented_restore_sessions x where x.session_id=target_session and x.organization_id=target_org and x.service_id=target_service and x.actor_id=actor for update;
 if not found or s.state not in ('sealed','staged') or s.expires_at<=clock_timestamp() or s.manifest_digest is distinct from confirm_segmented_service_restore.manifest_digest or manifest_digest is null
 then raise exception 'forbidden' using errcode='42501';end if;
 if s.state='sealed' then update zscore_private.segmented_restore_sessions x set state='staged',expires_at=clock_timestamp()+interval '24 hours' where x.session_id=s.session_id returning * into s;end if;
 return zscore_private.segmented_restore_status(s);
end$$;

-- Bounded erasure only of unpublished temporary rows/receipts. Keep session
-- identity and audit metadata. No DELETE on any live clinical table.
create function zscore_private.purge_segmented_restore_stage(target_session uuid) returns jsonb
language plpgsql set search_path='' as $$
declare n integer;m integer;
begin
 delete from zscore_private.segmented_restore_rows x using (
  select dataset,row_key,row_subkey from zscore_private.segmented_restore_rows where session_id=target_session order by dataset,row_key,row_subkey limit 256
 ) q where x.session_id=target_session and (x.dataset,x.row_key,x.row_subkey)=(q.dataset,q.row_key,q.row_subkey);
 get diagnostics n=row_count;
 delete from zscore_private.segmented_restore_frames x using (
  select sequence from zscore_private.segmented_restore_frames where session_id=target_session order by sequence limit 256
 ) q where x.session_id=target_session and x.sequence=q.sequence;
 get diagnostics m=row_count;
 return jsonb_build_object('session_id',target_session,'removed_rows',n,'removed_frames',m,'remaining',
 exists(select 1 from zscore_private.segmented_restore_rows where session_id=target_session) or exists(select 1 from zscore_private.segmented_restore_frames where session_id=target_session));
end$$;
create function zscore_private.cancel_segmented_service_restore(target_org uuid,target_service uuid,target_session uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid;s zscore_private.segmented_restore_sessions%rowtype;
begin
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 select * into s from zscore_private.segmented_restore_sessions x where x.session_id=target_session and x.organization_id=target_org and x.service_id=target_service and x.actor_id=actor for update;
 if not found then raise exception 'forbidden' using errcode='42501';end if;
 update zscore_private.segmented_restore_sessions set state='cancelled' where session_id=s.session_id;
 return zscore_private.purge_segmented_restore_stage(s.session_id);
end$$;
-- Operator-only bounded expiry cleanup; no automatic scheduler yet.
create function zscore_private.purge_expired_segmented_service_restore() returns jsonb
language plpgsql set search_path='' as $$
declare s zscore_private.segmented_restore_sessions%rowtype;
begin
 select * into s from zscore_private.segmented_restore_sessions x where x.expires_at<=clock_timestamp()
 and (exists(select 1 from zscore_private.segmented_restore_rows r where r.session_id=x.session_id)
 or exists(select 1 from zscore_private.segmented_restore_frames f where f.session_id=x.session_id))
 order by x.expires_at,x.session_id limit 1 for update skip locked;
 if not found then return jsonb_build_object('remaining',false);end if;
 update zscore_private.segmented_restore_sessions set state='expired' where session_id=s.session_id;
 return zscore_private.purge_segmented_restore_stage(s.session_id);
end$$;
create function public.collab_begin_segmented_service_restore(target_org uuid,target_service uuid,request_key uuid,envelope jsonb) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.begin_segmented_service_restore(target_org,target_service,request_key,envelope)$$;
create function public.collab_append_segmented_service_restore(target_org uuid,target_service uuid,target_session uuid,envelope jsonb) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.append_segmented_service_restore(target_org,target_service,target_session,envelope)$$;
create function public.collab_confirm_segmented_service_restore(target_org uuid,target_service uuid,target_session uuid,manifest_digest text) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.confirm_segmented_service_restore(target_org,target_service,target_session,manifest_digest)$$;
create function public.collab_cancel_segmented_service_restore(target_org uuid,target_service uuid,target_session uuid) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.cancel_segmented_service_restore(target_org,target_service,target_session)$$;
revoke execute on function zscore_private.segmented_restore_status(zscore_private.segmented_restore_sessions),zscore_private.check_segmented_restore_body(jsonb),zscore_private.check_segmented_restore_row(uuid,uuid,integer,jsonb),zscore_private.purge_segmented_restore_stage(uuid),zscore_private.purge_expired_segmented_service_restore() from public,anon,authenticated,service_role;
revoke execute on function zscore_private.begin_segmented_service_restore(uuid,uuid,uuid,jsonb),zscore_private.append_segmented_service_restore(uuid,uuid,uuid,jsonb),zscore_private.confirm_segmented_service_restore(uuid,uuid,uuid,text),zscore_private.cancel_segmented_service_restore(uuid,uuid,uuid),
 public.collab_begin_segmented_service_restore(uuid,uuid,uuid,jsonb),public.collab_append_segmented_service_restore(uuid,uuid,uuid,jsonb),public.collab_confirm_segmented_service_restore(uuid,uuid,uuid,text),public.collab_cancel_segmented_service_restore(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.begin_segmented_service_restore(uuid,uuid,uuid,jsonb),zscore_private.append_segmented_service_restore(uuid,uuid,uuid,jsonb),zscore_private.confirm_segmented_service_restore(uuid,uuid,uuid,text),zscore_private.cancel_segmented_service_restore(uuid,uuid,uuid),
 public.collab_begin_segmented_service_restore(uuid,uuid,uuid,jsonb),public.collab_append_segmented_service_restore(uuid,uuid,uuid,jsonb),public.collab_confirm_segmented_service_restore(uuid,uuid,uuid,text),public.collab_cancel_segmented_service_restore(uuid,uuid,uuid) to authenticated;
