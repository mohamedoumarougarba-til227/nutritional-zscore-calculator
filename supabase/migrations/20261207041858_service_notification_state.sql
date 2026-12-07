-- H26 extension: candidate for isolated PostgreSQL qualification only.
-- Install after service_notification_feed.sql and the lot-bound transition candidate.
-- Read state is account-specific metadata, never a copy of a clinical record.
begin;
create table zscore_private.service_notification_reads(
 account_id uuid not null references auth.users(id) on delete cascade,
 organization_id uuid not null,service_id uuid not null,kind text not null,
 object_id uuid not null,revision bigint not null check(revision>=1),event_at timestamptz not null,read_at timestamptz not null default clock_timestamp(),
 primary key(account_id,organization_id,service_id,kind,object_id,revision),
 foreign key(organization_id,service_id) references public.collab_services(organization_id,id) on delete restrict,
 check(kind in ('contribution_correction','contribution_validated','contribution_refused','contribution_archived','transfer_accepted','transfer_partial','transfer_refused'))
);
create index notification_reads_retention_idx on zscore_private.service_notification_reads(account_id,organization_id,service_id,event_at);
create table zscore_private.service_notification_preferences(
 account_id uuid not null references auth.users(id) on delete cascade,
 organization_id uuid not null,service_id uuid not null,only_unread boolean not null default false,
 primary key(account_id,organization_id,service_id),
 foreign key(organization_id,service_id) references public.collab_services(organization_id,id) on delete restrict
);
alter table zscore_private.service_notification_reads enable row level security;
alter table zscore_private.service_notification_preferences enable row level security;
create policy notification_reads_no_client on zscore_private.service_notification_reads for all to authenticated using(false) with check(false);
create policy notification_preferences_no_client on zscore_private.service_notification_preferences for all to authenticated using(false) with check(false);
revoke all on table zscore_private.service_notification_reads,zscore_private.service_notification_preferences from public,anon,authenticated,service_role;
-- The helper has no client EXECUTE grant. Its only callers authorize current actor first.
create function zscore_private.own_notification_events(target_org uuid,target_service uuid,actor uuid,first_day date,last_day date)
returns table(kind text,object_id uuid,revision bigint,created_at timestamptz)
language sql stable security invoker set search_path='' set timezone='UTC' as $events$
 select case e.action when 'request_correction' then 'contribution_correction' when 'validate' then 'contribution_validated' when 'refuse' then 'contribution_refused' else 'contribution_archived' end,
 e.contribution_id,e.revision,e.created_at
 from zscore_private.shared_contributions c join zscore_private.shared_contribution_events e on e.organization_id=c.organization_id and e.service_id=c.service_id and e.contribution_id=c.id
 where c.organization_id=target_org and c.service_id=target_service and c.created_by=actor
 and e.action in ('request_correction','validate','refuse','archive') and e.actor_id<>actor and e.created_at>=first_day::timestamp and e.created_at<(last_day+1)::timestamp
 union all
 select 'transfer_'||d.status,t.id,1::bigint,d.created_at
 from zscore_private.personal_transfer_requests t join zscore_private.personal_transfer_decisions d on d.organization_id=t.organization_id and d.service_id=t.service_id and d.transfer_id=t.id
 where t.organization_id=target_org and t.service_id=target_service and t.submitted_by=actor
 and d.status in ('accepted','partial','refused') and d.created_at>=first_day::timestamp and d.created_at<(last_day+1)::timestamp
