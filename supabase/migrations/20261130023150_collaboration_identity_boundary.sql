-- Z-Score Niger: collaboration identity boundary, synthetic development only.
-- No clinical tables, frontend credentials, or platform-wide clinical bypass.
create schema zscore_private;
revoke all on schema zscore_private from public, anon, authenticated;
grant usage on schema zscore_private to authenticated;
create table public.collab_profiles (
 user_id uuid primary key references auth.users(id) on delete restrict,
 display_name text not null check (char_length(trim(display_name)) between 1 and 100),
 created_at timestamptz not null default now()
);
create table public.collab_organizations (
 id uuid primary key default gen_random_uuid(),
 name text not null check (char_length(trim(name)) between 1 and 150),
 created_by uuid not null references auth.users(id) on delete restrict,
 request_id uuid not null,
 verification_status text not null default 'unverified' check (verification_status in ('unverified','verified','suspended')),
 created_at timestamptz not null default now(),
 unique(created_by,request_id)
);
create table public.collab_org_memberships (
 organization_id uuid not null references public.collab_organizations(id) on delete restrict,
 user_id uuid not null references auth.users(id) on delete restrict,
 role text not null check(role in ('owner','admin','member')),
 status text not null default 'active' check(status in ('active','suspended','revoked')),
 created_at timestamptz not null default now(),
 primary key(organization_id,user_id)
);
create index collab_org_memberships_user_idx on public.collab_org_memberships(user_id,organization_id);
create table public.collab_services (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.collab_organizations(id) on delete restrict,
 name text not null check(char_length(trim(name)) between 1 and 150),
 created_by uuid not null references auth.users(id) on delete restrict,
 request_id uuid not null,
 created_at timestamptz not null default now(),
 unique(organization_id,id),
 unique(organization_id,created_by,request_id)
);
create index collab_services_creator_idx on public.collab_services(created_by);
create table public.collab_service_memberships (
 organization_id uuid not null,
 service_id uuid not null,
 user_id uuid not null,
 role text not null check(role in ('manager','contributor','reader')),
 status text not null default 'active' check(status in ('active','suspended','revoked')),
 created_at timestamptz not null default now(),
 primary key(service_id,user_id),
 foreign key(organization_id,service_id) references public.collab_services(organization_id,id) on delete restrict,
 foreign key(organization_id,user_id) references public.collab_org_memberships(organization_id,user_id) on delete restrict
);
create index collab_service_memberships_user_idx on public.collab_service_memberships(user_id,organization_id,service_id);
create index collab_service_memberships_org_user_idx on public.collab_service_memberships(organization_id,user_id);
create table zscore_private.audit_events (
 id bigint generated always as identity primary key,
 actor_id uuid not null,
 organization_id uuid not null,
 service_id uuid,
 event_type text not null check(event_type in ('organization_created','service_created')),
 occurred_at timestamptz not null default now()
);
alter table zscore_private.audit_events enable row level security;
revoke all on table zscore_private.audit_events from public,anon,authenticated;
-- Explicit access controls, including on existing default-grant configurations.
alter table public.collab_profiles enable row level security;
alter table public.collab_organizations enable row level security;
alter table public.collab_org_memberships enable row level security;
alter table public.collab_services enable row level security;
alter table public.collab_service_memberships enable row level security;
revoke all on table public.collab_profiles,public.collab_organizations,public.collab_org_memberships,public.collab_services,public.collab_service_memberships from public,anon,authenticated;
grant select on table public.collab_profiles,public.collab_organizations,public.collab_org_memberships,public.collab_services,public.collab_service_memberships to authenticated;
-- Definer helpers are in a non-exposed schema, fixed search_path, no caller-supplied user identity.
create function zscore_private.session_ok(require_mfa boolean default false) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from auth.users u join auth.sessions s on s.user_id=u.id
  where u.id=(select auth.uid()) and s.id::text=(select auth.jwt()->>'session_id')
    and u.email_confirmed_at is not null and not u.is_anonymous and u.deleted_at is null
    and (u.banned_until is null or u.banned_until<=now())
    and (s.not_after is null or s.not_after>now())
    and (not require_mfa or ((select auth.jwt()->>'aal')='aal2' and s.aal::text='aal2'))
 );
$$;
create function zscore_private.org_role(target uuid) returns text
language sql stable security definer set search_path='' as $$
 select m.role from public.collab_org_memberships m join public.collab_organizations o on o.id=m.organization_id
 where m.organization_id=target and m.user_id=(select auth.uid()) and m.status='active'
 and o.verification_status<>'suspended' and (select zscore_private.session_ok(false));
