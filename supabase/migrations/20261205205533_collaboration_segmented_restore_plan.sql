-- H23: progressive, revision-fenced comparison of an authenticated stage.
-- Read only with respect to live clinical data. No publication or overwrite.
create index segmented_restore_materialization_contribution_idx on zscore_private.segmented_restore_rows(session_id,(body->>'contribution_id')) where dataset=8;
create table zscore_private.segmented_restore_plans(
 plan_id uuid primary key default gen_random_uuid(),session_id uuid not null references zscore_private.segmented_restore_sessions(session_id) on delete restrict,
 request_key uuid not null,target_revision uuid not null,manifest_digest text not null check(manifest_digest~'^[0-9a-f]{64}$'),
 created_at timestamptz not null default clock_timestamp(),
 phase text not null default 'stage' check(phase in ('stage','live','done')),
 dataset integer not null default 1 check(dataset between 1 and 9),last_key uuid,last_subkey bigint,
 next_step bigint not null default 1 check(next_step between 1 and 9007199254740991),
 digest text not null check(digest~'^[0-9a-f]{64}$'),previous_digest text,
 summary jsonb not null default '{"lots":{"missing":0,"matching":0,"conflicts":0,"additional":0,"dependency_errors":0},"contributions":{"missing":0,"matching":0,"conflicts":0,"additional":0,"dependency_errors":0},"events":{"missing":0,"matching":0,"conflicts":0,"additional":0,"dependency_errors":0},"evidence":{"missing":0,"matching":0,"conflicts":0,"additional":0,"dependency_errors":0},"requests":{"missing":0,"matching":0,"conflicts":0,"additional":0,"dependency_errors":0},"items":{"missing":0,"matching":0,"conflicts":0,"additional":0,"dependency_errors":0},"decisions":{"missing":0,"matching":0,"conflicts":0,"additional":0,"dependency_errors":0},"materializations":{"missing":0,"matching":0,"conflicts":0,"additional":0,"dependency_errors":0}}'::jsonb check(jsonb_typeof(summary)='object' and pg_column_size(summary)<=8192),
 last_response jsonb check(last_response is null or pg_column_size(last_response)<=16384),
 check((last_key is null)=(last_subkey is null)),unique(session_id,request_key)
);
create index segmented_restore_plans_session_idx on zscore_private.segmented_restore_plans(session_id,created_at);
alter table zscore_private.segmented_restore_plans enable row level security;
create policy segmented_restore_plans_no_client on zscore_private.segmented_restore_plans for all to authenticated using(false) with check(false);
revoke all on table zscore_private.segmented_restore_plans from public,anon,authenticated,service_role;

