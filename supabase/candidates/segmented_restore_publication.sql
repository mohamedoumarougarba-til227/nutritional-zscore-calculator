-- CANDIDATE: LOCAL ISOLATED QUALIFICATION ONLY. Not a hosted migration.
-- Requires the three existing H23 v2 migrations. No gate changes.
-- Stage and comparison are incremental; final visibility is a single
-- additive transaction. Large final transactions remain to be measured.
begin;
create table zscore_private.segmented_restore_publications(
 organization_id uuid not null,service_id uuid not null,actor_id uuid not null references auth.users(id) on delete restrict,
 request_id uuid not null,source_session uuid not null unique references zscore_private.segmented_restore_sessions(session_id) on delete restrict,
 plan_id uuid not null references zscore_private.segmented_restore_plans(plan_id) on delete restrict,
 safety_session uuid not null references zscore_private.segmented_restore_sessions(session_id) on delete restrict,
 safety_plan_id uuid not null references zscore_private.segmented_restore_plans(plan_id) on delete restrict,
 plan_digest text not null,safety_plan_digest text not null,receipt jsonb not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(organization_id,actor_id,request_id),
 foreign key(organization_id,service_id) references public.collab_services(organization_id,id) on delete restrict,
 check(plan_digest~'^[0-9a-f]{64}$' and safety_plan_digest~'^[0-9a-f]{64}$'),
 check(jsonb_typeof(receipt)='object' and pg_column_size(receipt)<=16384)
);
create index segmented_restore_publications_scope_idx on zscore_private.segmented_restore_publications(organization_id,service_id,actor_id,created_at);
alter table zscore_private.segmented_restore_publications enable row level security;
create policy segmented_restore_publications_no_client on zscore_private.segmented_restore_publications for all to authenticated using(false) with check(false);
revoke all on table zscore_private.segmented_restore_publications from public,anon,authenticated,service_role;

create function zscore_private.publish_segmented_restore(target_org uuid,target_service uuid,target_session uuid,target_plan uuid,expected_digest text,target_safety_session uuid,target_safety_plan uuid,expected_safety_digest text,request_key uuid)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
 actor uuid;source zscore_private.segmented_restore_sessions%rowtype;safety zscore_private.segmented_restore_sessions%rowtype;
 p zscore_private.segmented_restore_plans%rowtype;sp zscore_private.segmented_restore_plans%rowtype;prior zscore_private.segmented_restore_publications%rowtype;
 rev uuid;new_rev uuid;ds integer;checked_n bigint;bad_n bigint;inserted_n bigint;total bigint:=0;receipt jsonb;summary jsonb;
 inserted jsonb:='{"lots":0,"contributions":0,"events":0,"evidence":0,"requests":0,"items":0,"decisions":0,"materializations":0}'::jsonb;
 names constant text[]:=array['lots','contributions','events','evidence','requests','items','decisions','materializations']::text[];
 tables constant text[]:=array['shared_lots','shared_contributions','shared_contribution_events','shared_scientific_evidence','personal_transfer_requests','personal_transfer_items','personal_transfer_decisions','personal_transfer_materializations']::text[];
 keys constant text[]:=array['id','id','contribution_id','contribution_id','id','transfer_id','transfer_id','transfer_id']::text[];
 subkeys constant text[]:=array[null,null,'revision','revision',null,'ordinal',null,'ordinal']::text[];
 q text;contribution zscore_private.shared_contributions%rowtype;initial_obs jsonb;final_obs jsonb;