$$;
create function zscore_private.service_role(target_org uuid,target_service uuid) returns text
language sql stable security definer set search_path='' as $$
 select m.role from public.collab_service_memberships m
 where m.organization_id=target_org and m.service_id=target_service and m.user_id=(select auth.uid())
 and m.status='active' and zscore_private.org_role(target_org) is not null;
$$;
create policy collab_profiles_self on public.collab_profiles for select to authenticated
 using(user_id=(select auth.uid()) and (select zscore_private.session_ok(false)));
create policy collab_org_visible on public.collab_organizations for select to authenticated
 using(zscore_private.org_role(id) is not null);
create policy collab_org_membership_self on public.collab_org_memberships for select to authenticated
 using(user_id=(select auth.uid()) and zscore_private.org_role(organization_id) is not null);
create policy collab_service_visible on public.collab_services for select to authenticated
 using(zscore_private.org_role(organization_id) in ('owner','admin') or zscore_private.service_role(organization_id,id) is not null);
create policy collab_service_membership_self on public.collab_service_memberships for select to authenticated
 using(user_id=(select auth.uid()) and zscore_private.service_role(organization_id,service_id) is not null);
-- Bootstrap operations are atomic, idempotent for an unchanged request, and MFA protected.
-- Temporary free-plan development caps: 3 organizations created/account, 20 services/org.
create function zscore_private.create_organization(org_name text,profile_name text,request_key uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); existing public.collab_organizations%rowtype; new_id uuid;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'mfa_required' using errcode='42501'; end if;
 if request_key is null or org_name is null or profile_name is null or char_length(trim(org_name)) not between 1 and 150 or char_length(trim(profile_name)) not between 1 and 100 then raise exception 'invalid_input' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-org:'||actor::text,0));
 select * into existing from public.collab_organizations where created_by=actor and request_id=request_key;
 if found then
  if existing.name<>trim(org_name) or zscore_private.org_role(existing.id) is distinct from 'owner' then raise exception 'request_conflict' using errcode='23505'; end if;
  return existing.id;
 end if;
 if (select count(*) from public.collab_organizations where created_by=actor)>=3 then raise exception 'development_quota_reached' using errcode='54000'; end if;
 insert into public.collab_profiles(user_id,display_name) values(actor,trim(profile_name)) on conflict(user_id) do nothing;
 insert into public.collab_organizations(name,created_by,request_id) values(trim(org_name),actor,request_key) returning id into new_id;
 insert into public.collab_org_memberships(organization_id,user_id,role) values(new_id,actor,'owner');
 insert into zscore_private.audit_events(actor_id,organization_id,event_type) values(actor,new_id,'organization_created');
 return new_id;
end;
$$;
create function zscore_private.create_service(target_org uuid,service_name text,request_key uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); existing public.collab_services%rowtype; new_id uuid;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'mfa_required' using errcode='42501'; end if;
 if target_org is null or service_name is null or request_key is null or char_length(trim(service_name)) not between 1 and 150 then raise exception 'invalid_input' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-service:'||target_org::text,0));
 if coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501'; end if;
 select * into existing from public.collab_services where organization_id=target_org and created_by=actor and request_id=request_key;
 if found then
  if existing.name<>trim(service_name) then raise exception 'request_conflict' using errcode='23505'; end if;
  return existing.id;
 end if;
 if (select count(*) from public.collab_services where organization_id=target_org)>=20 then raise exception 'development_quota_reached' using errcode='54000'; end if;
 insert into public.collab_services(organization_id,name,created_by,request_id) values(target_org,trim(service_name),actor,request_key) returning id into new_id;
 insert into zscore_private.audit_events(actor_id,organization_id,service_id,event_type) values(actor,target_org,new_id,'service_created');
 return new_id;
end;
$$;
-- API facade is invoker-only; privileged implementation remains outside exposed schemas.
create function public.collab_create_organization(org_name text,profile_name text,request_key uuid) returns uuid
language sql security invoker set search_path='' as $$select zscore_private.create_organization(org_name,profile_name,request_key)$$;
create function public.collab_create_service(target_org uuid,service_name text,request_key uuid) returns uuid
language sql security invoker set search_path='' as $$select zscore_private.create_service(target_org,service_name,request_key)$$;
revoke execute on all functions in schema zscore_private from public,anon,authenticated;
grant execute on function zscore_private.session_ok(boolean),zscore_private.org_role(uuid),zscore_private.service_role(uuid,uuid),zscore_private.create_organization(text,text,uuid),zscore_private.create_service(uuid,text,uuid) to authenticated;
revoke execute on function public.collab_create_organization(text,text,uuid),public.collab_create_service(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.collab_create_organization(text,text,uuid),public.collab_create_service(uuid,text,uuid) to authenticated;
