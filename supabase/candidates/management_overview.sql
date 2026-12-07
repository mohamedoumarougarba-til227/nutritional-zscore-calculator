-- H25 management overview. Candidate for local synthetic qualification only.
-- One stable statement for organization-wide authorized counts and page details.
-- No patient-level payload, foreign drafts, or platform-wide clinical access.
begin;
create function zscore_private.organization_management_overview(target_org uuid,from_date date,to_date date,after_id uuid,page_size integer)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $overview$
declare actor uuid:=auth.uid();answer jsonb;
begin
 if actor is null or not zscore_private.session_ok(true) or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or from_date is null or to_date is null or not isfinite(from_date) or not isfinite(to_date) or to_date<=from_date or to_date-from_date>366 or page_size is null or page_size not between 1 and 50 then raise exception 'invalid_input' using errcode='22023';end if;
 with services as materialized (
  select s.id,zscore_private.clinical_allowed(target_org,s.id,'read_all') as allowed from public.collab_services s where s.organization_id=target_org
 ), permitted as materialized (
  select id from services where allowed
 ), visible as materialized (
  select c.id,c.service_id,c.status from zscore_private.shared_contributions c join permitted p on p.id=c.service_id
  where c.organization_id=target_org and c.status<>'draft'
 ), period_events as materialized (
  select e.service_id,e.actor_id,e.action,
   (e.action='submit' and not exists(select 1 from zscore_private.shared_contribution_events prior where prior.organization_id=e.organization_id and prior.service_id=e.service_id and prior.contribution_id=e.contribution_id and prior.action='submit' and prior.revision<e.revision)) as first_submission
  from zscore_private.shared_contribution_events e join visible c on c.id=e.contribution_id and c.service_id=e.service_id
  where e.organization_id=target_org and e.action in ('submit','validate','refuse','request_correction') and e.created_at>=from_date::timestamp and e.created_at<to_date::timestamp
 ), eligible as materialized (
  select distinct s.user_id from public.collab_service_memberships s join permitted p on p.id=s.service_id
  join public.collab_org_memberships m on m.organization_id=s.organization_id and m.user_id=s.user_id and m.status='active'
  join zscore_private.clinical_authorizations c on c.organization_id=s.organization_id and c.service_id=s.service_id and c.user_id=s.user_id and c.org_revision=m.revision and c.service_revision=s.revision and c.contribute and (c.read_own or c.read_all)
  where s.organization_id=target_org and s.status='active' and s.role in ('manager','contributor')
 ), event_counts as (
  select service_id,count(*) filter(where first_submission) as first_submissions,count(*) filter(where action='submit') as submissions,
  count(*) filter(where action='validate') as validations,count(*) filter(where action='refuse') as refusals,count(*) filter(where action='request_correction') as correction_requests
  from period_events group by service_id
 ), workload as (
  select service_id,count(*) as contributions,count(*) filter(where status='submitted') as submitted,count(*) filter(where status='correction') as correction,
  count(*) filter(where status='validated') as validated,count(*) filter(where status='refused') as refused,count(*) filter(where status='archived') as archived from visible group by service_id
 ), lots as (
  select l.service_id,count(*) as lots from zscore_private.shared_lots l join permitted p on p.id=l.service_id where l.organization_id=target_org group by l.service_id
 ), transfers as (
  select t.service_id,count(*) as pending_transfers from zscore_private.personal_transfer_requests t join permitted p on p.id=t.service_id
  -- A read_all holder without review may only see their own transfer requests.
  where t.organization_id=target_org and (t.submitted_by=actor or zscore_private.clinical_allowed(target_org,t.service_id,'review'))
  and not exists(select 1 from zscore_private.personal_transfer_decisions d where d.organization_id=t.organization_id and d.service_id=t.service_id and d.transfer_id=t.id) group by t.service_id
 ), metrics as (
  select p.id as service_id,coalesce(e.first_submissions,0) as first_submissions,coalesce(e.submissions,0) as submissions,coalesce(e.validations,0) as validations,
  coalesce(e.refusals,0) as refusals,coalesce(e.correction_requests,0) as correction_requests,
  coalesce(w.contributions,0) as contributions,coalesce(w.submitted,0) as submitted,coalesce(w.correction,0) as correction,coalesce(w.validated,0) as validated,coalesce(w.refused,0) as refused,coalesce(w.archived,0) as archived,
  coalesce(l.lots,0) as lots,coalesce(t.pending_transfers,0) as pending_transfers
  from permitted p left join event_counts e on e.service_id=p.id left join workload w on w.service_id=p.id left join lots l on l.service_id=p.id left join transfers t on t.service_id=p.id
 ), total as (
  select coalesce(sum(first_submissions),0) as first_submissions,coalesce(sum(submissions),0) as submissions,coalesce(sum(validations),0) as validations,coalesce(sum(refusals),0) as refusals,coalesce(sum(correction_requests),0) as correction_requests,
  coalesce(sum(contributions),0) as contributions,coalesce(sum(submitted),0) as submitted,coalesce(sum(correction),0) as correction,coalesce(sum(validated),0) as validated,coalesce(sum(refused),0) as refused,coalesce(sum(archived),0) as archived,coalesce(sum(lots),0) as lots,coalesce(sum(pending_transfers),0) as pending_transfers from metrics
 ), page as (
  select s.id,case when s.allowed then to_jsonb(m)-'service_id' else null end as metrics from services s left join metrics m on m.service_id=s.id
  where after_id is null or s.id>after_id order by s.id limit page_size
 )
 select jsonb_build_object('organization_id',target_org,'account_id',actor,'from_date',from_date,'to_date',to_date,'timezone','UTC',
  'total_services',(select count(*) from services),'accessible_services',(select count(*) from permitted),
  'active_members',(select count(*) from public.collab_org_memberships m where m.organization_id=target_org and m.status='active'),
  'pending_invitations',(select count(*) from zscore_private.invitations i where i.organization_id=target_org and i.accepted_at is null and i.revoked_at is null and i.expires_at>now()),
  'metrics',case when exists(select 1 from permitted) then (select to_jsonb(t) from total t) else null end,
  'eligible_people',case when exists(select 1 from permitted) then (select count(*) from eligible) else null end,
  'zero_people',case when exists(select 1 from permitted) then (select count(*) from eligible a where not exists(select 1 from period_events e where e.actor_id=a.user_id and e.first_submission)) else null end,
  'rows',coalesce((select jsonb_agg(jsonb_build_object('service',id,'metrics',metrics) order by id) from page),'[]'::jsonb)) into answer;
 return answer;
