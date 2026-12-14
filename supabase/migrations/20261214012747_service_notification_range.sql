-- R0.157 additive historical notification search. Existing 30-day read-state retention unchanged.
-- Older events are returned with unknown read status. No clinical data or permissions changed.
begin;
create function zscore_private.service_notification_range(target_org uuid,target_service uuid,from_date date,to_date date,page_size integer,after_kind text,after_object uuid,after_revision bigint)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $page$
declare actor uuid:=auth.uid();today date:=(now() at time zone 'UTC')::date;can_review boolean;filter_unread boolean;cursor_at timestamptz;answer jsonb;
begin
 if actor is null or not zscore_private.session_ok(true) or not zscore_private.clinical_allowed(target_org,target_service,'read_own') then raise exception 'forbidden' using errcode='42501';end if;
 if from_date is null or not isfinite(from_date) or to_date is null or not isfinite(to_date) or from_date>to_date or to_date>today or to_date-from_date>365 or page_size is null or page_size not between 1 and 50
 or not ((after_kind is null and after_object is null and after_revision is null) or (after_kind is not null and after_object is not null and after_revision is not null and after_revision>=1))
 then raise exception 'invalid_input' using errcode='22023';end if;
 if after_kind is not null then
  select e.created_at into cursor_at from zscore_private.own_notification_events(target_org,target_service,actor,from_date,to_date) e where e.kind=after_kind and e.object_id=after_object and e.revision=after_revision;
  if not found then raise exception 'invalid_input' using errcode='22023';end if;
 end if;
 filter_unread:=coalesce((select p.only_unread from zscore_private.service_notification_preferences p where p.account_id=actor and p.organization_id=target_org and p.service_id=target_service),false);
 can_review:=zscore_private.clinical_allowed(target_org,target_service,'review') and zscore_private.clinical_allowed(target_org,target_service,'read_all');
 with addressed as (
  select e.kind,e.object_id,e.revision,e.created_at,case when e.created_at<(today-29)::timestamp then null::boolean else (m.account_id is not null) end as is_read
  from zscore_private.own_notification_events(target_org,target_service,actor,from_date,to_date) e
  left join zscore_private.service_notification_reads m on m.account_id=actor and m.organization_id=target_org and m.service_id=target_service and m.kind=e.kind and m.object_id=e.object_id and m.revision=e.revision
 ), recent as (
  select * from addressed a where (not filter_unread or a.is_read is false)
  and (cursor_at is null or a.created_at<cursor_at or (a.created_at=cursor_at and (a.kind collate pg_catalog."C",a.object_id,a.revision)>(after_kind collate pg_catalog."C",after_object,after_revision)))
  order by a.created_at desc,a.kind collate pg_catalog."C",a.object_id,a.revision limit page_size+1
 ), shown as (
  select * from recent order by created_at desc,kind collate pg_catalog."C",object_id,revision limit page_size
 )
 select jsonb_build_object('organization_id',target_org,'service_id',target_service,'account_id',actor,'from_date',from_date,'to_date',to_date,'read_state_from',today-29,
 'only_unread',filter_unread,'unread_count',(select count(*) from addressed where is_read is false),
 'truncated',(select count(*)>page_size from recent),
 'items',coalesce((select jsonb_agg(jsonb_build_object('kind',kind,'object_id',object_id,'revision',revision,'created_at',created_at,'read',is_read) order by created_at desc,kind collate pg_catalog."C",object_id,revision) from shown),'[]'::jsonb),
 'pending_transfers',case when can_review then (select count(*) from zscore_private.personal_transfer_requests t where t.organization_id=target_org and t.service_id=target_service and t.submitted_by<>actor and not exists(select 1 from zscore_private.personal_transfer_decisions d where d.organization_id=t.organization_id and d.service_id=t.service_id and d.transfer_id=t.id)) else null end,
 'pending_contributions',case when can_review then (select count(*) from zscore_private.shared_contributions c where c.organization_id=target_org and c.service_id=target_service and c.created_by<>actor and c.status='submitted') else null end) into answer;
 return answer;
end$page$;

create function public.collab_service_notification_range(target_org uuid,target_service uuid,from_date date,to_date date,page_size integer,after_kind text,after_object uuid,after_revision bigint)
returns jsonb language sql stable security invoker set search_path='' as $rpc$select zscore_private.service_notification_range(target_org,target_service,from_date,to_date,page_size,after_kind,after_object,after_revision)$rpc$;
revoke execute on function zscore_private.service_notification_range(uuid,uuid,date,date,integer,text,uuid,bigint),public.collab_service_notification_range(uuid,uuid,date,date,integer,text,uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function zscore_private.service_notification_range(uuid,uuid,date,date,integer,text,uuid,bigint),public.collab_service_notification_range(uuid,uuid,date,date,integer,text,uuid,bigint) to authenticated;
commit;
