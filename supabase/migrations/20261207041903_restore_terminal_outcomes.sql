-- H23 terminal outcome fence. Candidate for isolated local qualification only.
-- Install AFTER the six retained R0.58 candidates. No hosted migration.
-- No clinical writes on abandonment, no stage purge, no receipt deletion.
-- One immutable outcome per organization/actor/request, across both versions.
begin;
create table zscore_private.restore_terminal_outcomes(
 organization_id uuid not null,service_id uuid not null,actor_id uuid not null references auth.users(id) on delete restrict,
 request_id uuid not null,protocol integer not null check(protocol in (1,2)),
 outcome text not null check(outcome in ('published','abandoned')),
 binding jsonb,created_at timestamptz not null default clock_timestamp(),
 primary key(organization_id,actor_id,request_id),
 foreign key(organization_id,service_id) references public.collab_services(organization_id,id) on delete restrict,
 check((protocol=1 and outcome='published' and binding is null) or
 (protocol=2 and binding is not null and jsonb_typeof(binding)='object' and pg_column_size(binding)<=4096))
);
create index restore_terminal_actor_time_idx on zscore_private.restore_terminal_outcomes(organization_id,actor_id,created_at) where outcome='abandoned';
alter table zscore_private.restore_terminal_outcomes enable row level security;
create policy restore_terminal_no_client on zscore_private.restore_terminal_outcomes for all to authenticated using(false) with check(false);
revoke all on table zscore_private.restore_terminal_outcomes from public,anon,authenticated,service_role;
-- Backfill actual historic receipts. A historical cross-protocol UUID collision
-- deliberately aborts installation rather than guessing which receipt wins.
insert into zscore_private.restore_terminal_outcomes(organization_id,service_id,actor_id,request_id,protocol,outcome,binding,created_at)
 select organization_id,service_id,actor_id,request_id,1,'published',null,created_at
 from zscore_private.service_backup_actions where action='restore';
insert into zscore_private.restore_terminal_outcomes(organization_id,service_id,actor_id,request_id,protocol,outcome,binding,created_at)
 select organization_id,service_id,actor_id,request_id,2,'published',
 jsonb_build_object('target_session',source_session,'target_plan',plan_id,'expected_digest',plan_digest,'target_safety_session',safety_session,'target_safety_plan',safety_plan_id,'expected_safety_digest',safety_plan_digest,'request_key',request_id),created_at
 from zscore_private.segmented_restore_publications;
-- Called only by authenticated wrappers UNDER the existing organization lock.
-- Insertion is in the same transaction as publication. An error rolls back
-- the claim. The unique constraint also fences stale transaction snapshots.
create function zscore_private.claim_restore_publication(o uuid,s uuid,a uuid,k uuid,v integer,b jsonb)
returns void language plpgsql security invoker set search_path='' as $claim$
declare r zscore_private.restore_terminal_outcomes%rowtype;
begin
 if k is null then raise exception 'invalid_input' using errcode='22023';end if;
 insert into zscore_private.restore_terminal_outcomes(organization_id,service_id,actor_id,request_id,protocol,outcome,binding)
 values(o,s,a,k,v,'published',b) on conflict do nothing;
 select * into r from zscore_private.restore_terminal_outcomes x where x.organization_id=o and x.actor_id=a and x.request_id=k;
 if not found or r.service_id<>s or r.protocol<>v or r.outcome<>'published' or r.binding is distinct from b then raise exception 'request_conflict' using errcode='23505';end if;