end$overview$;
-- Platform admin sees operational totals only. No clinical record counts,
-- observation fields, patient identities or per-organization storage breakdown.
create function zscore_private.platform_management_overview()
returns jsonb language plpgsql stable security definer set search_path='' as $platform$
declare actor uuid:=auth.uid();answer jsonb;
begin
 if actor is null or not zscore_private.is_platform_admin() then raise exception 'forbidden' using errcode='42501';end if;
 select jsonb_build_object('account_id',actor,'accounts',(select count(*) from auth.users where deleted_at is null and not is_anonymous),
 'confirmed_accounts',(select count(*) from auth.users where deleted_at is null and not is_anonymous and email_confirmed_at is not null),
 'organizations',(select count(*) from public.collab_organizations),
 'verified',(select count(*) from public.collab_organizations where verification_status='verified'),
 'unverified',(select count(*) from public.collab_organizations where verification_status='unverified'),
 'suspended',(select count(*) from public.collab_organizations where verification_status='suspended'),
 'services',(select count(*) from public.collab_services),
 'pending_invitations',(select count(*) from zscore_private.invitations where accepted_at is null and revoked_at is null and expires_at>now()),
 'quota_overrides',(select count(*) from zscore_private.account_quota_overrides),
 'application_relation_bytes',(select coalesce(sum(pg_total_relation_size(c.oid)),0) from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','m') and (n.nspname='zscore_private' or (n.nspname='public' and left(c.relname,7)='collab_')))) into answer;
 return answer;
end$platform$;
create function public.collab_organization_management_overview(target_org uuid,from_date date,to_date date,after_id uuid,page_size integer)
returns jsonb language sql stable security invoker set search_path='' as $rpc$select zscore_private.organization_management_overview(target_org,from_date,to_date,after_id,page_size)$rpc$;
create function public.collab_platform_management_overview()
returns jsonb language sql stable security invoker set search_path='' as $rpc$select zscore_private.platform_management_overview()$rpc$;
revoke execute on function zscore_private.organization_management_overview(uuid,date,date,uuid,integer),public.collab_organization_management_overview(uuid,date,date,uuid,integer),zscore_private.platform_management_overview(),public.collab_platform_management_overview() from public,anon,authenticated,service_role;
grant execute on function zscore_private.organization_management_overview(uuid,date,date,uuid,integer),public.collab_organization_management_overview(uuid,date,date,uuid,integer),zscore_private.platform_management_overview(),public.collab_platform_management_overview() to authenticated;
commit;
