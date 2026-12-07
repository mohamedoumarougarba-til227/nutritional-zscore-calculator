-- H22: one terminal, atomic decision per pending personal transfer.
-- Accepted observations become drafts in the submitter's custody, not clinically validated records.
create table zscore_private.personal_transfer_decisions(
 organization_id uuid not null,service_id uuid not null,transfer_id uuid not null,
 reviewer_id uuid not null references auth.users(id) on delete restrict,
 request_id uuid not null,request_digest text not null check(request_digest ~ '^[0-9a-f]{64}$'),
 status text not null check(status in ('accepted','partial','refused')),
 accepted_ordinals integer[] not null check(cardinality(accepted_ordinals)<=25),
 reason text not null check(char_length(trim(reason)) between 1 and 500 and octet_length(reason)<=2000),
 created_at timestamptz not null default now(),
 foreign key(organization_id,service_id,transfer_id) references zscore_private.personal_transfer_requests(organization_id,service_id,id) on delete restrict,
 primary key(organization_id,service_id,transfer_id),unique(organization_id,reviewer_id,request_id)
);
create table zscore_private.personal_transfer_materializations(
 organization_id uuid not null,service_id uuid not null,transfer_id uuid not null,ordinal smallint not null,
 contribution_id uuid not null,
 foreign key(organization_id,service_id,transfer_id) references zscore_private.personal_transfer_decisions(organization_id,service_id,transfer_id) on delete restrict,
 foreign key(organization_id,service_id,transfer_id,ordinal) references zscore_private.personal_transfer_items(organization_id,service_id,transfer_id,ordinal) on delete restrict,
 foreign key(organization_id,service_id,contribution_id) references zscore_private.shared_contributions(organization_id,service_id,id) on delete restrict deferrable initially deferred,
 primary key(organization_id,service_id,transfer_id,ordinal),unique(organization_id,service_id,contribution_id)
);
create index personal_transfer_decisions_reviewer_idx on zscore_private.personal_transfer_decisions(reviewer_id,organization_id,created_at);
alter table zscore_private.personal_transfer_decisions enable row level security;
alter table zscore_private.personal_transfer_materializations enable row level security;
create policy personal_transfer_decisions_no_client on zscore_private.personal_transfer_decisions for all to authenticated using(false) with check(false);
create policy personal_transfer_materializations_no_client on zscore_private.personal_transfer_materializations for all to authenticated using(false) with check(false);
revoke all on table zscore_private.personal_transfer_decisions,zscore_private.personal_transfer_materializations from public,anon,authenticated,service_role;
create function zscore_private.valid_transfer_decision(accepted integer[],item_count integer,reason text) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(item_count between 1 and 25 and accepted is not null and cardinality(accepted)<=item_count
 and (cardinality(accepted)=0 or array_ndims(accepted)=1)
 and not exists(select 1 from unnest(accepted) n where n is null or n<1 or n>item_count)
 and cardinality(accepted)=(select count(distinct n) from unnest(accepted) n)
 and reason is not null and char_length(trim(reason)) between 1 and 500 and octet_length(reason)<=2000,false)
$$;
revoke execute on function zscore_private.valid_transfer_decision(integer[],integer,text) from public,anon,authenticated,service_role;

-- Prevent an ordinary create from consuming a visit reserved by a transfer.
-- The review transaction must preallocate the exact materialization mapping.
create function zscore_private.guard_reserved_transfer_visit() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from zscore_private.personal_transfer_items t where t.organization_id=new.organization_id and t.service_id=new.service_id and t.visit_id=new.visit_id)
 and not exists(select 1 from zscore_private.personal_transfer_materializations m
 join zscore_private.personal_transfer_items t on t.organization_id=m.organization_id and t.service_id=m.service_id and t.transfer_id=m.transfer_id and t.ordinal=m.ordinal
 join zscore_private.personal_transfer_requests r on r.organization_id=t.organization_id and r.service_id=t.service_id and r.id=t.transfer_id
 where m.organization_id=new.organization_id and m.service_id=new.service_id and m.contribution_id=new.id and t.visit_id=new.visit_id
 and t.subject_id=new.subject_id and t.observation=new.observation and r.lot_id=new.lot_id and r.submitted_by=new.created_by)
 then raise exception 'request_conflict' using errcode='23505';end if;
 return new;
end$$;
revoke execute on function zscore_private.guard_reserved_transfer_visit() from public,anon,authenticated,service_role;
create trigger shared_contributions_transfer_reservation before insert on zscore_private.shared_contributions for each row execute function zscore_private.guard_reserved_transfer_visit();

