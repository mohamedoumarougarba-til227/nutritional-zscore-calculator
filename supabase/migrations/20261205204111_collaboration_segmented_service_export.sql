-- H23/H27: bounded, revision-fenced opaque service export v2.
-- Not a restore implementation. Existing v1 archive and receipts are unchanged.
-- A completed manifest describes one immutable revision, not a moving scan.
create table zscore_private.service_snapshot_revisions(
 organization_id uuid not null,service_id uuid not null,revision_id uuid not null default gen_random_uuid(),
 primary key(organization_id,service_id),
 foreign key(organization_id,service_id) references public.collab_services(organization_id,id) on delete cascade
);
alter table zscore_private.service_snapshot_revisions enable row level security;
create policy service_snapshot_revisions_no_client on zscore_private.service_snapshot_revisions for all to authenticated using(false) with check(false);
revoke all on table zscore_private.service_snapshot_revisions from public,anon,authenticated,service_role;

-- Changes and generation changes commit or roll back together. Statement-level
-- transition relations avoid one revision update per measurement.
create function zscore_private.bump_service_snapshot_revision() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='TRUNCATE' then
  update zscore_private.service_snapshot_revisions set revision_id=gen_random_uuid();
 elsif tg_op='INSERT' then
  insert into zscore_private.service_snapshot_revisions(organization_id,service_id)
   select distinct organization_id,service_id from backup_new order by organization_id,service_id
   on conflict(organization_id,service_id) do update set revision_id=gen_random_uuid();
 elsif tg_op='DELETE' then
  insert into zscore_private.service_snapshot_revisions(organization_id,service_id)
   select distinct organization_id,service_id from backup_old order by organization_id,service_id
   on conflict(organization_id,service_id) do update set revision_id=gen_random_uuid();
 else
  insert into zscore_private.service_snapshot_revisions(organization_id,service_id)
   select organization_id,service_id from (
    select organization_id,service_id from backup_old union select organization_id,service_id from backup_new
   ) q order by organization_id,service_id
   on conflict(organization_id,service_id) do update set revision_id=gen_random_uuid();
 end if;
 return null;
end$$;
revoke execute on function zscore_private.bump_service_snapshot_revision() from public,anon,authenticated,service_role;
create trigger backup_revision_insert after insert on zscore_private.shared_lots referencing new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_update after update on zscore_private.shared_lots referencing old table as backup_old new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_delete after delete on zscore_private.shared_lots referencing old table as backup_old for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_truncate after truncate on zscore_private.shared_lots for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_insert after insert on zscore_private.shared_contributions referencing new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_update after update on zscore_private.shared_contributions referencing old table as backup_old new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_delete after delete on zscore_private.shared_contributions referencing old table as backup_old for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_truncate after truncate on zscore_private.shared_contributions for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_insert after insert on zscore_private.shared_contribution_events referencing new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_update after update on zscore_private.shared_contribution_events referencing old table as backup_old new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_delete after delete on zscore_private.shared_contribution_events referencing old table as backup_old for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_truncate after truncate on zscore_private.shared_contribution_events for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_insert after insert on zscore_private.shared_scientific_evidence referencing new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_update after update on zscore_private.shared_scientific_evidence referencing old table as backup_old new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_delete after delete on zscore_private.shared_scientific_evidence referencing old table as backup_old for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_truncate after truncate on zscore_private.shared_scientific_evidence for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_insert after insert on zscore_private.personal_transfer_requests referencing new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_update after update on zscore_private.personal_transfer_requests referencing old table as backup_old new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_delete after delete on zscore_private.personal_transfer_requests referencing old table as backup_old for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_truncate after truncate on zscore_private.personal_transfer_requests for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_insert after insert on zscore_private.personal_transfer_items referencing new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_update after update on zscore_private.personal_transfer_items referencing old table as backup_old new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_delete after delete on zscore_private.personal_transfer_items referencing old table as backup_old for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_truncate after truncate on zscore_private.personal_transfer_items for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_insert after insert on zscore_private.personal_transfer_decisions referencing new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_update after update on zscore_private.personal_transfer_decisions referencing old table as backup_old new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_delete after delete on zscore_private.personal_transfer_decisions referencing old table as backup_old for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_truncate after truncate on zscore_private.personal_transfer_decisions for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_insert after insert on zscore_private.personal_transfer_materializations referencing new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_update after update on zscore_private.personal_transfer_materializations referencing old table as backup_old new table as backup_new for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_delete after delete on zscore_private.personal_transfer_materializations referencing old table as backup_old for each statement execute function zscore_private.bump_service_snapshot_revision();
create trigger backup_revision_truncate after truncate on zscore_private.personal_transfer_materializations for each statement execute function zscore_private.bump_service_snapshot_revision();