begin
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 if target_session is null or target_plan is null or target_safety_session is null or target_safety_plan is null or request_key is null or target_session=target_safety_session
 or expected_digest is null or expected_digest!~'^[0-9a-f]{64}$' or expected_safety_digest is null or expected_safety_digest!~'^[0-9a-f]{64}$'
 then raise exception 'invalid_input' using errcode='22023';end if;
 -- A lost response never reapplies the stage. Receipts outlive stage expiry.
 select * into prior from zscore_private.segmented_restore_publications x where x.organization_id=target_org and x.actor_id=actor and x.request_id=request_key;
 if found then
  if prior.service_id<>target_service or prior.source_session<>target_session or prior.plan_id<>target_plan or prior.plan_digest<>expected_digest
  or prior.safety_session<>target_safety_session or prior.safety_plan_id<>target_safety_plan or prior.safety_plan_digest<>expected_safety_digest then raise exception 'request_conflict' using errcode='23505';end if;
  return prior.receipt;
 end if;
 if exists(select 1 from zscore_private.segmented_restore_publications x where x.source_session=target_session) then raise exception 'request_conflict' using errcode='23505';end if;
 -- Lock both private stages in a stable order, including against expiry cleanup.
 perform 1 from zscore_private.segmented_restore_sessions x where x.session_id in(target_session,target_safety_session)
  and x.organization_id=target_org and x.service_id=target_service and x.actor_id=actor order by x.session_id for update;
 select * into source from zscore_private.segmented_restore_sessions x where x.session_id=target_session and x.organization_id=target_org and x.service_id=target_service and x.actor_id=actor;
 if not found or source.state<>'staged' or source.expires_at<=clock_timestamp() then raise exception 'forbidden' using errcode='42501';end if;
 select * into safety from zscore_private.segmented_restore_sessions x where x.session_id=target_safety_session and x.organization_id=target_org and x.service_id=target_service and x.actor_id=actor;
 if not found or safety.state<>'staged' or safety.expires_at<=clock_timestamp() or safety.source_created_at<=clock_timestamp()-interval '30 minutes' then raise exception 'safety_backup_required' using errcode='40001';end if;
 select * into p from zscore_private.segmented_restore_plans x where x.plan_id=target_plan and x.session_id=source.session_id;
 if not found or p.phase<>'done' or p.digest<>expected_digest or p.manifest_digest is distinct from source.manifest_digest then raise exception 'backup_conflict' using errcode='40001';end if;
 select * into sp from zscore_private.segmented_restore_plans x where x.plan_id=target_safety_plan and x.session_id=safety.session_id;
 if not found or sp.phase<>'done' or sp.digest<>expected_safety_digest or sp.manifest_digest is distinct from safety.manifest_digest then raise exception 'safety_backup_required' using errcode='40001';end if;
 select revision_id into rev from zscore_private.service_snapshot_revisions where organization_id=target_org and service_id=target_service for update;
 if rev is null or p.target_revision<>rev then raise exception 'snapshot_changed' using errcode='40001';end if;
 if sp.target_revision<>rev or safety.source_revision<>rev then raise exception 'safety_backup_required' using errcode='40001';end if;
 -- The safety file must have been re-read as a complete second stage,
 -- compared against EXACT current live state, with no missing/additional rows.
 for ds in 1..8 loop
  if (p.summary->names[ds]->>'conflicts')::bigint<>0 or (p.summary->names[ds]->>'dependency_errors')::bigint<>0
    or (p.summary->names[ds]->>'matching')::bigint+(p.summary->names[ds]->>'missing')::bigint<>(source.counts->>names[ds])::bigint
  then raise exception 'backup_conflict' using errcode='40001';end if;
  summary:=sp.summary->names[ds];
  if (summary->>'missing')::bigint<>0 or (summary->>'conflicts')::bigint<>0 or (summary->>'additional')::bigint<>0 or (summary->>'dependency_errors')::bigint<>0
   or (summary->>'matching')::bigint<>(safety.counts->>names[ds])::bigint
  then raise exception 'safety_backup_required' using errcode='40001';end if;
 end loop;
 if (select count(*) from zscore_private.segmented_restore_publications x where x.organization_id=target_org and x.actor_id=actor and x.created_at>clock_timestamp()-interval '1 hour')>=6 then raise exception 'quota_or_rate_limit' using errcode='54000';end if;
 -- No conflict suppression, no DELETE, no UPDATE of preexisting live rows.
 -- Existing FK order, trigger and original evidence are preserved.
 insert into zscore_private.shared_lots
 select q.* from zscore_private.segmented_restore_rows r cross join lateral jsonb_populate_record(null::zscore_private.shared_lots,r.body) q
 where r.session_id=source.session_id and r.dataset=1 and not exists(select 1 from zscore_private.shared_lots t where t.organization_id=target_org and t.service_id=target_service and t.id=r.row_key);
 get diagnostics inserted_n=row_count;
 if inserted_n<>(p.summary->'lots'->>'missing')::bigint then raise exception 'backup_conflict' using errcode='40001';end if;
 inserted:=jsonb_set(inserted,array['lots'],to_jsonb(inserted_n));
 insert into zscore_private.personal_transfer_requests
 select q.* from zscore_private.segmented_restore_rows r cross join lateral jsonb_populate_record(null::zscore_private.personal_transfer_requests,r.body) q
 where r.session_id=source.session_id and r.dataset=5 and not exists(select 1 from zscore_private.personal_transfer_requests t where t.organization_id=target_org and t.service_id=target_service and t.id=r.row_key);
 get diagnostics inserted_n=row_count;
 if inserted_n<>(p.summary->'requests'->>'missing')::bigint then raise exception 'backup_conflict' using errcode='40001';end if;
 inserted:=jsonb_set(inserted,array['requests'],to_jsonb(inserted_n));
 insert into zscore_private.personal_transfer_items
 select q.* from zscore_private.segmented_restore_rows r cross join lateral jsonb_populate_record(null::zscore_private.personal_transfer_items,r.body) q
 where r.session_id=source.session_id and r.dataset=6 and not exists(select 1 from zscore_private.personal_transfer_items t where t.organization_id=target_org and t.service_id=target_service and t.transfer_id=r.row_key and t.ordinal=r.row_subkey);
 get diagnostics inserted_n=row_count;
 if inserted_n<>(p.summary->'items'->>'missing')::bigint then raise exception 'backup_conflict' using errcode='40001';end if;
 inserted:=jsonb_set(inserted,array['items'],to_jsonb(inserted_n));
 insert into zscore_private.personal_transfer_decisions
 select q.* from zscore_private.segmented_restore_rows r cross join lateral jsonb_populate_record(null::zscore_private.personal_transfer_decisions,r.body) q
 where r.session_id=source.session_id and r.dataset=7 and not exists(select 1 from zscore_private.personal_transfer_decisions t where t.organization_id=target_org and t.service_id=target_service and t.transfer_id=r.row_key);
 get diagnostics inserted_n=row_count;
 if inserted_n<>(p.summary->'decisions'->>'missing')::bigint then raise exception 'backup_conflict' using errcode='40001';end if;
 inserted:=jsonb_set(inserted,array['decisions'],to_jsonb(inserted_n));
 insert into zscore_private.personal_transfer_materializations
 select q.* from zscore_private.segmented_restore_rows r cross join lateral jsonb_populate_record(null::zscore_private.personal_transfer_materializations,r.body) q
 where r.session_id=source.session_id and r.dataset=8 and not exists(select 1 from zscore_private.personal_transfer_materializations t where t.organization_id=target_org and t.service_id=target_service and t.transfer_id=r.row_key and t.ordinal=r.row_subkey);
 get diagnostics inserted_n=row_count;
 if inserted_n<>(p.summary->'materializations'->>'missing')::bigint then raise exception 'backup_conflict' using errcode='40001';end if;
 inserted:=jsonb_set(inserted,array['materializations'],to_jsonb(inserted_n));
 -- Preserve the transfer reservation trigger and the original observation.
 inserted_n:=0;
 for contribution in select q.* from zscore_private.segmented_restore_rows r cross join lateral jsonb_populate_record(null::zscore_private.shared_contributions,r.body) q
  where r.session_id=source.session_id and r.dataset=2 and not exists(select 1 from zscore_private.shared_contributions t where t.organization_id=target_org and t.service_id=target_service and t.id=r.row_key) order by r.row_key loop
  final_obs:=contribution.observation;
  select i.observation into initial_obs from zscore_private.personal_transfer_materializations m join zscore_private.personal_transfer_items i on i.organization_id=m.organization_id and i.service_id=m.service_id and i.transfer_id=m.transfer_id and i.ordinal=m.ordinal
   where m.organization_id=target_org and m.service_id=target_service and m.contribution_id=contribution.id;
  if found then contribution.observation:=initial_obs;end if;
  insert into zscore_private.shared_contributions select (contribution).*;
  if contribution.observation is distinct from final_obs then
   update zscore_private.shared_contributions t set observation=final_obs where t.organization_id=target_org and t.service_id=target_service and t.id=contribution.id;
  end if;
  inserted_n:=inserted_n+1;
 end loop;
 if inserted_n<>(p.summary->'contributions'->>'missing')::bigint then raise exception 'backup_conflict' using errcode='40001';end if;
 inserted:=jsonb_set(inserted,array['contributions'],to_jsonb(inserted_n));
 insert into zscore_private.shared_contribution_events
 select q.* from zscore_private.segmented_restore_rows r cross join lateral jsonb_populate_record(null::zscore_private.shared_contribution_events,r.body) q
 where r.session_id=source.session_id and r.dataset=3 and not exists(select 1 from zscore_private.shared_contribution_events t where t.organization_id=target_org and t.service_id=target_service and t.contribution_id=r.row_key and t.revision=r.row_subkey);
 get diagnostics inserted_n=row_count;
 if inserted_n<>(p.summary->'events'->>'missing')::bigint then raise exception 'backup_conflict' using errcode='40001';end if;
 inserted:=jsonb_set(inserted,array['events'],to_jsonb(inserted_n));
 insert into zscore_private.shared_scientific_evidence
 select q.* from zscore_private.segmented_restore_rows r cross join lateral jsonb_populate_record(null::zscore_private.shared_scientific_evidence,r.body) q
 where r.session_id=source.session_id and r.dataset=4 and not exists(select 1 from zscore_private.shared_scientific_evidence t where t.organization_id=target_org and t.service_id=target_service and t.contribution_id=r.row_key and t.revision=r.row_subkey);
 get diagnostics inserted_n=row_count;
 if inserted_n<>(p.summary->'evidence'->>'missing')::bigint then raise exception 'backup_conflict' using errcode='40001';end if;
 inserted:=jsonb_set(inserted,array['evidence'],to_jsonb(inserted_n));
 -- Prove every staged row is now present byte-for-byte as canonical JSON.
 -- A missing row, constraint failure, timeout or mismatch aborts all inserts.
 for ds in 1..8 loop
  q:=format('select count(*),count(*) filter(where to_jsonb(t) is distinct from r.body) from zscore_private.segmented_restore_rows r left join zscore_private.%I t on t.organization_id=$2 and t.service_id=$3 and t.%I=r.row_key',tables[ds],keys[ds]);
  if subkeys[ds] is not null then q:=q||format(' and t.%I=r.row_subkey',subkeys[ds]);end if;
  q:=q||' where r.session_id=$1 and r.dataset=$4';
  execute q into checked_n,bad_n using source.session_id,target_org,target_service,ds;
  if checked_n<>(source.counts->>names[ds])::bigint or bad_n<>0 then raise exception 'backup_conflict' using errcode='40001';end if;
  total:=total+(inserted->>names[ds])::bigint;
 end loop;
 select revision_id into strict new_rev from zscore_private.service_snapshot_revisions where organization_id=target_org and service_id=target_service;
 receipt:=jsonb_build_object('format','zscore-service-restore-publication','version',2,'organization_id',target_org,'service_id',target_service,'request_id',request_key,
  'session_id',source.session_id,'plan_id',p.plan_id,'plan_digest',p.digest,'manifest_digest',source.manifest_digest,
  'safety_session_id',safety.session_id,'safety_plan_id',sp.plan_id,'safety_plan_digest',sp.digest,
  'previous_revision',rev,'published_revision',new_rev,'inserted',total,'tables',inserted,'created_at',clock_timestamp());
 insert into zscore_private.segmented_restore_publications(organization_id,service_id,actor_id,request_id,source_session,plan_id,safety_session,safety_plan_id,plan_digest,safety_plan_digest,receipt)
 values(target_org,target_service,actor,request_key,source.session_id,p.plan_id,safety.session_id,sp.plan_id,p.digest,sp.digest,receipt);
 return receipt;
