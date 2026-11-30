-- Ownership offers are accepted by the target, not silently assigned.
-- Existing owner becomes admin. Quota creator attribution is intentionally immutable.
create table zscore_private.ownership_offers (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.collab_organizations(id) on delete restrict,
 offered_by uuid not null,
 target_user uuid not null,
 owner_revision bigint not null check(owner_revision>0),
 target_revision bigint not null check(target_revision>0),
 request_id uuid not null,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 accepted_at timestamptz,
 cancelled_at timestamptz,
 unique(offered_by,request_id),
 foreign key(organization_id,offered_by) references public.collab_org_memberships(organization_id,user_id) on delete restrict,
 foreign key(organization_id,target_user) references public.collab_org_memberships(organization_id,user_id) on delete restrict,
 check(offered_by<>target_user),
 check(expires_at>created_at),
 check(not(accepted_at is not null and cancelled_at is not null))
);
create index ownership_offers_org_from_idx on zscore_private.ownership_offers(organization_id,offered_by);
create index ownership_offers_org_to_idx on zscore_private.ownership_offers(organization_id,target_user);
create index ownership_offers_target_idx on zscore_private.ownership_offers(target_user,created_at desc,id);
alter table zscore_private.ownership_offers enable row level security;
create policy ownership_offers_no_client on zscore_private.ownership_offers for all to authenticated using(false) with check(false);
revoke all on table zscore_private.ownership_offers from public,anon,authenticated,service_role;
-- One owner per organization. No ordinary client DML, and transfer operates in one transaction.
create unique index collab_org_one_owner_idx on public.collab_org_memberships(organization_id) where role='owner';
create function zscore_private.offer_ownership(target_org uuid,target_user uuid,owner_revision bigint,target_revision bigint,request_key uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); prior zscore_private.ownership_offers%rowtype; a public.collab_org_memberships%rowtype; b public.collab_org_memberships%rowtype; new_id uuid;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'mfa_required' using errcode='42501';end if;
 if target_org is null or target_user is null or target_user=actor or request_key is null or owner_revision is null or target_revision is null or owner_revision<1 or target_revision<1 then raise exception 'invalid_ownership_offer' using errcode='22023';end if;
 if zscore_private.org_role(target_org) is distinct from 'owner' then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 if zscore_private.org_role(target_org) is distinct from 'owner' then raise exception 'forbidden' using errcode='42501';end if;
 select * into prior from zscore_private.ownership_offers where offered_by=actor and request_id=request_key;
 if found then
  if prior.organization_id<>target_org or prior.target_user<>target_user or prior.owner_revision<>owner_revision or prior.target_revision<>target_revision then raise exception 'request_conflict' using errcode='23505';end if;
  return prior.id;
 end if;
 select * into a from public.collab_org_memberships where organization_id=target_org and user_id=actor;
 select * into b from public.collab_org_memberships where organization_id=target_org and user_id=target_user;
 if b.user_id is null or b.status<>'active' or b.role<>'admin' then raise exception 'active_admin_required' using errcode='42501';end if;
 if a.revision<>owner_revision or b.revision<>target_revision then raise exception 'membership_revision_conflict' using errcode='40001';end if;
 if exists(select 1 from zscore_private.ownership_offers f where f.organization_id=target_org and f.accepted_at is null and f.cancelled_at is null and f.expires_at>now()) then raise exception 'ownership_offer_pending' using errcode='23505';end if;
 if (select count(*) from zscore_private.ownership_offers f where f.organization_id=target_org and f.created_at>now()-interval '1 hour')>=5 then raise exception 'ownership_offer_rate_limit' using errcode='54000';end if;
 insert into zscore_private.ownership_offers(organization_id,offered_by,target_user,owner_revision,target_revision,request_id,expires_at) values(target_org,actor,target_user,owner_revision,target_revision,request_key,now()+interval '48 hours') returning id into new_id;
 return new_id;
