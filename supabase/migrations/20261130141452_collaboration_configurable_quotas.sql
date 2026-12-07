-- Configurable, private limits. Counts include suspended organizations/services.
-- Services inherit the quota of the immutable creator account, not the acting admin.
create table zscore_private.quota_defaults (
 singleton boolean primary key default true check(singleton),
 organizations integer not null check(organizations between 1 and 10000),
 services_per_organization integer not null check(services_per_organization between 1 and 10000)
);
insert into zscore_private.quota_defaults(singleton,organizations,services_per_organization) values(true,1,7);
create table zscore_private.account_quota_overrides (
 user_id uuid primary key references auth.users(id) on delete restrict,
 organizations integer check(organizations between 1 and 10000),
 services_per_organization integer check(services_per_organization between 1 and 10000),
 revision bigint not null default 1 check(revision>0),
 updated_at timestamptz not null default now()
);
create table zscore_private.quota_change_log (
 id bigint generated always as identity primary key,
 user_id uuid not null,
 operator_role text not null,
 reason text not null check(char_length(trim(reason)) between 1 and 500),
 old_limits jsonb,
 new_limits jsonb not null,
 revision bigint not null,
 request_id uuid not null unique,
 occurred_at timestamptz not null default now()
);
alter table zscore_private.quota_defaults enable row level security;
alter table zscore_private.account_quota_overrides enable row level security;
alter table zscore_private.quota_change_log enable row level security;
create policy quota_defaults_no_client on zscore_private.quota_defaults for all to authenticated using(false) with check(false);
create policy quota_overrides_no_client on zscore_private.account_quota_overrides for all to authenticated using(false) with check(false);
create policy quota_log_no_client on zscore_private.quota_change_log for all to authenticated using(false) with check(false);
revoke all on table zscore_private.quota_defaults,zscore_private.account_quota_overrides,zscore_private.quota_change_log from public,anon,authenticated,service_role;
create function zscore_private.account_limit(target uuid,kind text) returns integer
language plpgsql volatile security invoker set search_path='' as $$
declare result integer;
begin
 if kind not in ('organizations','services') or target is null or kind is null then raise exception 'invalid_quota_scope' using errcode='22023';end if;
 select case when kind='organizations' then coalesce(o.organizations,d.organizations) else coalesce(o.services_per_organization,d.services_per_organization) end into result
 from zscore_private.quota_defaults d left join zscore_private.account_quota_overrides o on o.user_id=target where d.singleton for share of d;
 if result is null then raise exception 'quota_configuration_missing' using errcode='55000';end if;
 return result;
end$$;
-- No API grant: operational maintenance by database administrator only until the platform admin UI is implemented.
-- Null field restores default; expected_revision 0 means no prior override. Replays do not mutate twice.
create function zscore_private.set_account_quota(target uuid,org_limit integer,service_limit integer,expected_revision bigint,reason text,request_key uuid) returns bigint
language plpgsql security invoker set search_path='' as $$
declare prior zscore_private.account_quota_overrides%rowtype; replay zscore_private.quota_change_log%rowtype; next_revision bigint; payload jsonb;
begin
 if current_user<>'postgres' then raise exception 'forbidden' using errcode='42501';end if;
 if target is null or request_key is null or expected_revision is null or expected_revision<0 or reason is null or char_length(trim(reason)) not between 1 and 500 or (org_limit is not null and org_limit not between 1 and 10000) or (service_limit is not null and service_limit not between 1 and 10000) then raise exception 'invalid_quota_input' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-org:'||target::text,0));
 payload:=jsonb_build_object('organizations',org_limit,'services_per_organization',service_limit);
 select * into replay from zscore_private.quota_change_log where request_id=request_key;
 if found then
  if replay.user_id<>target or replay.new_limits<>payload or replay.reason<>trim(reason) or replay.revision<>expected_revision+1 then raise exception 'request_conflict' using errcode='23505';end if;
  return replay.revision;
 end if;
 select * into prior from zscore_private.account_quota_overrides where user_id=target;
 if coalesce(prior.revision,0)<>expected_revision then raise exception 'quota_revision_conflict' using errcode='40001';end if;
 next_revision:=expected_revision+1;
 insert into zscore_private.account_quota_overrides(user_id,organizations,services_per_organization,revision) values(target,org_limit,service_limit,next_revision)
 on conflict(user_id) do update set organizations=excluded.organizations,services_per_organization=excluded.services_per_organization,revision=excluded.revision,updated_at=now();
 insert into zscore_private.quota_change_log(user_id,operator_role,reason,old_limits,new_limits,revision,request_id) values(target,current_user,trim(reason),case when prior.user_id is null then null else jsonb_build_object('organizations',prior.organizations,'services_per_organization',prior.services_per_organization) end,payload,next_revision,request_key);
 return next_revision;
end$$;
revoke execute on function zscore_private.account_limit(uuid,text),zscore_private.set_account_quota(uuid,integer,integer,bigint,text,uuid) from public,anon,authenticated,service_role;
create or replace function zscore_private.create_organization(org_name text,profile_name text,request_key uuid) returns uuid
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
 if (select count(*) from public.collab_organizations where created_by=actor) >= zscore_private.account_limit(actor,'organizations') then raise exception 'organization_quota_reached' using errcode='54000'; end if;
 insert into public.collab_profiles(user_id,display_name) values(actor,trim(profile_name)) on conflict(user_id) do nothing;
 insert into public.collab_organizations(name,created_by,request_id) values(trim(org_name),actor,request_key) returning id into new_id;
 insert into public.collab_org_memberships(organization_id,user_id,role) values(new_id,actor,'owner');
 insert into zscore_private.audit_events(actor_id,organization_id,event_type) values(actor,new_id,'organization_created');
 return new_id;
end;
$$;

create or replace function zscore_private.create_service(target_org uuid,service_name text,request_key uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); existing public.collab_services%rowtype; new_id uuid; quota_owner uuid;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'mfa_required' using errcode='42501'; end if;
 if target_org is null or service_name is null or request_key is null or char_length(trim(service_name)) not between 1 and 150 then raise exception 'invalid_input' using errcode='22023'; end if;
 if coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501'; end if;
 select created_by into quota_owner from public.collab_organizations where id=target_org;
 if quota_owner is null then raise exception 'forbidden' using errcode='42501';end if;
 -- Shared account lock serializes quota updates and creations; consistent lock order.
 perform pg_advisory_xact_lock(hashtextextended('zscore-org:'||quota_owner::text,0));
 perform pg_advisory_xact_lock(hashtextextended('zscore-service:'||target_org::text,0));
 if coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501'; end if;
 select * into existing from public.collab_services where organization_id=target_org and created_by=actor and request_id=request_key;
 if found then
  if existing.name<>trim(service_name) then raise exception 'request_conflict' using errcode='23505'; end if;
  return existing.id;
 end if;
 if (select count(*) from public.collab_services where organization_id=target_org) >= zscore_private.account_limit(quota_owner,'services') then raise exception 'service_quota_reached' using errcode='54000'; end if;
 insert into public.collab_services(organization_id,name,created_by,request_id) values(target_org,trim(service_name),actor,request_key) returning id into new_id;
 insert into zscore_private.audit_events(actor_id,organization_id,service_id,event_type) values(actor,target_org,new_id,'service_created');
 return new_id;
end;
$$;

-- Existing RPC grants retained; explicit denial for public/anonymous.
revoke execute on function zscore_private.create_organization(text,text,uuid),zscore_private.create_service(uuid,text,uuid) from public,anon;
