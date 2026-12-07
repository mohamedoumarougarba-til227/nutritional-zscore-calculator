-- Additive candidate; never replaces qualified R0.56 management overview.
-- Only aggregate event counts, no observations/subject identifiers/clinical rows.
begin;
create function zscore_private.service_activity_detail(target_org uuid,target_service uuid,from_date date,to_date date,target_lot uuid,target_member uuid,current_status text,event_action text)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $detail$
declare actor uuid:=auth.uid(); org_role text; svc_role text; group_ok boolean; answer jsonb;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or from_date is null or to_date is null or not isfinite(from_date) or not isfinite(to_date) or to_date<=from_date or to_date-from_date>366 or (current_status is not null and current_status not in ('submitted','correction','validated','refused','archived')) or (event_action is not null and event_action not in ('submit','validate','refuse','request_correction')) then raise exception 'invalid_input' using errcode='22023';end if;
 org_role:=zscore_private.org_role(target_org);
 select s.role into svc_role from public.collab_service_memberships s where s.organization_id=target_org and s.service_id=target_service and s.user_id=actor and s.status='active';
 if org_role is null or svc_role is null or not zscore_private.clinical_allowed(target_org,target_service,'read_own') then raise exception 'forbidden' using errcode='42501';end if;
 group_ok:=zscore_private.clinical_allowed(target_org,target_service,'read_all') and (org_role in ('owner','admin') or svc_role='manager');
 if not group_ok and target_member is not null and target_member<>actor then raise exception 'forbidden' using errcode='42501';end if;
 with selected as materialized (
  select (e.created_at at time zone 'UTC')::date as day,e.action,
   (e.action='submit' and not exists(select 1 from zscore_private.shared_contribution_events prior where prior.organization_id=e.organization_id and prior.service_id=e.service_id and prior.contribution_id=e.contribution_id and prior.action='submit' and prior.revision<e.revision)) as first_submission
  from zscore_private.shared_contribution_events e
  join zscore_private.shared_contributions c on c.organization_id=e.organization_id and c.service_id=e.service_id and c.id=e.contribution_id
  where e.organization_id=target_org and e.service_id=target_service
   and c.status<>'draft' and (target_lot is null or c.lot_id=target_lot)
   and (current_status is null or c.status=current_status)
   and (group_ok or e.actor_id=actor) and (target_member is null or e.actor_id=target_member)
   and e.action in ('submit','validate','refuse','request_correction') and (event_action is null or e.action=event_action)
   and e.created_at>=from_date::timestamp and e.created_at<to_date::timestamp
 ), agg as (
  select day,count(*) filter(where first_submission) first_submissions,count(*) filter(where action='submit') submissions,
    count(*) filter(where action='validate') validations,count(*) filter(where action='refuse') refusals,count(*) filter(where action='request_correction') correction_requests
  from selected group by day
 ), daily as (
  select (from_date+n)::date as day,coalesce(a.first_submissions,0) first_submissions,coalesce(a.submissions,0) submissions,coalesce(a.validations,0) validations,coalesce(a.refusals,0) refusals,coalesce(a.correction_requests,0) correction_requests
  from generate_series(0,to_date-from_date-1) n left join agg a on a.day=from_date+n
 ), total as (
  select sum(first_submissions)::bigint first_submissions,sum(submissions)::bigint submissions,sum(validations)::bigint validations,sum(refusals)::bigint refusals,sum(correction_requests)::bigint correction_requests from daily
 )
 select jsonb_build_object('organization_id',target_org,'service_id',target_service,'account_id',actor,'scope',case when group_ok then 'service' else 'self' end,'from_date',from_date,'to_date',to_date,'timezone','UTC','target_lot',target_lot,'target_member',target_member,'current_status',current_status,'event_action',event_action,'metrics',(select to_jsonb(t) from total t),'days',(select jsonb_agg(to_jsonb(d) order by d.day) from daily d)) into answer;
 return answer;
end$detail$;
create function public.collab_service_activity_detail(target_org uuid,target_service uuid,from_date date,to_date date,target_lot uuid,target_member uuid,current_status text,event_action text)
returns jsonb language sql stable security invoker set search_path='' as $rpc$select zscore_private.service_activity_detail(target_org,target_service,from_date,to_date,target_lot,target_member,current_status,event_action)$rpc$;
revoke execute on function zscore_private.service_activity_detail(uuid,uuid,date,date,uuid,uuid,text,text),public.collab_service_activity_detail(uuid,uuid,date,date,uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function zscore_private.service_activity_detail(uuid,uuid,date,date,uuid,uuid,text,text),public.collab_service_activity_detail(uuid,uuid,date,date,uuid,uuid,text,text) to authenticated;
commit;