$events$;
revoke execute on function zscore_private.own_notification_events(uuid,uuid,uuid,date,date) from public,anon,authenticated,service_role;
create function zscore_private.service_notification_page(target_org uuid,target_service uuid,from_date date,page_size integer,after_kind text,after_object uuid,after_revision bigint)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $page$
declare actor uuid:=auth.uid();today date:=(now() at time zone 'UTC')::date;can_review boolean;filter_unread boolean;cursor_at timestamptz;answer jsonb;
begin
 if actor is null or not zscore_private.session_ok(true) or not zscore_private.clinical_allowed(target_org,target_service,'read_own') then raise exception 'forbidden' using errcode='42501';end if;
 if from_date is null or not isfinite(from_date) or from_date>today or today-from_date>29 or page_size is null or page_size not between 1 and 50
 or not ((after_kind is null and after_object is null and after_revision is null) or (after_kind is not null and after_object is not null and after_revision is not null and after_revision>=1))
 then raise exception 'invalid_input' using errcode='22023';end if;
 if after_kind is not null then
  select e.created_at into cursor_at from zscore_private.own_notification_events(target_org,target_service,actor,from_date,today) e where e.kind=after_kind and e.object_id=after_object and e.revision=after_revision;
  if not found then raise exception 'invalid_input' using errcode='22023';end if;
 end if;
 filter_unread:=coalesce((select p.only_unread from zscore_private.service_notification_preferences p where p.account_id=actor and p.organization_id=target_org and p.service_id=target_service),false);
 can_review:=zscore_private.clinical_allowed(target_org,target_service,'review') and zscore_private.clinical_allowed(target_org,target_service,'read_all');
 with addressed as (
  select e.kind,e.object_id,e.revision,e.created_at,(m.account_id is not null) as is_read
  from zscore_private.own_notification_events(target_org,target_service,actor,from_date,today) e
  left join zscore_private.service_notification_reads m on m.account_id=actor and m.organization_id=target_org and m.service_id=target_service and m.kind=e.kind and m.object_id=e.object_id and m.revision=e.revision
 ), recent as (
  select * from addressed a where (not filter_unread or not a.is_read)
  and (cursor_at is null or a.created_at<cursor_at or (a.created_at=cursor_at and (a.kind collate pg_catalog."C",a.object_id,a.revision)>(after_kind collate pg_catalog."C",after_object,after_revision)))
  order by a.created_at desc,a.kind collate pg_catalog."C",a.object_id,a.revision limit page_size+1
 ), shown as (
  select * from recent order by created_at desc,kind collate pg_catalog."C",object_id,revision limit page_size
 )
 select jsonb_build_object('organization_id',target_org,'service_id',target_service,'account_id',actor,'from_date',from_date,
 'only_unread',filter_unread,'unread_count',(select count(*) from addressed where not is_read),
 'truncated',(select count(*)>page_size from recent),
 'items',coalesce((select jsonb_agg(jsonb_build_object('kind',kind,'object_id',object_id,'revision',revision,'created_at',created_at,'read',is_read) order by created_at desc,kind collate pg_catalog."C",object_id,revision) from shown),'[]'::jsonb),
 'pending_transfers',case when can_review then (select count(*) from zscore_private.personal_transfer_requests t where t.organization_id=target_org and t.service_id=target_service and t.submitted_by<>actor and not exists(select 1 from zscore_private.personal_transfer_decisions d where d.organization_id=t.organization_id and d.service_id=t.service_id and d.transfer_id=t.id)) else null end,
 'pending_contributions',case when can_review then (select count(*) from zscore_private.shared_contributions c where c.organization_id=target_org and c.service_id=target_service and c.created_by<>actor and c.status='submitted') else null end) into answer;
 return answer;
end$page$;
create function zscore_private.set_service_notification_read(target_org uuid,target_service uuid,event_kind text,event_object uuid,event_revision bigint,mark_read boolean)
returns boolean language plpgsql security definer set search_path='' set timezone='UTC' as $mark$
declare actor uuid:=auth.uid();today date:=(now() at time zone 'UTC')::date;stamp timestamptz;
begin
 if actor is null or not zscore_private.session_ok(true) or not zscore_private.clinical_allowed(target_org,target_service,'read_own') then raise exception 'forbidden' using errcode='42501';end if;
 if event_kind is null or event_object is null or event_revision is null or event_revision<1 or mark_read is null then raise exception 'invalid_input' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 if not zscore_private.clinical_allowed(target_org,target_service,'read_own') then raise exception 'forbidden' using errcode='42501';end if;
 select e.created_at into stamp from zscore_private.own_notification_events(target_org,target_service,actor,today-29,today) e where e.kind=event_kind and e.object_id=event_object and e.revision=event_revision;
 if not found then raise exception 'forbidden' using errcode='42501';end if;
 if mark_read then
  insert into zscore_private.service_notification_reads(account_id,organization_id,service_id,kind,object_id,revision,event_at)
  values(actor,target_org,target_service,event_kind,event_object,event_revision,stamp) on conflict do nothing;
 else
  delete from zscore_private.service_notification_reads m where m.account_id=actor and m.organization_id=target_org and m.service_id=target_service and m.kind=event_kind and m.object_id=event_object and m.revision=event_revision;
 end if;
 -- Bounded opportunistic cleanup of this actor's obsolete read metadata only.
 delete from zscore_private.service_notification_reads m where m.ctid in (
  select old.ctid from zscore_private.service_notification_reads old where old.account_id=actor and old.organization_id=target_org and old.service_id=target_service and old.event_at<(today-29)::timestamp order by old.event_at limit 128
 );
 return mark_read;