create function zscore_private.restore_stage_has(sid uuid,ds integer,k uuid,n bigint) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from zscore_private.segmented_restore_rows r where r.session_id=sid and r.dataset=ds and r.row_key=k and r.row_subkey=n)
$$;
-- Check all internal foreign-key links against the complete authenticated
-- archive and all external Auth identities against their original IDs.
-- Count affected rows, not multiple errors for the same row.
create function zscore_private.restore_stage_dependencies(sid uuid,ds integer,v jsonb) returns boolean
language plpgsql stable set search_path='' as $$
declare user_key uuid;item jsonb;request_row jsonb;decision_row jsonb;contribution jsonb;
begin
 user_key:=case ds when 1 then (v->>'created_by')::uuid when 2 then (v->>'created_by')::uuid when 3 then (v->>'actor_id')::uuid
 when 4 then (v->>'captured_by')::uuid when 5 then (v->>'submitted_by')::uuid when 7 then (v->>'reviewer_id')::uuid else null end;
 if ds in (1,2,3,4,5,7) and (user_key is null or not exists(select 1 from auth.users where id=user_key)) then return false;end if;
 case ds
 when 1 then return true;
 when 2 then return zscore_private.restore_stage_has(sid,1,(v->>'lot_id')::uuid,0);
 when 3 then return zscore_private.restore_stage_has(sid,2,(v->>'contribution_id')::uuid,0);
 when 4 then return zscore_private.restore_stage_has(sid,3,(v->>'contribution_id')::uuid,(v->>'revision')::bigint);
 when 5 then return zscore_private.restore_stage_has(sid,1,(v->>'lot_id')::uuid,0);
 when 6 then return zscore_private.restore_stage_has(sid,5,(v->>'transfer_id')::uuid,0);
 when 7 then return zscore_private.restore_stage_has(sid,5,(v->>'transfer_id')::uuid,0);
 when 8 then
  select body into item from zscore_private.segmented_restore_rows where session_id=sid and dataset=6 and row_key=(v->>'transfer_id')::uuid and row_subkey=(v->>'ordinal')::bigint;
  select body into request_row from zscore_private.segmented_restore_rows where session_id=sid and dataset=5 and row_key=(v->>'transfer_id')::uuid and row_subkey=0;
  select body into decision_row from zscore_private.segmented_restore_rows where session_id=sid and dataset=7 and row_key=(v->>'transfer_id')::uuid and row_subkey=0;
  select body into contribution from zscore_private.segmented_restore_rows where session_id=sid and dataset=2 and row_key=(v->>'contribution_id')::uuid and row_subkey=0;
  -- A contribution may have been corrected after its transfer; do not compare
  -- the final observation to the original item or recalculate it.
  return item is not null and request_row is not null and decision_row is not null and contribution is not null
  and item->>'subject_id'=contribution->>'subject_id' and item->>'visit_id'=contribution->>'visit_id'
  and request_row->>'lot_id'=contribution->>'lot_id' and request_row->>'submitted_by'=contribution->>'created_by'
  and coalesce(decision_row->'accepted_ordinals' @> jsonb_build_array((v->>'ordinal')::integer),false);
 else return false;
 end case;
end$$;
create function zscore_private.restore_stage_disposition(sid uuid,target_org uuid,target_service uuid,ds integer,k uuid,n bigint,v jsonb) returns text
language plpgsql stable set search_path='' set timezone='UTC' as $$
declare
 tables constant text[]:=array['shared_lots','shared_contributions','shared_contribution_events','shared_scientific_evidence','personal_transfer_requests','personal_transfer_items','personal_transfer_decisions','personal_transfer_materializations']::text[];
 keys constant text[]:=array['id','id','contribution_id','contribution_id','id','transfer_id','transfer_id','transfer_id']::text[];
 subkeys constant text[]:=array[null,null,'revision','revision',null,'ordinal',null,'ordinal']::text[];
 q text;current_row jsonb;collision boolean:=false;