end$$;
create function zscore_private.resolve_ownership(offer_id uuid,decision text) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); item zscore_private.ownership_offers%rowtype; a public.collab_org_memberships%rowtype; b public.collab_org_memberships%rowtype; target_org uuid;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'mfa_required' using errcode='42501';end if;
 if offer_id is null or decision is null or decision not in ('accept','cancel') then raise exception 'invalid_ownership_decision' using errcode='22023';end if;
 select organization_id into target_org from zscore_private.ownership_offers where id=offer_id and (offered_by=actor or target_user=actor);
 if target_org is null then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 select * into item from zscore_private.ownership_offers where id=offer_id for update;
 if decision='cancel' then
  if item.accepted_at is not null or zscore_private.org_role(target_org) is null then raise exception 'forbidden' using errcode='42501';end if;
  if item.cancelled_at is null then update zscore_private.ownership_offers set cancelled_at=now() where id=offer_id;end if;
  return target_org;
 end if;
 if actor<>item.target_user then raise exception 'forbidden' using errcode='42501';end if;
 if item.accepted_at is not null then
  if zscore_private.org_role(target_org) is distinct from 'owner' then raise exception 'forbidden' using errcode='42501';end if;
  return target_org;
 end if;
 if item.cancelled_at is not null or item.expires_at<=now() or zscore_private.org_role(target_org) is distinct from 'admin' then raise exception 'invalid_or_expired_offer' using errcode='42501';end if;
 select * into a from public.collab_org_memberships where organization_id=target_org and user_id=item.offered_by for update;
 select * into b from public.collab_org_memberships where organization_id=target_org and user_id=actor for update;
 if a.role<>'owner' or a.status<>'active' or b.role<>'admin' or b.status<>'active' or a.revision<>item.owner_revision or b.revision<>item.target_revision then raise exception 'membership_revision_conflict' using errcode='40001';end if;
 -- Demotion followed by promotion in same transaction; unique owner index prevents two owners.
 update public.collab_org_memberships set role='admin',revision=revision+1 where organization_id=target_org and user_id=item.offered_by;
 update public.collab_org_memberships set role='owner',revision=revision+1 where organization_id=target_org and user_id=actor;
 update zscore_private.ownership_offers set accepted_at=now() where id=offer_id;
 return target_org;
end$$;
create function zscore_private.list_ownership_offers(target_org uuid,page_size integer) returns table(id uuid,organization_id uuid,offered_by uuid,target_user uuid,expires_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not zscore_private.session_ok(true) or zscore_private.org_role(target_org) is null then raise exception 'forbidden' using errcode='42501';end if;
 if page_size is null or page_size not between 1 and 50 then raise exception 'invalid_page_size' using errcode='22023';end if;
 return query select f.id,f.organization_id,f.offered_by,f.target_user,f.expires_at from zscore_private.ownership_offers f where f.organization_id=target_org and (f.offered_by=auth.uid() or f.target_user=auth.uid()) and f.accepted_at is null and f.cancelled_at is null and f.expires_at>now() order by f.created_at desc,f.id limit page_size;
end$$;
create function public.collab_offer_ownership(target_org uuid,target_user uuid,owner_revision bigint,target_revision bigint,request_key uuid) returns uuid language sql security invoker set search_path='' as $$select zscore_private.offer_ownership(target_org,target_user,owner_revision,target_revision,request_key)$$;
create function public.collab_resolve_ownership(offer_id uuid,decision text) returns uuid language sql security invoker set search_path='' as $$select zscore_private.resolve_ownership(offer_id,decision)$$;
create function public.collab_list_ownership_offers(target_org uuid,page_size integer) returns table(id uuid,organization_id uuid,offered_by uuid,target_user uuid,expires_at timestamptz) language sql stable security invoker set search_path='' as $$select * from zscore_private.list_ownership_offers(target_org,page_size)$$;
revoke execute on function zscore_private.offer_ownership(uuid,uuid,bigint,bigint,uuid),zscore_private.resolve_ownership(uuid,text),zscore_private.list_ownership_offers(uuid,integer),public.collab_offer_ownership(uuid,uuid,bigint,bigint,uuid),public.collab_resolve_ownership(uuid,text),public.collab_list_ownership_offers(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function zscore_private.offer_ownership(uuid,uuid,bigint,bigint,uuid),zscore_private.resolve_ownership(uuid,text),zscore_private.list_ownership_offers(uuid,integer),public.collab_offer_ownership(uuid,uuid,bigint,bigint,uuid),public.collab_resolve_ownership(uuid,text),public.collab_list_ownership_offers(uuid,integer) to authenticated;