end$mark$;
create function zscore_private.set_service_notification_preference(target_org uuid,target_service uuid,only_unread boolean)
returns boolean language plpgsql security definer set search_path='' as $pref$
declare actor uuid:=auth.uid();
begin
 if actor is null or not zscore_private.session_ok(true) or not zscore_private.clinical_allowed(target_org,target_service,'read_own') then raise exception 'forbidden' using errcode='42501';end if;
 if only_unread is null then raise exception 'invalid_input' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 if not zscore_private.clinical_allowed(target_org,target_service,'read_own') then raise exception 'forbidden' using errcode='42501';end if;
 insert into zscore_private.service_notification_preferences(account_id,organization_id,service_id,only_unread)
 values(actor,target_org,target_service,only_unread) on conflict(account_id,organization_id,service_id) do update set only_unread=excluded.only_unread;
 return only_unread;
end$pref$;
-- The count is identity-bound, independent of clinical access and token acceptance.
create function zscore_private.my_pending_invitation_count()
returns bigint language plpgsql stable security definer set search_path='' as $invite$
declare actor uuid:=auth.uid();verified_address text;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 select lower(trim(u.email)) into verified_address from auth.users u where u.id=actor and u.email_confirmed_at is not null and coalesce(u.email_change,'')='';
 if verified_address is null then raise exception 'forbidden' using errcode='42501';end if;
 return (select count(*) from zscore_private.invitations i where i.email=verified_address and i.accepted_at is null and i.revoked_at is null and i.expires_at>now());
end$invite$;
create function public.collab_service_notification_page(target_org uuid,target_service uuid,from_date date,page_size integer,after_kind text,after_object uuid,after_revision bigint)
returns jsonb language sql stable security invoker set search_path='' as $rpc$select zscore_private.service_notification_page(target_org,target_service,from_date,page_size,after_kind,after_object,after_revision)$rpc$;
create function public.collab_set_service_notification_read(target_org uuid,target_service uuid,event_kind text,event_object uuid,event_revision bigint,mark_read boolean)
returns boolean language sql security invoker set search_path='' as $rpc$select zscore_private.set_service_notification_read(target_org,target_service,event_kind,event_object,event_revision,mark_read)$rpc$;
create function public.collab_set_service_notification_preference(target_org uuid,target_service uuid,only_unread boolean)
returns boolean language sql security invoker set search_path='' as $rpc$select zscore_private.set_service_notification_preference(target_org,target_service,only_unread)$rpc$;
create function public.collab_my_pending_invitation_count()
returns bigint language sql stable security invoker set search_path='' as $rpc$select zscore_private.my_pending_invitation_count()$rpc$;
revoke execute on function zscore_private.service_notification_page(uuid,uuid,date,integer,text,uuid,bigint),zscore_private.set_service_notification_read(uuid,uuid,text,uuid,bigint,boolean),zscore_private.set_service_notification_preference(uuid,uuid,boolean),zscore_private.my_pending_invitation_count(),public.collab_service_notification_page(uuid,uuid,date,integer,text,uuid,bigint),public.collab_set_service_notification_read(uuid,uuid,text,uuid,bigint,boolean),public.collab_set_service_notification_preference(uuid,uuid,boolean),public.collab_my_pending_invitation_count() from public,anon,authenticated,service_role;
grant execute on function zscore_private.service_notification_page(uuid,uuid,date,integer,text,uuid,bigint),zscore_private.set_service_notification_read(uuid,uuid,text,uuid,bigint,boolean),zscore_private.set_service_notification_preference(uuid,uuid,boolean),zscore_private.my_pending_invitation_count(),public.collab_service_notification_page(uuid,uuid,date,integer,text,uuid,bigint),public.collab_set_service_notification_read(uuid,uuid,text,uuid,bigint,boolean),public.collab_set_service_notification_preference(uuid,uuid,boolean),public.collab_my_pending_invitation_count() to authenticated;
commit;