begin
 if ds not between 1 and 8 then raise exception 'invalid_input' using errcode='22023';end if;
 q:=format('select to_jsonb(t) from zscore_private.%I t where t.%I=$3',tables[ds],keys[ds]);
 -- Three tables have a global UUID PK; detect a collision even in another
 -- tenant, but never expose the foreign record or its identity.
 if ds not in (1,2,5) then q:=q||' and t.organization_id=$1 and t.service_id=$2';end if;
 if subkeys[ds] is not null then q:=q||format(' and t.%I=$4',subkeys[ds]);end if;
 execute q into current_row using target_org,target_service,k,n;
 if current_row is not null then return case when current_row=v then 'matching' else 'conflicts' end;end if;
 -- Check the secondary unique keys and the cross-table visit reservation
 -- before any future insert. A matching archived materialization is allowed.
 case ds
 when 1 then select exists(select 1 from zscore_private.shared_lots t where t.organization_id=target_org and t.service_id=target_service and t.created_by=(v->>'created_by')::uuid and t.request_id=(v->>'request_id')::uuid) into collision;
 when 2 then select exists(select 1 from zscore_private.shared_contributions t where t.organization_id=target_org and t.service_id=target_service and t.visit_id=(v->>'visit_id')::uuid)
 or exists(select 1 from zscore_private.personal_transfer_items t where t.organization_id=target_org and t.service_id=target_service and t.visit_id=(v->>'visit_id')::uuid
 and not exists(select 1 from zscore_private.segmented_restore_rows r where r.session_id=sid and r.dataset=8 and r.body->>'contribution_id'=k::text and r.row_key=t.transfer_id and r.row_subkey=t.ordinal)) into collision;
 when 3 then select exists(select 1 from zscore_private.shared_contribution_events t where t.organization_id=target_org and t.actor_id=(v->>'actor_id')::uuid and t.request_id=(v->>'request_id')::uuid) into collision;
 when 4 then collision:=false;
 when 5 then select exists(select 1 from zscore_private.personal_transfer_requests t where t.organization_id=target_org and t.submitted_by=(v->>'submitted_by')::uuid and t.request_id=(v->>'request_id')::uuid) into collision;
 when 6 then select exists(select 1 from zscore_private.personal_transfer_items t where t.organization_id=target_org and t.service_id=target_service and t.visit_id=(v->>'visit_id')::uuid)
 or exists(select 1 from zscore_private.shared_contributions t where t.organization_id=target_org and t.service_id=target_service and t.visit_id=(v->>'visit_id')::uuid
 and not exists(select 1 from zscore_private.segmented_restore_rows r where r.session_id=sid and r.dataset=8 and r.row_key=k and r.row_subkey=n and r.body->>'contribution_id'=t.id::text)) into collision;
 when 7 then select exists(select 1 from zscore_private.personal_transfer_decisions t where t.organization_id=target_org and t.reviewer_id=(v->>'reviewer_id')::uuid and t.request_id=(v->>'request_id')::uuid) into collision;
 when 8 then select exists(select 1 from zscore_private.personal_transfer_materializations t where t.organization_id=target_org and t.service_id=target_service and t.contribution_id=(v->>'contribution_id')::uuid) into collision;
 end case;
 return case when collision then 'conflicts' else 'missing' end;
end$$;
create function zscore_private.restore_plan_increment(summary jsonb,dataset_name text,metric text) returns jsonb
language plpgsql immutable set search_path='' as $$
declare n bigint;
begin
 n:=(summary->dataset_name->>metric)::bigint;
 if n is null or n>=9007199254740991 then raise exception 'counter_overflow' using errcode='54000';end if;
 return jsonb_set(summary,array[dataset_name,metric],to_jsonb(n+1),false);
end$$;
create function zscore_private.segmented_restore_plan_status(p zscore_private.segmented_restore_plans,s zscore_private.segmented_restore_sessions) returns jsonb
language plpgsql stable set search_path='' as $$
declare a bigint;b bigint;c bigint;d bigint;e bigint;
begin
 select coalesce(sum((value->>'missing')::bigint),0),coalesce(sum((value->>'matching')::bigint),0),coalesce(sum((value->>'conflicts')::bigint),0),coalesce(sum((value->>'additional')::bigint),0),coalesce(sum((value->>'dependency_errors')::bigint),0) into a,b,c,d,e from jsonb_each(p.summary);
 return jsonb_build_object('format','zscore-service-restore-plan','version',2,'plan_id',p.plan_id,'session_id',s.session_id,
 'organization_id',s.organization_id,'service_id',s.service_id,'manifest_digest',p.manifest_digest,'target_revision',p.target_revision,
 'phase',p.phase,'next_step',p.next_step,'previous_digest',p.previous_digest,'digest',p.digest,'tables',p.summary,
 'missing',a,'matching',b,'conflicts',c,'additional',d,'dependency_errors',e,'eligible',p.phase='done' and c=0 and e=0);