end$claim$;
revoke execute on function zscore_private.claim_restore_publication(uuid,uuid,uuid,uuid,integer,jsonb) from public,anon,authenticated,service_role;
-- Retain the previously qualified publication bodies verbatim, behind the new
-- fence. Explicitly remove all direct client grants and recreate both facades.
alter function zscore_private.restore_service_backup(uuid,uuid,text,text,text,uuid,uuid) rename to restore_service_backup_unfenced;
alter function zscore_private.publish_segmented_restore(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid) rename to publish_segmented_restore_unfenced;
revoke execute on function zscore_private.restore_service_backup_unfenced(uuid,uuid,text,text,text,uuid,uuid),zscore_private.publish_segmented_restore_unfenced(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid) from public,anon,authenticated,service_role;
create function zscore_private.restore_service_backup(target_org uuid,target_service uuid,ciphertext text,mac text,expected_plan_digest text,safety_backup_id uuid,request_key uuid) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $v1$
declare a uuid;
begin
 a:=zscore_private.authorize_service_backup(target_org,target_service,'restore');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 a:=zscore_private.authorize_service_backup(target_org,target_service,'restore');
 perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 perform zscore_private.claim_restore_publication(target_org,target_service,a,request_key,1,null);
 return zscore_private.restore_service_backup_unfenced(target_org,target_service,ciphertext,mac,expected_plan_digest,safety_backup_id,request_key);
end$v1$;
create function zscore_private.publish_segmented_restore(target_org uuid,target_service uuid,target_session uuid,target_plan uuid,expected_digest text,target_safety_session uuid,target_safety_plan uuid,expected_safety_digest text,request_key uuid) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $v2$
declare a uuid;
begin
 a:=zscore_private.authorize_service_backup(target_org,target_service,'restore');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 a:=zscore_private.authorize_service_backup(target_org,target_service,'restore');
 perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 perform zscore_private.claim_restore_publication(target_org,target_service,a,request_key,2,jsonb_build_object('target_session',target_session,'target_plan',target_plan,'expected_digest',expected_digest,'target_safety_session',target_safety_session,'target_safety_plan',target_safety_plan,'expected_safety_digest',expected_safety_digest,'request_key',request_key));
 return zscore_private.publish_segmented_restore_unfenced(target_org,target_service,target_session,target_plan,expected_digest,target_safety_session,target_safety_plan,expected_safety_digest,request_key);
