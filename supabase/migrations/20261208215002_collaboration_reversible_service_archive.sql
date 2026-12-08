-- Reversible archival. Archived services retain their quota and identifiers.
alter table public.collab_services add column archived_at timestamptz;
alter table zscore_private.audit_events drop constraint audit_events_event_type_check, add constraint audit_events_event_type_check check(event_type in ('organization_created','service_created','shared_lot_created','organization_renamed','service_metadata_changed','service_archived','service_reactivated'));
create function zscore_private.service_active(o uuid,s uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.collab_services v where v.organization_id=o and v.id=s and v.archived_at is null)$$;
revoke execute on function zscore_private.service_active(uuid,uuid) from public,anon,authenticated,service_role;
create function zscore_private.set_service_archive(target_org uuid,target_service uuid,archived boolean,expected_archived boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); old_state boolean; begin
if actor is null or not zscore_private.session_ok(true) or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
if archived is null or expected_archived is null then raise exception 'invalid_input' using errcode='22023';end if;
perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
if coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
select s.archived_at is not null into old_state from public.collab_services s where s.organization_id=target_org and s.id=target_service for update;
if not found then raise exception 'forbidden' using errcode='42501';end if;
if old_state=archived then return archived;end if;
if old_state is distinct from expected_archived then raise exception 'revision_conflict' using errcode='40001';end if;
update public.collab_services set archived_at=case when archived then now() else null end where organization_id=target_org and id=target_service;
insert into zscore_private.audit_events(actor_id,organization_id,service_id,event_type) values(actor,target_org,target_service,case when archived then 'service_archived' else 'service_reactivated' end);
return archived;end$$;
create function public.collab_set_service_archive(target_org uuid,target_service uuid,archived boolean,expected_archived boolean)
returns boolean language sql security invoker set search_path='' as $$select zscore_private.set_service_archive(target_org,target_service,archived,expected_archived)$$;
revoke execute on function zscore_private.set_service_archive(uuid,uuid,boolean,boolean),public.collab_set_service_archive(uuid,uuid,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function zscore_private.set_service_archive(uuid,uuid,boolean,boolean),public.collab_set_service_archive(uuid,uuid,boolean,boolean) to authenticated;
-- A row lock serializes clinical writes with archival, including late queue or restore publication.
create function zscore_private.guard_archived_service_write() returns trigger language plpgsql security definer set search_path='' as $$
declare o uuid; s uuid; archive_time timestamptz; begin
if tg_op='DELETE' then o:=old.organization_id;s:=old.service_id;else o:=new.organization_id;s:=new.service_id;end if;
if s is null then if tg_op='DELETE' then return old;else return new;end if;end if;
select v.archived_at into archive_time from public.collab_services v where v.organization_id=o and v.id=s for share;
if archive_time is not null then
 -- Security revocation must remain possible when the organization membership is suspended.
 if tg_table_name='collab_service_memberships' and tg_op='UPDATE' then
  if new.status in ('suspended','revoked') and new.role=old.role and new.organization_id=old.organization_id and new.service_id=old.service_id and new.user_id=old.user_id then return new;end if;
 end if;
 raise exception 'service_archived' using errcode='42501';
end if;
if tg_op='DELETE' then return old;else return new;end if;
end$$;
revoke execute on function zscore_private.guard_archived_service_write() from public,anon,authenticated,service_role;
create trigger collab_archived_service_guard before insert or update or delete on public.collab_service_memberships for each row execute function zscore_private.guard_archived_service_write();
create trigger collab_archived_service_guard before insert or update or delete on zscore_private.clinical_authorizations for each row execute function zscore_private.guard_archived_service_write();
create trigger collab_archived_service_guard before insert or update or delete on zscore_private.shared_lots for each row execute function zscore_private.guard_archived_service_write();
create trigger collab_archived_service_guard before insert or update or delete on zscore_private.shared_contributions for each row execute function zscore_private.guard_archived_service_write();
create trigger collab_archived_service_guard before insert or update or delete on zscore_private.shared_scientific_evidence for each row execute function zscore_private.guard_archived_service_write();
create trigger collab_archived_service_guard before insert or update or delete on zscore_private.shared_contribution_events for each row execute function zscore_private.guard_archived_service_write();
create trigger collab_archived_service_guard before insert or update or delete on zscore_private.personal_transfer_requests for each row execute function zscore_private.guard_archived_service_write();
create trigger collab_archived_service_guard before insert or update or delete on zscore_private.personal_transfer_items for each row execute function zscore_private.guard_archived_service_write();
create trigger collab_archived_service_guard before insert or update or delete on zscore_private.personal_transfer_decisions for each row execute function zscore_private.guard_archived_service_write();
create trigger collab_archived_service_guard before insert or update or delete on zscore_private.personal_transfer_materializations for each row execute function zscore_private.guard_archived_service_write();
create trigger collab_archived_invitation_guard before insert on zscore_private.invitations for each row execute function zscore_private.guard_archived_service_write();
CREATE OR REPLACE FUNCTION zscore_private.clinical_allowed(target_org uuid, target_service uuid, permission text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce((select case permission when 'read_own' then c.read_own or c.read_all when 'read_all' then c.read_all when 'contribute' then c.contribute when 'review' then c.review when 'export' then c.export_data when 'restore' then c.restore_data else false end
 from zscore_private.clinical_authorizations c
 join public.collab_org_memberships m on m.organization_id=c.organization_id and m.user_id=c.user_id and m.revision=c.org_revision
 join public.collab_service_memberships s on s.organization_id=c.organization_id and s.service_id=c.service_id and s.user_id=c.user_id and s.revision=c.service_revision
 where zscore_private.service_active(target_org,target_service) and c.organization_id=target_org and c.service_id=target_service and c.user_id=(select auth.uid()) and m.status='active' and s.status='active'
 and zscore_private.org_role(target_org) is not null and (select zscore_private.session_ok(true))
 and (select synthetic_enabled from zscore_private.clinical_gate where singleton)),false)
$function$;
CREATE OR REPLACE FUNCTION zscore_private.member_assignment_page(target_org uuid, target_user uuid, requested_page integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); r text; member public.collab_org_memberships%rowtype; result jsonb;
begin
if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
r:=zscore_private.org_role(target_org);select * into member from public.collab_org_memberships where organization_id=target_org and user_id=target_user;
if member.user_id is null or member.status<>'active' or coalesce(r,'') not in ('owner','admin') or (r='admin' and (member.role<>'member' or actor=target_user)) then raise exception 'forbidden' using errcode='42501';end if;
if requested_page is null or requested_page<1 then raise exception 'invalid_input' using errcode='22023';end if;
with eligible as materialized(select s.id,s.name,sm.role,sm.status,(s.archived_at is not null) archived,coalesce(sm.revision,0::bigint) revision from public.collab_services s left join public.collab_service_memberships sm on sm.organization_id=s.organization_id and sm.service_id=s.id and sm.user_id=target_user where s.organization_id=target_org),
bounds as(select count(*) total,least(requested_page::bigint,greatest(1,(count(*)+4)/5)) page from eligible),
selected as(select * from eligible order by id offset (select (page-1)*5 from bounds) limit 5)
select jsonb_build_object('page',b.page,'total',b.total,'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from selected x),'[]'::jsonb)) into result from bounds b;
return result;end$function$;
CREATE OR REPLACE FUNCTION zscore_private.my_pending_invitation_count()
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid();verified_address text;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 select lower(trim(u.email)) into verified_address from auth.users u where u.id=actor and u.email_confirmed_at is not null and coalesce(u.email_change,'')='';
 if verified_address is null then raise exception 'forbidden' using errcode='42501';end if;
 return (select count(*) from zscore_private.invitations i where i.email=verified_address and i.accepted_at is null and i.revoked_at is null and i.expires_at>now() and (i.service_id is null or zscore_private.service_active(i.organization_id,i.service_id)) and exists(select 1 from public.collab_organizations o join public.collab_org_memberships m on m.organization_id=o.id where o.id=i.organization_id and o.verification_status<>'suspended' and m.user_id=i.invited_by and m.status='active' and (m.role='owner' or (m.role='admin' and i.org_role='member'))));
end$function$;
CREATE OR REPLACE FUNCTION zscore_private.my_pending_invitation_details(after_id uuid, page_size integer)
 RETURNS TABLE(id uuid, organization_id uuid, organization_name text, service_id uuid, service_name text, inviter_name text, org_role text, service_role text, expires_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); verified_address text;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if page_size is null or page_size not between 1 and 25 then raise exception 'invalid_input' using errcode='22023';end if;
 select lower(trim(u.email)) into verified_address from auth.users u where u.id=actor and u.email_confirmed_at is not null and coalesce(u.email_change,'')='';
 if verified_address is null then raise exception 'forbidden' using errcode='42501';end if;
 return query select i.id,i.organization_id,o.name,i.service_id,s.name,p.display_name,i.org_role,i.service_role,i.expires_at
 from zscore_private.invitations i join public.collab_organizations o on o.id=i.organization_id
 join public.collab_org_memberships m on m.organization_id=i.organization_id and m.user_id=i.invited_by
 left join public.collab_services s on s.id=i.service_id and s.organization_id=i.organization_id
 left join public.collab_profiles p on p.user_id=i.invited_by
 where i.email=verified_address and i.accepted_at is null and i.revoked_at is null and i.expires_at>now()
 and o.verification_status<>'suspended' and m.status='active' and (m.role='owner' or (m.role='admin' and i.org_role='member'))
 and (i.service_id is null or (s.id is not null and s.archived_at is null)) and (after_id is null or i.id>after_id)
 order by i.id limit page_size;
end$function$;
CREATE OR REPLACE FUNCTION zscore_private.service_catalog(target_org uuid, after_id uuid, page_size integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare r text; result jsonb; begin if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
r:=zscore_private.org_role(target_org);if r is null then raise exception 'forbidden' using errcode='42501';end if;
if page_size is null or page_size not between 1 and 100 then raise exception 'invalid_input' using errcode='22023';end if;
select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) into result from (select s.id,s.name,s.description,m.role,(s.archived_at is not null) archived from public.collab_services s left join public.collab_service_memberships m on m.organization_id=s.organization_id and m.service_id=s.id and m.user_id=auth.uid() and m.status='active' where s.organization_id=target_org and (r in ('owner','admin') or m.user_id is not null) and (after_id is null or s.id>after_id) order by s.id limit page_size) x;return result;end$function$;
CREATE OR REPLACE FUNCTION zscore_private.service_catalog_page(target_org uuid, requested_page integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r text; result jsonb; begin
if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
r:=zscore_private.org_role(target_org);if r is null then raise exception 'forbidden' using errcode='42501';end if;
if requested_page is null or requested_page<1 then raise exception 'invalid_input' using errcode='22023';end if;
with eligible as materialized(select s.id,s.name,s.description,m.role,(s.archived_at is not null) archived from public.collab_services s left join public.collab_service_memberships m on m.organization_id=s.organization_id and m.service_id=s.id and m.user_id=auth.uid() and m.status='active' where s.organization_id=target_org and (r in ('owner','admin') or m.user_id is not null)),
bounds as(select count(*) total,least(requested_page::bigint,greatest(1,(count(*)+4)/5)) page from eligible),
selected as(select e.*,case when r in ('owner','admin') then (select count(*) from public.collab_service_memberships sm join public.collab_org_memberships om on om.organization_id=sm.organization_id and om.user_id=sm.user_id where sm.organization_id=target_org and sm.service_id=e.id and sm.status='active' and om.status='active') else null end as member_count from eligible e order by e.id offset (select (page-1)*5 from bounds) limit 5)
select jsonb_build_object('page',b.page,'total',b.total,'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from selected x),'[]'::jsonb)) into result from bounds b;
return result;end$function$;
CREATE OR REPLACE FUNCTION zscore_private.service_role(target_org uuid, target_service uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select m.role from public.collab_service_memberships m
 where m.organization_id=target_org and m.service_id=target_service and m.user_id=(select auth.uid())
 and m.status='active' and zscore_private.org_role(target_org) is not null and zscore_private.service_active(target_org,target_service);
$function$;
CREATE OR REPLACE FUNCTION zscore_private.service_workspace_context(target_org uuid, target_service uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); org_role text; svc_role text;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null then raise exception 'invalid_input' using errcode='22023';end if;
 org_role:=zscore_private.org_role(target_org);
 select m.role into svc_role from public.collab_service_memberships m where m.organization_id=target_org and m.service_id=target_service and m.user_id=actor and m.status='active';
 if org_role is null or svc_role is null or not zscore_private.service_active(target_org,target_service) then raise exception 'forbidden' using errcode='42501';end if;
 return jsonb_build_object('account_id',actor,'organization_id',target_org,'service_id',target_service,'org_role',org_role,'service_role',svc_role,'synthetic_enabled',(select synthetic_enabled from zscore_private.clinical_gate where singleton),'permissions',public.collab_clinical_capabilities(target_org,target_service));
end$function$;