-- Keyset pagination on the existing composite unique indexes, with a byte
-- and record bound per segment, never a total service measurement cap.
create function zscore_private.segmented_service_page(target_org uuid,target_service uuid,dataset integer,after_key uuid,after_subkey bigint)
returns jsonb language plpgsql stable set search_path='' set timezone='UTC' as $$
declare
 tables constant text[]:=array['shared_lots','shared_contributions','shared_contribution_events','shared_scientific_evidence','personal_transfer_requests','personal_transfer_items','personal_transfer_decisions','personal_transfer_materializations']::text[];
 keys constant text[]:=array['id','id','contribution_id','contribution_id','id','transfer_id','transfer_id','transfer_id']::text[];
 subkeys constant text[]:=array[null,null,'revision','revision',null,'ordinal',null,'ordinal']::text[];
 subtypes constant text[]:=array[null,null,'bigint','bigint',null,'smallint',null,'smallint']::text[];
 q text;rec record;data_rows jsonb:='[]'::jsonb;size_bytes bigint:=2;row_bytes bigint;row_count integer:=0;more boolean:=false;last_key uuid:=after_key;last_subkey bigint:=after_subkey;
begin
 if target_org is null or target_service is null or dataset is null or dataset not between 1 and 8
  or ((after_key is null)<>(after_subkey is null)) or (after_subkey is not null and after_subkey<0)
  then raise exception 'invalid_input' using errcode='22023';end if;
 if after_subkey is not null and ((subkeys[dataset] is null and after_subkey<>0) or (subtypes[dataset]='smallint' and after_subkey>32767))
  then raise exception 'invalid_input' using errcode='22023';end if;
 q:=format('select t.%I as k,%s as n,to_jsonb(t) as row_body from zscore_private.%I t where t.organization_id=$1 and t.service_id=$2',
 keys[dataset],case when subkeys[dataset] is null then '0::bigint' else format('t.%I::bigint',subkeys[dataset]) end,tables[dataset]);
 if after_key is not null then
  if subkeys[dataset] is null then q:=q||format(' and t.%I>$3',keys[dataset]);
  else q:=q||format(' and (t.%I,t.%I)>($3,$4::%s)',keys[dataset],subkeys[dataset],subtypes[dataset]);end if;
 end if;
 q:=q||format(' order by t.%I',keys[dataset]);
 if subkeys[dataset] is not null then q:=q||format(',t.%I',subkeys[dataset]);end if;
 q:=q||' limit 65';
 for rec in execute q using target_org,target_service,after_key,after_subkey loop
  row_bytes:=octet_length(convert_to(rec.row_body::text,'UTF8'))+2;
  if row_count>=64 or size_bytes+row_bytes>524288 then
   if row_count=0 then raise exception 'segment_record_too_large' using errcode='54000';end if;
   more:=true;exit;
  end if;
  data_rows:=data_rows||jsonb_build_array(rec.row_body);size_bytes:=size_bytes+row_bytes;row_count:=row_count+1;
  last_key:=rec.k;last_subkey:=rec.n;
 end loop;
 return jsonb_build_object('rows',data_rows,'complete',not more,'last_key',last_key,'last_subkey',last_subkey);
end$$;

