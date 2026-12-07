-- Platform role has no implicit organization or clinical permissions.
create table zscore_private.platform_admins (
 user_id uuid primary key references auth.users(id) on delete restrict,
 active boolean not null default true,
 created_at timestamptz not null default now()
);
alter table zscore_private.platform_admins enable row level security;
create policy platform_admins_no_client on zscore_private.platform_admins for all to authenticated using(false) with check(false);
revoke all on table zscore_private.platform_admins from public,anon,authenticated,service_role;
create function zscore_private.is_platform_admin() returns boolean language sql stable security definer set search_path='' as $$
 select (select zscore_private.session_ok(true)) and exists(select 1 from zscore_private.platform_admins where user_id=(select auth.uid()) and active)
$$;
-- Audit actor identity is captured separately; platform admin may not set own limits.
alter table zscore_private.quota_change_log add column platform_actor_id uuid;
create function zscore_private.platform_set_quota(target uuid,org_limit integer,service_limit integer,expected_revision bigint,reason text,request_key uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); prior zscore_private.quota_change_log%rowtype; v bigint;
begin
 if actor is null or not zscore_private.is_platform_admin() or actor=target then raise exception 'forbidden' using errcode='42501';end if;
 if target is null or request_key is null or reason is null or octet_length(reason)>2000 then raise exception 'invalid_quota_input' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-org:'||target::text,0));
 -- Lock by request ID as well to reject simultaneous collisions across targets.
 perform pg_advisory_xact_lock(hashtextextended('zscore-quota-request:'||request_key::text,0));
 if not zscore_private.is_platform_admin() then raise exception 'forbidden' using errcode='42501';end if;
 select * into prior from zscore_private.quota_change_log where request_id=request_key;
 if found and prior.platform_actor_id is distinct from actor then raise exception 'request_conflict' using errcode='23505';end if;
 if not exists(select 1 from auth.users where id=target and deleted_at is null and not is_anonymous) then raise exception 'invalid_target' using errcode='22023';end if;
 v:=zscore_private.set_account_quota(target,org_limit,service_limit,expected_revision,reason,request_key);
 if prior.request_id is null then update zscore_private.quota_change_log set platform_actor_id=actor where request_id=request_key;end if;
 return v;
end$$;
create function zscore_private.platform_list_accounts(after_user uuid,page_size integer) returns table(user_id uuid,display_name text,organizations_limit integer,services_limit integer,organizations_created bigint,revision bigint)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not zscore_private.is_platform_admin() then raise exception 'forbidden' using errcode='42501';end if;
 if page_size is null or page_size not between 1 and 100 then raise exception 'invalid_page_size' using errcode='22023';end if;
 return query select u.id,p.display_name,coalesce(q.organizations,d.organizations),coalesce(q.services_per_organization,d.services_per_organization),
 (select count(*) from public.collab_organizations o where o.created_by=u.id),coalesce(q.revision,0::bigint)
 from auth.users u cross join zscore_private.quota_defaults d left join public.collab_profiles p on p.user_id=u.id left join zscore_private.account_quota_overrides q on q.user_id=u.id
 where d.singleton and u.deleted_at is null and not u.is_anonymous and (after_user is null or u.id>after_user) order by u.id limit page_size;
end$$;
create function zscore_private.my_quota_summary(target_org uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); creator uuid; result jsonb;
begin
 if actor is null or not zscore_private.session_ok(false) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is not null then
  if coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
  select created_by into creator from public.collab_organizations where id=target_org;
 end if;
 select jsonb_build_object('organizations_limit',coalesce(q.organizations,d.organizations),'organizations_created',(select count(*) from public.collab_organizations where created_by=actor),
 'services_limit',case when target_org is null then coalesce(q.services_per_organization,d.services_per_organization) else coalesce(sq.services_per_organization,d.services_per_organization) end,
 'services_created',case when target_org is null then null else (select count(*) from public.collab_services where organization_id=target_org) end)
 into result from zscore_private.quota_defaults d left join zscore_private.account_quota_overrides q on q.user_id=actor left join zscore_private.account_quota_overrides sq on sq.user_id=creator where d.singleton;
 if result is null then raise exception 'quota_configuration_missing' using errcode='55000';end if;
 return result;
end$$;
create function public.collab_platform_is_admin() returns boolean language sql stable security invoker set search_path='' as $$select zscore_private.is_platform_admin()$$;
create function public.collab_platform_set_quota(target uuid,org_limit integer,service_limit integer,expected_revision bigint,reason text,request_key uuid) returns bigint language sql security invoker set search_path='' as $$select zscore_private.platform_set_quota(target,org_limit,service_limit,expected_revision,reason,request_key)$$;
create function public.collab_platform_list_accounts(after_user uuid,page_size integer) returns table(user_id uuid,display_name text,organizations_limit integer,services_limit integer,organizations_created bigint,revision bigint) language sql stable security invoker set search_path='' as $$select * from zscore_private.platform_list_accounts(after_user,page_size)$$;
create function public.collab_my_quota_summary(target_org uuid default null) returns jsonb language sql stable security invoker set search_path='' as $$select zscore_private.my_quota_summary(target_org)$$;
revoke execute on function zscore_private.is_platform_admin(),zscore_private.platform_set_quota(uuid,integer,integer,bigint,text,uuid),zscore_private.platform_list_accounts(uuid,integer),zscore_private.my_quota_summary(uuid),public.collab_platform_is_admin(),public.collab_platform_set_quota(uuid,integer,integer,bigint,text,uuid),public.collab_platform_list_accounts(uuid,integer),public.collab_my_quota_summary(uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.is_platform_admin(),zscore_private.platform_set_quota(uuid,integer,integer,bigint,text,uuid),zscore_private.platform_list_accounts(uuid,integer),zscore_private.my_quota_summary(uuid),public.collab_platform_is_admin(),public.collab_platform_set_quota(uuid,integer,integer,bigint,text,uuid),public.collab_platform_list_accounts(uuid,integer),public.collab_my_quota_summary(uuid) to authenticated;