end$v2$;
create or replace function public.collab_restore_service_backup(target_org uuid,target_service uuid,ciphertext text,mac text,expected_plan_digest text,safety_backup_id uuid,request_key uuid) returns jsonb language sql security invoker set search_path='' as $wrap1$select zscore_private.restore_service_backup(target_org,target_service,ciphertext,mac,expected_plan_digest,safety_backup_id,request_key)$wrap1$;
create or replace function public.collab_publish_segmented_restore(target_org uuid,target_service uuid,target_session uuid,target_plan uuid,expected_digest text,target_safety_session uuid,target_safety_plan uuid,expected_safety_digest text,request_key uuid) returns jsonb language sql security invoker set search_path='' as $wrap2$select zscore_private.publish_segmented_restore(target_org,target_service,target_session,target_plan,expected_digest,target_safety_session,target_safety_plan,expected_safety_digest,request_key)$wrap2$;
-- Exact v2 journal lookup and explicitly confirmed terminal abandonment.
-- Unknown is null, never an implicit failure. Stage/plan metadata is retained
-- even after payload cleanup, so cancelled/expired stages remain identifiable.
create function zscore_private.segmented_restore_terminal(target_org uuid,target_service uuid,target_session uuid,target_plan uuid,expected_digest text,target_safety_session uuid,target_safety_plan uuid,expected_safety_digest text,request_key uuid,abandon boolean) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $terminal$
declare a uuid;b jsonb;r zscore_private.restore_terminal_outcomes%rowtype;result jsonb;
begin
 a:=zscore_private.authorize_service_backup(target_org,target_service,'restore');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 a:=zscore_private.authorize_service_backup(target_org,target_service,'restore');
 perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 if target_session is null or target_plan is null or target_safety_session is null or target_safety_plan is null or request_key is null or target_session=target_safety_session or abandon is null
 or expected_digest is null or expected_digest!~'^[0-9a-f]{64}$' or expected_safety_digest is null or expected_safety_digest!~'^[0-9a-f]{64}$' then raise exception 'invalid_input' using errcode='22023';end if;
 b:=jsonb_build_object('target_session',target_session,'target_plan',target_plan,'expected_digest',expected_digest,'target_safety_session',target_safety_session,'target_safety_plan',target_safety_plan,'expected_safety_digest',expected_safety_digest,'request_key',request_key);
 select * into r from zscore_private.restore_terminal_outcomes x where x.organization_id=target_org and x.actor_id=a and x.request_id=request_key;
 if not found then
  if not abandon then return null;end if;
  -- Refuse fabricated or mismatched references. No need for unexpired payload,
  -- matching current revision, or a live safety file to abandon this request.
  if not exists(select 1 from zscore_private.segmented_restore_sessions s join zscore_private.segmented_restore_plans p on p.session_id=s.session_id
   where s.session_id=target_session and s.organization_id=target_org and s.service_id=target_service and s.actor_id=a and p.plan_id=target_plan and p.phase='done' and p.digest=expected_digest and p.manifest_digest=s.manifest_digest)
   or not exists(select 1 from zscore_private.segmented_restore_sessions s join zscore_private.segmented_restore_plans p on p.session_id=s.session_id
   where s.session_id=target_safety_session and s.organization_id=target_org and s.service_id=target_service and s.actor_id=a and p.plan_id=target_safety_plan and p.phase='done' and p.digest=expected_safety_digest and p.manifest_digest=s.manifest_digest)
   then raise exception 'forbidden' using errcode='42501';end if;
  if (select count(*) from zscore_private.restore_terminal_outcomes x where x.organization_id=target_org and x.actor_id=a and x.outcome='abandoned' and x.created_at>clock_timestamp()-interval '1 hour')>=12 then raise exception 'quota_or_rate_limit' using errcode='54000';end if;
  insert into zscore_private.restore_terminal_outcomes(organization_id,service_id,actor_id,request_id,protocol,outcome,binding)
  values(target_org,target_service,a,request_key,2,'abandoned',b) on conflict do nothing;
  select * into r from zscore_private.restore_terminal_outcomes x where x.organization_id=target_org and x.actor_id=a and x.request_id=request_key;
  if not found then raise exception 'request_conflict' using errcode='23505';end if;
 end if;
 if r.protocol<>2 or r.service_id<>target_service or r.binding is distinct from b then raise exception 'request_conflict' using errcode='23505';end if;
 if r.outcome='published' then
  select receipt into result from zscore_private.segmented_restore_publications x where x.organization_id=target_org and x.service_id=target_service and x.actor_id=a and x.request_id=request_key;
  if not found then raise exception 'request_conflict' using errcode='23505';end if;
  return result;
 end if;
 return jsonb_build_object('format','zscore-service-restore-abandoned','version',2,'organization_id',target_org,'service_id',target_service,'account_id',a,'refs',b,'created_at',r.created_at);
end$terminal$;
create function public.collab_segmented_restore_terminal(target_org uuid,target_service uuid,target_session uuid,target_plan uuid,expected_digest text,target_safety_session uuid,target_safety_plan uuid,expected_safety_digest text,request_key uuid,abandon boolean) returns jsonb language sql security invoker set search_path='' as $wrap3$select zscore_private.segmented_restore_terminal(target_org,target_service,target_session,target_plan,expected_digest,target_safety_session,target_safety_plan,expected_safety_digest,request_key,abandon)$wrap3$;
revoke execute on function zscore_private.restore_service_backup(uuid,uuid,text,text,text,uuid,uuid),zscore_private.publish_segmented_restore(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid),zscore_private.segmented_restore_terminal(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid,boolean),public.collab_restore_service_backup(uuid,uuid,text,text,text,uuid,uuid),public.collab_publish_segmented_restore(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid),public.collab_segmented_restore_terminal(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function zscore_private.restore_service_backup(uuid,uuid,text,text,text,uuid,uuid),zscore_private.publish_segmented_restore(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid),zscore_private.segmented_restore_terminal(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid,boolean),public.collab_restore_service_backup(uuid,uuid,text,text,text,uuid,uuid),public.collab_publish_segmented_restore(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid),public.collab_segmented_restore_terminal(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid,boolean) to authenticated;
commit;
