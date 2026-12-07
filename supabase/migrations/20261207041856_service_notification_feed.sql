-- H26 candidate: isolated local qualification only. No hosted migration yet.
-- Read-only bounded recent feed, using existing authoritative event history.
-- No new clinical record copies, delivery provider, email or background job.
begin;
create function zscore_private.service_notification_feed(target_org uuid,target_service uuid,from_date date,page_size integer)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare actor uuid:=auth.uid();today date:=(now() at time zone 'UTC')::date;can_review boolean;answer jsonb;
begin
 if actor is null or not zscore_private.session_ok(true) or not zscore_private.clinical_allowed(target_org,target_service,'read_own') then raise exception 'forbidden' using errcode='42501';end if;
 if from_date is null or not isfinite(from_date) or from_date>today or today-from_date>29 or page_size is null or page_size not between 1 and 50 then raise exception 'invalid_input' using errcode='22023';end if;
 can_review:=zscore_private.clinical_allowed(target_org,target_service,'review') and zscore_private.clinical_allowed(target_org,target_service,'read_all');
 -- Only decisions addressed to this author. No observation, subject/visit ID,
 -- medical result, reason, other user identity or arbitrary text is returned.
 with own_events as (
  select case e.action when 'request_correction' then 'contribution_correction' when 'validate' then 'contribution_validated' when 'refuse' then 'contribution_refused' else 'contribution_archived' end kind,
    e.contribution_id object_id,e.revision,e.created_at
  from zscore_private.shared_contributions c join zscore_private.shared_contribution_events e on e.organization_id=c.organization_id and e.service_id=c.service_id and e.contribution_id=c.id
  where c.organization_id=target_org and c.service_id=target_service and c.created_by=actor
   and e.action in ('request_correction','validate','refuse','archive') and e.actor_id<>actor and e.created_at>=from_date::timestamp and e.created_at<(today+1)::timestamp
  union all
  select 'transfer_'||d.status,t.id,1::bigint,d.created_at
  from zscore_private.personal_transfer_requests t join zscore_private.personal_transfer_decisions d on d.organization_id=t.organization_id and d.service_id=t.service_id and d.transfer_id=t.id
  where t.organization_id=target_org and t.service_id=target_service and t.submitted_by=actor
   and d.status in ('accepted','partial','refused') and d.created_at>=from_date::timestamp and d.created_at<(today+1)::timestamp
 ), recent as (
  select * from own_events order by created_at desc,kind,object_id,revision limit page_size+1
 ), page as (
  select * from recent order by created_at desc,kind,object_id,revision limit page_size
 )
 select jsonb_build_object('organization_id',target_org,'service_id',target_service,'account_id',actor,'from_date',from_date,
  'truncated',(select count(*)>page_size from recent),
  'items',coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,kind,object_id,revision) from page),'[]'::jsonb),
  'pending_transfers',case when can_review then (select count(*) from zscore_private.personal_transfer_requests t where t.organization_id=target_org and t.service_id=target_service and t.submitted_by<>actor and not exists(select 1 from zscore_private.personal_transfer_decisions d where d.organization_id=t.organization_id and d.service_id=t.service_id and d.transfer_id=t.id)) else null end,
  'pending_contributions',case when can_review then (select count(*) from zscore_private.shared_contributions c where c.organization_id=target_org and c.service_id=target_service and c.created_by<>actor and c.status='submitted') else null end) into answer;
 return answer;
end$$;
create function public.collab_service_notification_feed(target_org uuid,target_service uuid,from_date date,page_size integer)
returns jsonb language sql stable security invoker set search_path='' as $$select zscore_private.service_notification_feed(target_org,target_service,from_date,page_size)$$;
revoke execute on function zscore_private.service_notification_feed(uuid,uuid,date,integer),public.collab_service_notification_feed(uuid,uuid,date,integer) from public,anon,authenticated,service_role;
grant execute on function zscore_private.service_notification_feed(uuid,uuid,date,integer),public.collab_service_notification_feed(uuid,uuid,date,integer) to authenticated;
commit;