end$$;
create function zscore_private.begin_segmented_restore_plan(target_org uuid,target_service uuid,target_session uuid,request_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid;s zscore_private.segmented_restore_sessions%rowtype;p zscore_private.segmented_restore_plans%rowtype;rev uuid;seed text;
begin
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 if request_key is null then raise exception 'invalid_input' using errcode='22023';end if;
 select * into s from zscore_private.segmented_restore_sessions x where x.session_id=target_session and x.organization_id=target_org and x.service_id=target_service and x.actor_id=actor and x.state='staged' and x.expires_at>clock_timestamp() for update;
 if not found then raise exception 'forbidden' using errcode='42501';end if;
 insert into zscore_private.service_snapshot_revisions(organization_id,service_id) values(target_org,target_service) on conflict do nothing;
 select revision_id into strict rev from zscore_private.service_snapshot_revisions where organization_id=target_org and service_id=target_service for share;
 select * into p from zscore_private.segmented_restore_plans x where x.session_id=s.session_id and x.request_key=begin_segmented_restore_plan.request_key for update;
 if found then
  if p.target_revision<>rev then raise exception 'snapshot_changed' using errcode='40001';end if;
  return zscore_private.segmented_restore_plan_status(p,s);
 end if;
 if (select count(*) from zscore_private.segmented_restore_plans x where x.session_id=s.session_id and x.created_at>clock_timestamp()-interval '1 hour')>=6 then raise exception 'quota_or_rate_limit' using errcode='54000';end if;
 p.plan_id:=gen_random_uuid();seed:=encode(sha256(convert_to(jsonb_build_array('zscore-restore-plan-v2',p.plan_id,s.manifest_digest,rev)::text,'UTF8')),'hex');
 insert into zscore_private.segmented_restore_plans(plan_id,session_id,request_key,target_revision,manifest_digest,digest)
 values(p.plan_id,s.session_id,request_key,rev,s.manifest_digest,seed) returning * into p;
 update zscore_private.segmented_restore_sessions set expires_at=clock_timestamp()+interval '24 hours' where session_id=s.session_id;
 return zscore_private.segmented_restore_plan_status(p,s);
end$$;
create function zscore_private.next_segmented_restore_plan(target_org uuid,target_service uuid,target_session uuid,target_plan uuid,expected_step bigint,previous_digest text) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare actor uuid;s zscore_private.segmented_restore_sessions%rowtype;p zscore_private.segmented_restore_plans%rowtype;rev uuid;
 names constant text[]:=array['lots','contributions','events','evidence','requests','items','decisions','materializations']::text[]; rec record;page jsonb;v jsonb;identity jsonb;metric text;seen integer:=0;more boolean:=false;response jsonb;
begin
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 if expected_step is null or expected_step not between 1 and 9007199254740990 or previous_digest is null or previous_digest!~'^[0-9a-f]{64}$' then raise exception 'invalid_input' using errcode='22023';end if;
 select * into s from zscore_private.segmented_restore_sessions x where x.session_id=target_session and x.organization_id=target_org and x.service_id=target_service and x.actor_id=actor and x.state='staged' and x.expires_at>clock_timestamp() for update;
 if not found then raise exception 'forbidden' using errcode='42501';end if;
 select * into p from zscore_private.segmented_restore_plans x where x.plan_id=target_plan and x.session_id=s.session_id for update;
 if not found or p.manifest_digest is distinct from s.manifest_digest then raise exception 'forbidden' using errcode='42501';end if;
 select revision_id into rev from zscore_private.service_snapshot_revisions where organization_id=target_org and service_id=target_service for share;
 if rev is distinct from p.target_revision then raise exception 'snapshot_changed' using errcode='40001';end if;
 if expected_step=p.next_step-1 and p.last_response is not null and p.previous_digest=next_segmented_restore_plan.previous_digest then return p.last_response;end if;
 if p.phase='done' or p.next_step<>expected_step or p.digest<>previous_digest then raise exception 'request_conflict' using errcode='23505';end if;
 if p.phase='stage' then
  -- Stage keys are globally ordered within this session. No full-table array.
  for rec in select r.dataset,r.row_key,r.row_subkey,r.body from zscore_private.segmented_restore_rows r where r.session_id=s.session_id
   and (p.last_key is null or (r.dataset,r.row_key,r.row_subkey)>(p.dataset,p.last_key,p.last_subkey))
   order by r.dataset,r.row_key,r.row_subkey limit 65 loop
   if seen=64 then more:=true;exit;end if;
   metric:=zscore_private.restore_stage_disposition(s.session_id,target_org,target_service,rec.dataset,rec.row_key,rec.row_subkey,rec.body);
   p.summary:=zscore_private.restore_plan_increment(p.summary,names[rec.dataset],metric);
   if not coalesce(zscore_private.restore_stage_dependencies(s.session_id,rec.dataset,rec.body),false) then p.summary:=zscore_private.restore_plan_increment(p.summary,names[rec.dataset],'dependency_errors');end if;
   p.dataset:=rec.dataset;p.last_key:=rec.row_key;p.last_subkey:=rec.row_subkey;seen:=seen+1;
  end loop;
  if not more then p.phase:='live';p.dataset:=1;p.last_key:=null;p.last_subkey:=null;end if;
 else
  page:=zscore_private.segmented_service_page(target_org,target_service,p.dataset,p.last_key,p.last_subkey);
  for v in select value from jsonb_array_elements(page->'rows') loop
   identity:=zscore_private.check_segmented_restore_row(target_org,target_service,p.dataset,v);
   if not zscore_private.restore_stage_has(s.session_id,p.dataset,(identity->>'key')::uuid,(identity->>'subkey')::bigint)
   then p.summary:=zscore_private.restore_plan_increment(p.summary,names[p.dataset],'additional');end if;
  end loop;
  if (page->>'complete')::boolean then p.dataset:=p.dataset+1;p.last_key:=null;p.last_subkey:=null;
   if p.dataset=9 then p.phase:='done';end if;
  else p.last_key:=(page->>'last_key')::uuid;p.last_subkey:=(page->>'last_subkey')::bigint;end if;
 end if;
 p.previous_digest:=p.digest;p.next_step:=expected_step+1;
 p.digest:=encode(sha256(convert_to(jsonb_build_array('zscore-restore-plan-step-v2',p.plan_id,p.manifest_digest,p.target_revision,p.previous_digest,expected_step,p.phase,p.dataset,p.last_key,p.last_subkey,p.summary)::text,'UTF8')),'hex');
 response:=zscore_private.segmented_restore_plan_status(p,s);
 update zscore_private.segmented_restore_plans x set phase=p.phase,dataset=p.dataset,last_key=p.last_key,last_subkey=p.last_subkey,next_step=p.next_step,
 digest=p.digest,previous_digest=p.previous_digest,summary=p.summary,last_response=response where x.plan_id=p.plan_id;
 update zscore_private.segmented_restore_sessions set expires_at=clock_timestamp()+interval '24 hours' where session_id=s.session_id;
 return response;
end$$;
create function public.collab_begin_segmented_restore_plan(target_org uuid,target_service uuid,target_session uuid,request_key uuid) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.begin_segmented_restore_plan(target_org,target_service,target_session,request_key)$$;
create function public.collab_next_segmented_restore_plan(target_org uuid,target_service uuid,target_session uuid,target_plan uuid,expected_step bigint,previous_digest text) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.next_segmented_restore_plan(target_org,target_service,target_session,target_plan,expected_step,previous_digest)$$;
revoke execute on function zscore_private.restore_stage_has(uuid,integer,uuid,bigint),zscore_private.restore_stage_dependencies(uuid,integer,jsonb),zscore_private.restore_stage_disposition(uuid,uuid,uuid,integer,uuid,bigint,jsonb),zscore_private.restore_plan_increment(jsonb,text,text),zscore_private.segmented_restore_plan_status(zscore_private.segmented_restore_plans,zscore_private.segmented_restore_sessions) from public,anon,authenticated,service_role;
revoke execute on function zscore_private.begin_segmented_restore_plan(uuid,uuid,uuid,uuid),zscore_private.next_segmented_restore_plan(uuid,uuid,uuid,uuid,bigint,text),
 public.collab_begin_segmented_restore_plan(uuid,uuid,uuid,uuid),public.collab_next_segmented_restore_plan(uuid,uuid,uuid,uuid,bigint,text) from public,anon,authenticated,service_role;
grant execute on function zscore_private.begin_segmented_restore_plan(uuid,uuid,uuid,uuid),zscore_private.next_segmented_restore_plan(uuid,uuid,uuid,uuid,bigint,text),
 public.collab_begin_segmented_restore_plan(uuid,uuid,uuid,uuid),public.collab_next_segmented_restore_plan(uuid,uuid,uuid,uuid,bigint,text) to authenticated;