create function zscore_private.review_personal_transfer(target_org uuid,target_service uuid,target_lot uuid,target_transfer uuid,accepted_ordinals integer[],reason text,request_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();r zscore_private.personal_transfer_requests%rowtype;prior zscore_private.personal_transfer_decisions%rowtype;item zscore_private.personal_transfer_items%rowtype;chosen integer[];digest text;state text;cid uuid;result jsonb;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_lot is null or target_transfer is null or request_key is null then raise exception 'invalid_input' using errcode='22023';end if;
 if not(zscore_private.clinical_allowed(target_org,target_service,'review') and zscore_private.clinical_allowed(target_org,target_service,'read_all')) then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 if not(zscore_private.clinical_allowed(target_org,target_service,'review') and zscore_private.clinical_allowed(target_org,target_service,'read_all')) then raise exception 'forbidden' using errcode='42501';end if;
 select * into r from zscore_private.personal_transfer_requests t where t.organization_id=target_org and t.service_id=target_service and t.lot_id=target_lot and t.id=target_transfer for update;
 if r.id is null or r.submitted_by=actor then raise exception 'forbidden' using errcode='42501';end if;
 if not zscore_private.valid_transfer_decision(accepted_ordinals,r.item_count,reason) then raise exception 'invalid_input' using errcode='22023';end if;
 select coalesce(array_agg(n order by n),array[]::integer[]) into chosen from unnest(accepted_ordinals) n;
 digest:=encode(sha256(convert_to(jsonb_build_object('org',target_org,'service',target_service,'lot',target_lot,'transfer',target_transfer,'accepted',chosen,'reason',trim(reason),'actor',actor)::text,'UTF8')),'hex');
 select * into prior from zscore_private.personal_transfer_decisions d where d.organization_id=target_org and d.reviewer_id=actor and d.request_id=request_key;
 if found then
  if prior.request_digest<>digest then raise exception 'request_conflict' using errcode='23505';end if;
  return jsonb_build_object('id',prior.transfer_id,'status',prior.status,'accepted_count',cardinality(prior.accepted_ordinals),'refused_count',r.item_count-cardinality(prior.accepted_ordinals));
 end if;
 if exists(select 1 from zscore_private.personal_transfer_decisions d where d.organization_id=target_org and d.service_id=target_service and d.transfer_id=target_transfer) then raise exception 'request_conflict' using errcode='23505';end if;
 if (select count(*) from zscore_private.personal_transfer_decisions d where d.organization_id=target_org and d.reviewer_id=actor and d.created_at>now()-interval '1 hour')>=30 then raise exception 'quota_or_rate_limit' using errcode='54000';end if;
 -- Refusal remains possible if the original submitter lost permission. Acceptance requires current custody rights.
 if cardinality(chosen)>0 and not exists(
  select 1 from zscore_private.clinical_authorizations a
  join public.collab_org_memberships m on m.organization_id=a.organization_id and m.user_id=a.user_id and m.revision=a.org_revision
  join public.collab_service_memberships s on s.organization_id=a.organization_id and s.service_id=a.service_id and s.user_id=a.user_id and s.revision=a.service_revision
  where a.organization_id=target_org and a.service_id=target_service and a.user_id=r.submitted_by and m.status='active' and s.status='active' and a.contribute and (a.read_own or a.read_all)
 ) then raise exception 'forbidden' using errcode='42501';end if;
 state:=case when cardinality(chosen)=0 then 'refused' when cardinality(chosen)=r.item_count then 'accepted' else 'partial' end;
 insert into zscore_private.personal_transfer_decisions(organization_id,service_id,transfer_id,reviewer_id,request_id,request_digest,status,accepted_ordinals,reason) values(target_org,target_service,target_transfer,actor,request_key,digest,state,chosen,trim(reason));
 for item in select * from zscore_private.personal_transfer_items t where t.organization_id=target_org and t.service_id=target_service and t.transfer_id=target_transfer and t.ordinal=any(chosen) order by t.ordinal loop
  perform zscore_private.validate_shared_observation(item.observation);
  cid:=gen_random_uuid();
  insert into zscore_private.personal_transfer_materializations(organization_id,service_id,transfer_id,ordinal,contribution_id) values(target_org,target_service,target_transfer,item.ordinal,cid);
  insert into zscore_private.shared_contributions(id,organization_id,service_id,lot_id,subject_id,visit_id,created_by,observation) values(cid,target_org,target_service,target_lot,item.subject_id,item.visit_id,r.submitted_by,item.observation);
  insert into zscore_private.shared_contribution_events(organization_id,service_id,contribution_id,actor_id,request_id,request_digest,revision,action,status,reason,observation) values(target_org,target_service,cid,actor,gen_random_uuid(),encode(sha256(convert_to(digest||':'||item.ordinal::text,'UTF8')),'hex'),1,'create','draft','Imported from reviewed personal transfer; source author unverified',item.observation);
 end loop;
 return jsonb_build_object('id',target_transfer,'status',state,'accepted_count',cardinality(chosen),'refused_count',r.item_count-cardinality(chosen));
end$$;
create or replace function zscore_private.list_personal_transfers(target_org uuid,target_service uuid,target_lot uuid,after_id uuid,page_size integer)
returns table(id uuid,submitted_by uuid,created_at timestamptz,item_count smallint,source_kind text,source_author text,status text)
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();own_ok boolean;review_ok boolean;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_lot is null or page_size is null or page_size not between 1 and 50 then raise exception 'invalid_input' using errcode='22023';end if;
 own_ok:=zscore_private.clinical_allowed(target_org,target_service,'read_own');
 review_ok:=zscore_private.clinical_allowed(target_org,target_service,'read_all') and zscore_private.clinical_allowed(target_org,target_service,'review');
 if not(own_ok or review_ok) then raise exception 'forbidden' using errcode='42501';end if;
 if not exists(select 1 from zscore_private.shared_lots l where l.organization_id=target_org and l.service_id=target_service and l.id=target_lot) then raise exception 'forbidden' using errcode='42501';end if;
 return query select r.id,r.submitted_by,r.created_at,r.item_count,r.source_kind,r.source_author,coalesce(d.status,'pending')
 from zscore_private.personal_transfer_requests r left join zscore_private.personal_transfer_decisions d on d.organization_id=r.organization_id and d.service_id=r.service_id and d.transfer_id=r.id where r.organization_id=target_org and r.service_id=target_service and r.lot_id=target_lot
 and (after_id is null or r.id>after_id) and ((own_ok and r.submitted_by=actor) or review_ok) order by r.id limit page_size;
end$$;

create function zscore_private.personal_transfer_receipt(target_org uuid,target_service uuid,target_lot uuid,target_transfer uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();r zscore_private.personal_transfer_requests%rowtype;d zscore_private.personal_transfer_decisions%rowtype;items jsonb;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_lot is null or target_transfer is null then raise exception 'invalid_input' using errcode='22023';end if;
 select * into r from zscore_private.personal_transfer_requests t where t.organization_id=target_org and t.service_id=target_service and t.lot_id=target_lot and t.id=target_transfer;
 if r.id is null or not((r.submitted_by=actor and zscore_private.clinical_allowed(target_org,target_service,'read_own')) or (zscore_private.clinical_allowed(target_org,target_service,'review') and zscore_private.clinical_allowed(target_org,target_service,'read_all'))) then raise exception 'forbidden' using errcode='42501';end if;
 select * into d from zscore_private.personal_transfer_decisions t where t.organization_id=target_org and t.service_id=target_service and t.transfer_id=target_transfer;
 if d.transfer_id is null then return null;end if;
 select coalesce(jsonb_agg(jsonb_build_object('ordinal',m.ordinal,'contribution_id',m.contribution_id) order by m.ordinal),'[]'::jsonb) into items from zscore_private.personal_transfer_materializations m where m.organization_id=target_org and m.service_id=target_service and m.transfer_id=target_transfer;
 return jsonb_build_object('id',r.id,'status',d.status,'submitted_by',r.submitted_by,'reviewer_id',d.reviewer_id,'source_author','unverified','reason',d.reason,'created_at',d.created_at,'item_count',r.item_count,'accepted',items);
end$$;

create function public.collab_review_personal_transfer(target_org uuid,target_service uuid,target_lot uuid,target_transfer uuid,accepted_ordinals integer[],reason text,request_key uuid) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.review_personal_transfer(target_org,target_service,target_lot,target_transfer,accepted_ordinals,reason,request_key)$$;
create function public.collab_personal_transfer_receipt(target_org uuid,target_service uuid,target_lot uuid,target_transfer uuid) returns jsonb language sql stable security invoker set search_path='' as $$select zscore_private.personal_transfer_receipt(target_org,target_service,target_lot,target_transfer)$$;
revoke execute on function zscore_private.review_personal_transfer(uuid,uuid,uuid,uuid,integer[],text,uuid),zscore_private.personal_transfer_receipt(uuid,uuid,uuid,uuid),public.collab_review_personal_transfer(uuid,uuid,uuid,uuid,integer[],text,uuid),public.collab_personal_transfer_receipt(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.review_personal_transfer(uuid,uuid,uuid,uuid,integer[],text,uuid),zscore_private.personal_transfer_receipt(uuid,uuid,uuid,uuid),public.collab_review_personal_transfer(uuid,uuid,uuid,uuid,integer[],text,uuid),public.collab_personal_transfer_receipt(uuid,uuid,uuid,uuid) to authenticated;