end$$;

create function zscore_private.segmented_restore_publication_receipt(target_org uuid,target_service uuid,request_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid;r jsonb;
begin
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 if request_key is null then raise exception 'invalid_input' using errcode='22023';end if;
 select receipt into r from zscore_private.segmented_restore_publications x where x.organization_id=target_org and x.service_id=target_service and x.actor_id=actor and x.request_id=request_key;
 return r;
end$$;
create function public.collab_publish_segmented_restore(target_org uuid,target_service uuid,target_session uuid,target_plan uuid,expected_digest text,target_safety_session uuid,target_safety_plan uuid,expected_safety_digest text,request_key uuid)
returns jsonb language sql security invoker set search_path='' as $$select zscore_private.publish_segmented_restore(target_org,target_service,target_session,target_plan,expected_digest,target_safety_session,target_safety_plan,expected_safety_digest,request_key)$$;
create function public.collab_segmented_restore_publication_receipt(target_org uuid,target_service uuid,request_key uuid)
returns jsonb language sql security invoker set search_path='' as $$select zscore_private.segmented_restore_publication_receipt(target_org,target_service,request_key)$$;
revoke execute on function zscore_private.publish_segmented_restore(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid),zscore_private.segmented_restore_publication_receipt(uuid,uuid,uuid),
 public.collab_publish_segmented_restore(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid),public.collab_segmented_restore_publication_receipt(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.publish_segmented_restore(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid),zscore_private.segmented_restore_publication_receipt(uuid,uuid,uuid),
 public.collab_publish_segmented_restore(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid),public.collab_segmented_restore_publication_receipt(uuid,uuid,uuid) to authenticated;
-- Capability check is permission-bound, not a deployment or clinical gate.
create function zscore_private.segmented_restore_publication_available(target_org uuid,target_service uuid)
returns boolean language plpgsql stable security definer set search_path='' as $capability$
begin
 perform zscore_private.authorize_service_backup(target_org,target_service,'restore');
 perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 return true;
end$capability$;
create function public.collab_segmented_restore_publication_available(target_org uuid,target_service uuid)
returns boolean language sql stable security invoker set search_path='' as $capability$select zscore_private.segmented_restore_publication_available(target_org,target_service)$capability$;
revoke execute on function zscore_private.segmented_restore_publication_available(uuid,uuid),public.collab_segmented_restore_publication_available(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.segmented_restore_publication_available(uuid,uuid),public.collab_segmented_restore_publication_available(uuid,uuid) to authenticated;
commit;