create table zscore_private.segmented_service_exports(
 backup_id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,service_id uuid not null,actor_id uuid not null references auth.users(id) on delete restrict,
 request_key uuid not null,revision_id uuid not null,created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null,
 state text not null default 'open' check(state in ('open','finished','cancelled','expired')),
 dataset integer not null default 1 check(dataset between 1 and 9),
 after_key uuid,after_subkey bigint,
 next_sequence bigint not null default 1 check(next_sequence between 1 and 9007199254740991),
 counts jsonb not null default '{"lots":0,"contributions":0,"events":0,"evidence":0,"requests":0,"items":0,"decisions":0,"materializations":0}'::jsonb check(jsonb_typeof(counts)='object' and pg_column_size(counts)<=4096),
 last_digest text not null check(last_digest~'^[0-9a-f]{64}$'),
 header jsonb check(header is null or octet_length(header::text)<=1000000),
 last_response jsonb check(last_response is null or octet_length(last_response::text)<=1000000),
 check((after_key is null)=(after_subkey is null)),
 foreign key(organization_id,service_id) references public.collab_services(organization_id,id) on delete restrict,
 unique(organization_id,actor_id,request_key)
);
create index segmented_exports_actor_idx on zscore_private.segmented_service_exports(actor_id,organization_id,created_at);
create index segmented_exports_scope_idx on zscore_private.segmented_service_exports(organization_id,service_id,actor_id,created_at);
alter table zscore_private.segmented_service_exports enable row level security;
create policy segmented_service_exports_no_client on zscore_private.segmented_service_exports for all to authenticated using(false) with check(false);
revoke all on table zscore_private.segmented_service_exports from public,anon,authenticated,service_role;

-- The legacy project keys remain independently recoverable. Domain-separated
-- HMAC prevents interpreting a v2 segment as a v1 service archive.
create function zscore_private.seal_service_segment(body jsonb) returns jsonb
language plpgsql volatile set search_path='' set timezone='UTC' as $$
declare k zscore_private.service_backup_keys%rowtype;plain text;cipher bytea;
begin
 plain:=body::text;
 if octet_length(plain)>550000 then raise exception 'segment_too_large' using errcode='54000';end if;
 select * into strict k from zscore_private.service_backup_keys where singleton;
 cipher:=extensions.pgp_sym_encrypt(plain,encode(k.encryption_key,'hex'),'cipher-algo=aes256,compress-algo=0');
 return (body-array['rows','revision_id'])||jsonb_build_object(
 'ciphertext',replace(encode(cipher,'base64'),chr(10),''),
 'mac',encode(extensions.hmac(convert_to('zscore-service-segment-v2:','UTF8')||cipher,k.mac_key,'sha256'),'hex'),
 'cipher_digest',encode(sha256(cipher),'hex'),'digest',encode(sha256(convert_to(plain,'UTF8')),'hex'));
