-- Membership changes: serializable per organization through shared advisory lock,
-- no deletion, optimistic revisions and durable replay log. Clinical rights are not implied.
alter table public.collab_org_memberships add column revision bigint not null default 1 check(revision>0);
alter table public.collab_service_memberships add column revision bigint not null default 1 check(revision>0);
create table zscore_private.membership_changes (
 actor_id uuid not null,
 request_id uuid not null,
 organization_id uuid not null,
 target_user uuid not null,
 service_id uuid,
 payload jsonb not null,
 old_state jsonb,
 new_state jsonb not null,
 result_revision bigint not null,
 occurred_at timestamptz not null default now(),
 primary key(actor_id,request_id)
);
alter table zscore_private.membership_changes enable row level security;
create policy membership_changes_no_client on zscore_private.membership_changes for all to authenticated using(false) with check(false);
revoke all on table zscore_private.membership_changes from public,anon,authenticated,service_role;
-- No owner can be removed or demoted by ordinary membership editing.
create function zscore_private.change_org_member(target_org uuid,target_user uuid,new_role text,new_status text,expected_revision bigint,reason text,request_key uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); actor_role text; prior public.collab_org_memberships%rowtype; replay zscore_private.membership_changes%rowtype; payload jsonb; rev bigint;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'mfa_required' using errcode='42501';end if;
 if target_org is null or target_user is null or request_key is null or expected_revision is null or expected_revision<1 or new_role is null or new_role not in ('admin','member') or new_status is null or new_status not in ('active','suspended','revoked') or reason is null or octet_length(reason)>2000 or char_length(trim(reason)) not between 1 and 500 then raise exception 'invalid_member_change' using errcode='22023';end if;
 if actor=target_user or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor_role:=zscore_private.org_role(target_org);
 if coalesce(actor_role,'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 select * into prior from public.collab_org_memberships where organization_id=target_org and user_id=target_user for update;
 if not found or prior.role='owner' or (actor_role='admin' and (prior.role<>'member' or new_role<>'member')) then raise exception 'forbidden' using errcode='42501';end if;
 payload:=jsonb_build_object('kind','org','org',target_org,'user',target_user,'role',new_role,'status',new_status,'expected',expected_revision,'reason',trim(reason));
 select * into replay from zscore_private.membership_changes where actor_id=actor and request_id=request_key;
 if found then
  if replay.payload<>payload then raise exception 'request_conflict' using errcode='23505';end if;
  return replay.result_revision;
 end if;
 if prior.revision<>expected_revision then raise exception 'membership_revision_conflict' using errcode='40001';end if;
 -- Revoked memberships cannot be silently reactivated. Suspension is reversible,
 -- but the underlying service memberships are suspended on loss of org access.
 if prior.status='revoked' and new_status<>'revoked' then raise exception 'revoked_membership_requires_reenrollment' using errcode='42501';end if;
 rev:=prior.revision+1;
 update public.collab_org_memberships set role=new_role,status=new_status,revision=rev where organization_id=target_org and user_id=target_user;
 if new_status<>'active' then
  update public.collab_service_memberships set status=case when new_status='revoked' then 'revoked' else 'suspended' end,revision=revision+1
   where organization_id=target_org and user_id=target_user and status='active';
 end if;
 insert into zscore_private.membership_changes(actor_id,request_id,organization_id,target_user,payload,old_state,new_state,result_revision)
 values(actor,request_key,target_org,target_user,payload,jsonb_build_object('role',prior.role,'status',prior.status,'revision',prior.revision),jsonb_build_object('role',new_role,'status',new_status,'revision',rev),rev);
 return rev;
end$$;
create function zscore_private.change_service_member(target_org uuid,target_service uuid,target_user uuid,new_role text,new_status text,expected_revision bigint,reason text,request_key uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); actor_role text; member public.collab_org_memberships%rowtype; prior public.collab_service_memberships%rowtype; replay zscore_private.membership_changes%rowtype; payload jsonb; rev bigint;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'mfa_required' using errcode='42501';end if;
 if target_org is null or target_service is null or target_user is null or request_key is null or expected_revision is null or expected_revision<0 or new_role is null or new_role not in ('manager','contributor','reader') or new_status is null or new_status not in ('active','suspended','revoked') or reason is null or octet_length(reason)>2000 or char_length(trim(reason)) not between 1 and 500 then raise exception 'invalid_member_change' using errcode='22023';end if;
 if coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor_role:=zscore_private.org_role(target_org);
 select * into member from public.collab_org_memberships where organization_id=target_org and user_id=target_user for update;
 if not found or member.status<>'active' or coalesce(actor_role,'') not in ('owner','admin') or (actor_role='admin' and (member.role<>'member' or actor=target_user)) then raise exception 'forbidden' using errcode='42501';end if;
 if not exists(select 1 from public.collab_services where organization_id=target_org and id=target_service) then raise exception 'forbidden' using errcode='42501';end if;
 payload:=jsonb_build_object('kind','service','org',target_org,'service',target_service,'user',target_user,'role',new_role,'status',new_status,'expected',expected_revision,'reason',trim(reason));
 select * into replay from zscore_private.membership_changes where actor_id=actor and request_id=request_key;
 if found then
  if replay.payload<>payload then raise exception 'request_conflict' using errcode='23505';end if;
  return replay.result_revision;
 end if;
 select * into prior from public.collab_service_memberships where service_id=target_service and user_id=target_user for update;
 if coalesce(prior.revision,0)<>expected_revision then raise exception 'membership_revision_conflict' using errcode='40001';end if;
 if prior.status='revoked' and new_status<>'revoked' then raise exception 'revoked_membership_requires_reenrollment' using errcode='42501';end if;
 if prior.user_id is null and new_status<>'active' then raise exception 'invalid_member_change' using errcode='22023';end if;
 rev:=expected_revision+1;
 insert into public.collab_service_memberships(organization_id,service_id,user_id,role,status,revision) values(target_org,target_service,target_user,new_role,new_status,rev)
 on conflict(service_id,user_id) do update set role=excluded.role,status=excluded.status,revision=excluded.revision;
 insert into zscore_private.membership_changes(actor_id,request_id,organization_id,target_user,service_id,payload,old_state,new_state,result_revision)
 values(actor,request_key,target_org,target_user,target_service,payload,case when prior.user_id is null then null else jsonb_build_object('role',prior.role,'status',prior.status,'revision',prior.revision) end,jsonb_build_object('role',new_role,'status',new_status,'revision',rev),rev);
 return rev;
end$$;
create function public.collab_change_org_member(target_org uuid,target_user uuid,new_role text,new_status text,expected_revision bigint,reason text,request_key uuid) returns bigint language sql security invoker set search_path='' as $$select zscore_private.change_org_member(target_org,target_user,new_role,new_status,expected_revision,reason,request_key)$$;
create function public.collab_change_service_member(target_org uuid,target_service uuid,target_user uuid,new_role text,new_status text,expected_revision bigint,reason text,request_key uuid) returns bigint language sql security invoker set search_path='' as $$select zscore_private.change_service_member(target_org,target_service,target_user,new_role,new_status,expected_revision,reason,request_key)$$;
revoke execute on function zscore_private.change_org_member(uuid,uuid,text,text,bigint,text,uuid),zscore_private.change_service_member(uuid,uuid,uuid,text,text,bigint,text,uuid),public.collab_change_org_member(uuid,uuid,text,text,bigint,text,uuid),public.collab_change_service_member(uuid,uuid,uuid,text,text,bigint,text,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.change_org_member(uuid,uuid,text,text,bigint,text,uuid),zscore_private.change_service_member(uuid,uuid,uuid,text,text,bigint,text,uuid),public.collab_change_org_member(uuid,uuid,text,text,bigint,text,uuid),public.collab_change_service_member(uuid,uuid,uuid,text,text,bigint,text,uuid) to authenticated;
-- Membership listing is scoped, bounded, MFA protected, and returns no email addresses.
create function zscore_private.list_members(target_org uuid,target_service uuid,after_user uuid,page_size integer) returns table(user_id uuid,display_name text,role text,status text,revision bigint)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not zscore_private.session_ok(true) or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 if page_size is null or page_size not between 1 and 100 then raise exception 'invalid_page_size' using errcode='22023';end if;
 if target_service is null then
  return query select m.user_id,p.display_name,m.role,m.status,m.revision from public.collab_org_memberships m left join public.collab_profiles p on p.user_id=m.user_id where m.organization_id=target_org and (after_user is null or m.user_id>after_user) order by m.user_id limit page_size;
 else
  if not exists(select 1 from public.collab_services s where s.organization_id=target_org and s.id=target_service) then raise exception 'forbidden' using errcode='42501';end if;
  return query select m.user_id,p.display_name,m.role,m.status,m.revision from public.collab_service_memberships m left join public.collab_profiles p on p.user_id=m.user_id where m.organization_id=target_org and m.service_id=target_service and (after_user is null or m.user_id>after_user) order by m.user_id limit page_size;
 end if;
end$$;
create function public.collab_list_members(target_org uuid,target_service uuid,after_user uuid,page_size integer) returns table(user_id uuid,display_name text,role text,status text,revision bigint) language sql stable security invoker set search_path='' as $$select * from zscore_private.list_members(target_org,target_service,after_user,page_size)$$;
revoke execute on function zscore_private.list_members(uuid,uuid,uuid,integer),public.collab_list_members(uuid,uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function zscore_private.list_members(uuid,uuid,uuid,integer),public.collab_list_members(uuid,uuid,uuid,integer) to authenticated;
