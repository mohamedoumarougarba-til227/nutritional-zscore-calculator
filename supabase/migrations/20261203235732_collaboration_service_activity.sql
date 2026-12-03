-- H25: bounded service activity statistics; no observation payloads.
create index shared_events_activity_period_idx on zscore_private.shared_contribution_events(organization_id,service_id,created_at,actor_id);
create function zscore_private.service_activity(target_org uuid,target_service uuid,from_date date,to_date date,page_offset integer,page_size integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();group_ok boolean;org_role text;service_role text;answer jsonb;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or from_date is null or to_date is null or not isfinite(from_date) or not isfinite(to_date) or to_date<=from_date or to_date-from_date>366 or page_offset is null or page_offset not between 0 and 10000 or page_size is null or page_size not between 1 and 50 then raise exception 'invalid_input' using errcode='22023';end if;
 org_role:=zscore_private.org_role(target_org);
 select s.role into service_role from public.collab_service_memberships s where s.organization_id=target_org and s.service_id=target_service and s.user_id=actor and s.status='active';
 if org_role is null or service_role is null or not zscore_private.clinical_allowed(target_org,target_service,'read_own') then raise exception 'forbidden' using errcode='42501';end if;
 group_ok:=zscore_private.clinical_allowed(target_org,target_service,'read_all') and (org_role in ('owner','admin') or service_role='manager');
 with eligible as (
  select s.user_id,p.display_name
  from public.collab_service_memberships s
  join public.collab_org_memberships m on m.organization_id=s.organization_id and m.user_id=s.user_id and m.status='active'
  join zscore_private.clinical_authorizations c on c.organization_id=s.organization_id and c.service_id=s.service_id and c.user_id=s.user_id and c.org_revision=m.revision and c.service_revision=s.revision and c.contribute and (c.read_own or c.read_all)
  left join public.collab_profiles p on p.user_id=s.user_id
  where s.organization_id=target_org and s.service_id=target_service and s.status='active' and s.role in ('manager','contributor') and (group_ok or s.user_id=actor)
 ), activity as (
  select e.actor_id,
   count(*) filter(where e.action='submit' and not exists(select 1 from zscore_private.shared_contribution_events prior where prior.organization_id=e.organization_id and prior.service_id=e.service_id and prior.contribution_id=e.contribution_id and prior.action='submit' and prior.revision<e.revision)) first_submissions,
   count(*) filter(where e.action='submit') submissions,
   count(*) filter(where e.action='validate') validations,
   count(*) filter(where e.action='refuse') refusals,
   count(*) filter(where e.action='request_correction') correction_requests
  from zscore_private.shared_contribution_events e
  join zscore_private.shared_contributions c on c.organization_id=e.organization_id and c.service_id=e.service_id and c.id=e.contribution_id and c.status<>'draft'
  where e.organization_id=target_org and e.service_id=target_service and e.action in ('submit','validate','refuse','request_correction') and (group_ok or e.actor_id=actor)
   and e.created_at >= (from_date::timestamp at time zone 'UTC') and e.created_at < (to_date::timestamp at time zone 'UTC')
  group by e.actor_id
 ), ranked as (
  select a.user_id,a.display_name,coalesce(b.first_submissions,0) first_submissions,coalesce(b.submissions,0) submissions
  from eligible a left join activity b on b.actor_id=a.user_id
 ), page as (
  select * from ranked order by first_submissions desc,user_id offset page_offset limit page_size
 )
 select jsonb_build_object('scope',case when group_ok then 'service' else 'self' end,'from_date',from_date,'to_date',to_date,'timezone','UTC',
  'eligible',(select count(*) from ranked),'zero',(select count(*) from ranked where first_submissions=0),
  'first_submissions',(select coalesce(sum(first_submissions),0) from activity),'submissions',(select coalesce(sum(submissions),0) from activity),
  'validations',(select coalesce(sum(validations),0) from activity),'refusals',(select coalesce(sum(refusals),0) from activity),
  'correction_requests',(select coalesce(sum(correction_requests),0) from activity),
  'rows',coalesce((select jsonb_agg(to_jsonb(page) order by first_submissions desc,user_id) from page),'[]'::jsonb)) into answer;
 return answer;
end$$;
create function public.collab_service_activity(target_org uuid,target_service uuid,from_date date,to_date date,page_offset integer,page_size integer) returns jsonb
language sql stable security invoker set search_path='' as $$select zscore_private.service_activity(target_org,target_service,from_date,to_date,page_offset,page_size)$$;
revoke execute on function zscore_private.service_activity(uuid,uuid,date,date,integer,integer),public.collab_service_activity(uuid,uuid,date,date,integer,integer) from public,anon,authenticated,service_role;
grant execute on function zscore_private.service_activity(uuid,uuid,date,date,integer,integer),public.collab_service_activity(uuid,uuid,date,date,integer,integer) to authenticated;