end$$;
create function zscore_private.decode_service_segment(target_org uuid,target_service uuid,envelope jsonb) returns jsonb
language plpgsql stable set search_path='' set timezone='UTC' as $$
declare k zscore_private.service_backup_keys%rowtype;cipher bytea;plain text;body jsonb;ciphertext text:=envelope->>'ciphertext';
begin
 if jsonb_typeof(envelope) is distinct from 'object' or octet_length(envelope::text)>1000000 or ciphertext is null
 or char_length(ciphertext) not between 4 and 750000 or char_length(ciphertext)%4<>0 or ciphertext!~'^[A-Za-z0-9+/]+={0,2}$'
 or coalesce(envelope->>'mac','')!~'^[0-9a-f]{64}$' or coalesce(envelope->>'digest','')!~'^[0-9a-f]{64}$'
 or coalesce(envelope->>'cipher_digest','')!~'^[0-9a-f]{64}$'
 then raise exception 'invalid_segment' using errcode='22023';end if;
 select * into strict k from zscore_private.service_backup_keys where singleton;
 begin
  cipher:=decode(ciphertext,'base64');
  if encode(sha256(cipher),'hex')<>envelope->>'cipher_digest' or encode(extensions.hmac(convert_to('zscore-service-segment-v2:','UTF8')||cipher,k.mac_key,'sha256'),'hex')<>envelope->>'mac'
   then raise exception 'invalid_segment' using errcode='22023';end if;
  plain:=extensions.pgp_sym_decrypt(cipher,encode(k.encryption_key,'hex'));
  if octet_length(plain)>550000 or encode(sha256(convert_to(plain,'UTF8')),'hex')<>envelope->>'digest' then raise exception 'invalid_segment' using errcode='22023';end if;
  body:=plain::jsonb;
 exception when others then raise exception 'invalid_segment' using errcode='22023';end;
 if body->>'format' is distinct from 'zscore-service-segmented-backup' or body->'version' is distinct from '2'::jsonb
 or body->'key_version' is distinct from '1'::jsonb
 or (body-array['rows','revision_id']) is distinct from (envelope-array['ciphertext','mac','digest','cipher_digest'])
 then raise exception 'invalid_segment' using errcode='22023';end if;
 if body->>'organization_id' is distinct from target_org::text or body->>'service_id' is distinct from target_service::text
 then raise exception 'forbidden' using errcode='42501';end if;
 return body;
end$$;

create function zscore_private.service_segment_body(s zscore_private.segmented_service_exports,kind text,sequence_no bigint,previous_digest text,dataset_name text,row_count integer,complete boolean,counts jsonb,segment_count bigint,data_rows jsonb)
returns jsonb language sql stable set search_path='' set timezone='UTC' as $$
 select jsonb_build_object('format','zscore-service-segmented-backup','version',2,'key_version',1,'backup_id',s.backup_id,
 'organization_id',s.organization_id,'service_id',s.service_id,'revision_id',s.revision_id,'created_at',s.created_at,
 'kind',kind,'sequence',sequence_no,'previous_digest',previous_digest,'dataset',dataset_name,
 'row_count',row_count,'complete',complete,'counts',counts,'segment_count',segment_count,'rows',data_rows)
$$;

-- Start is idempotent before the first page. One active capture can be resumed
-- with its original backup ID and last durable frame, without repeating writes.
create function zscore_private.begin_segmented_service_export(target_org uuid,target_service uuid,request_key uuid)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare actor uuid;s zscore_private.segmented_service_exports%rowtype;rev uuid;response jsonb;start_time timestamptz:=clock_timestamp();
begin
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'export');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'export');
 if request_key is null then raise exception 'invalid_input' using errcode='22023';end if;
 -- Only encrypted transport caches expire. Audit metadata stays.
 update zscore_private.segmented_service_exports x set header=null,last_response=null,state=case when x.state='open' then 'expired' else x.state end
 where x.organization_id=target_org and x.actor_id=actor and x.expires_at<=clock_timestamp() and (x.header is not null or x.last_response is not null);
 select * into s from zscore_private.segmented_service_exports x where x.organization_id=target_org and x.actor_id=actor and x.request_key=begin_segmented_service_export.request_key for update;
 if found then
  if s.service_id<>target_service or s.state<>'open' or s.next_sequence<>1 or s.header is null then raise exception 'request_conflict' using errcode='23505';end if;
  select revision_id into rev from zscore_private.service_snapshot_revisions where organization_id=target_org and service_id=target_service for share;
  if rev is distinct from s.revision_id then raise exception 'snapshot_changed' using errcode='40001';end if;
  return s.header;
 end if;
 if (select count(*) from zscore_private.segmented_service_exports x where x.organization_id=target_org and x.actor_id=actor and x.created_at>clock_timestamp()-interval '1 hour')>=6
  or (select count(*) from zscore_private.segmented_service_exports x where x.organization_id=target_org and x.actor_id=actor and x.state='open' and x.expires_at>clock_timestamp())>=2
 then raise exception 'quota_or_rate_limit' using errcode='54000';end if;
 insert into zscore_private.service_snapshot_revisions(organization_id,service_id) values(target_org,target_service) on conflict do nothing;
 select revision_id into strict rev from zscore_private.service_snapshot_revisions where organization_id=target_org and service_id=target_service for share;
 s.backup_id:=gen_random_uuid();s.organization_id:=target_org;s.service_id:=target_service;s.actor_id:=actor;s.request_key:=request_key;
 s.revision_id:=rev;s.created_at:=start_time;
 response:=zscore_private.seal_service_segment(zscore_private.service_segment_body(s,'header',0,null,null,0,false,null,null,null));
 insert into zscore_private.segmented_service_exports(backup_id,organization_id,service_id,actor_id,request_key,revision_id,created_at,expires_at,last_digest,header)
 values(s.backup_id,target_org,target_service,actor,request_key,rev,start_time,clock_timestamp()+interval '24 hours',response->>'digest',response);
 return response;
end$$;

create function zscore_private.next_segmented_service_export(target_org uuid,target_service uuid,target_backup uuid,expected_sequence bigint,previous_digest text)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare actor uuid;s zscore_private.segmented_service_exports%rowtype;rev uuid;page jsonb;response jsonb;n integer;finished_table boolean;
 datasets constant text[]:=array['lots','contributions','events','evidence','requests','items','decisions','materializations']::text[]; dataset_name text;next_counts jsonb;
begin
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'export');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'export');
 if target_backup is null or expected_sequence is null or expected_sequence not between 1 and 9007199254740990
 or previous_digest is null or previous_digest!~'^[0-9a-f]{64}$' then raise exception 'invalid_input' using errcode='22023';end if;
 select * into s from zscore_private.segmented_service_exports x where x.backup_id=target_backup and x.organization_id=target_org and x.service_id=target_service and x.actor_id=actor for update;
 if not found or s.state not in ('open','finished') or s.expires_at<=clock_timestamp() then raise exception 'forbidden' using errcode='42501';end if;
 if s.state='open' then
  select revision_id into rev from zscore_private.service_snapshot_revisions where organization_id=target_org and service_id=target_service for share;
  if rev is distinct from s.revision_id then raise exception 'snapshot_changed' using errcode='40001';end if;
 end if;
 -- A lost response can be recovered byte for byte. A completed manifest remains
 -- replayable after later service edits; an incomplete snapshot does not.
 if expected_sequence=s.next_sequence-1 and s.last_response is not null and s.last_response->>'previous_digest'=previous_digest then return s.last_response;end if;
 if s.state<>'open' or expected_sequence<>s.next_sequence or previous_digest<>s.last_digest then raise exception 'request_conflict' using errcode='23505';end if;
 if s.dataset=9 then
  response:=zscore_private.seal_service_segment(zscore_private.service_segment_body(s,'manifest',expected_sequence,previous_digest,null,0,true,s.counts,expected_sequence-1,null));
  update zscore_private.segmented_service_exports set state='finished',next_sequence=expected_sequence+1,last_digest=response->>'digest',last_response=response,expires_at=clock_timestamp()+interval '24 hours' where backup_id=s.backup_id;
  return response;
 end if;
 dataset_name:=datasets[s.dataset];
 page:=zscore_private.segmented_service_page(target_org,target_service,s.dataset,s.after_key,s.after_subkey);
 n:=jsonb_array_length(page->'rows');finished_table:=(page->>'complete')::boolean;
 next_counts:=jsonb_set(s.counts,array[dataset_name],to_jsonb((s.counts->>dataset_name)::bigint+n));
 if (next_counts->>dataset_name)::bigint>9007199254740991 then raise exception 'counter_overflow' using errcode='54000';end if;
 response:=zscore_private.seal_service_segment(zscore_private.service_segment_body(s,'segment',expected_sequence,previous_digest,dataset_name,n,finished_table,null,null,page->'rows'));
 update zscore_private.segmented_service_exports
 set dataset=case when finished_table then s.dataset+1 else s.dataset end,
 after_key=case when finished_table then null else (page->>'last_key')::uuid end,
 after_subkey=case when finished_table then null else (page->>'last_subkey')::bigint end,
 counts=next_counts,next_sequence=expected_sequence+1,last_digest=response->>'digest',last_response=response,expires_at=clock_timestamp()+interval '24 hours'
 where backup_id=s.backup_id;
 return response;
end$$;

create function zscore_private.cancel_segmented_service_export(target_org uuid,target_service uuid,target_backup uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare actor uuid;changed integer;
begin
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'export');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'export');
 update zscore_private.segmented_service_exports x set state='cancelled',header=null,last_response=null where x.backup_id=target_backup and x.organization_id=target_org and x.service_id=target_service and x.actor_id=actor and x.state in ('open','cancelled','expired');
 get diagnostics changed=row_count;
 if changed<>1 then raise exception 'forbidden' using errcode='42501';end if;return true;
end$$;

-- Verifies a single frame server-side; no clinical rows or keys are returned.
-- Full restore must independently validate the entire ordered chain and terminal.
create function zscore_private.inspect_segmented_service_frame(target_org uuid,target_service uuid,envelope jsonb) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare body jsonb;
begin
 perform zscore_private.authorize_service_backup(target_org,target_service,'restore');
 body:=zscore_private.decode_service_segment(target_org,target_service,envelope);
 return (body-array['rows','revision_id'])||jsonb_build_object('digest',envelope->>'digest','cipher_digest',envelope->>'cipher_digest');
end$$;

create function public.collab_begin_segmented_service_export(target_org uuid,target_service uuid,request_key uuid) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.begin_segmented_service_export(target_org,target_service,request_key)$$;
create function public.collab_next_segmented_service_export(target_org uuid,target_service uuid,target_backup uuid,expected_sequence bigint,previous_digest text) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.next_segmented_service_export(target_org,target_service,target_backup,expected_sequence,previous_digest)$$;
create function public.collab_cancel_segmented_service_export(target_org uuid,target_service uuid,target_backup uuid) returns boolean language sql security invoker set search_path='' as $$select zscore_private.cancel_segmented_service_export(target_org,target_service,target_backup)$$;
create function public.collab_inspect_segmented_service_frame(target_org uuid,target_service uuid,envelope jsonb) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.inspect_segmented_service_frame(target_org,target_service,envelope)$$;
revoke execute on function zscore_private.segmented_service_page(uuid,uuid,integer,uuid,bigint),zscore_private.seal_service_segment(jsonb),zscore_private.decode_service_segment(uuid,uuid,jsonb),zscore_private.service_segment_body(zscore_private.segmented_service_exports,text,bigint,text,text,integer,boolean,jsonb,bigint,jsonb)
 from public,anon,authenticated,service_role;
revoke execute on function zscore_private.begin_segmented_service_export(uuid,uuid,uuid),zscore_private.next_segmented_service_export(uuid,uuid,uuid,bigint,text),zscore_private.cancel_segmented_service_export(uuid,uuid,uuid),zscore_private.inspect_segmented_service_frame(uuid,uuid,jsonb),
 public.collab_begin_segmented_service_export(uuid,uuid,uuid),public.collab_next_segmented_service_export(uuid,uuid,uuid,bigint,text),public.collab_cancel_segmented_service_export(uuid,uuid,uuid),public.collab_inspect_segmented_service_frame(uuid,uuid,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function zscore_private.begin_segmented_service_export(uuid,uuid,uuid),zscore_private.next_segmented_service_export(uuid,uuid,uuid,bigint,text),zscore_private.cancel_segmented_service_export(uuid,uuid,uuid),zscore_private.inspect_segmented_service_frame(uuid,uuid,jsonb),
 public.collab_begin_segmented_service_export(uuid,uuid,uuid),public.collab_next_segmented_service_export(uuid,uuid,uuid,bigint,text),public.collab_cancel_segmented_service_export(uuid,uuid,uuid),public.collab_inspect_segmented_service_frame(uuid,uuid,jsonb)
 to authenticated;
