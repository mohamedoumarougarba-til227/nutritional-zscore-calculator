-- Additive metadata and scoped administration. Existing APIs remain available.
alter table public.collab_services add column description text not null default '' check (char_length(description)<=500);
alter table zscore_private.audit_events drop constraint audit_events_event_type_check, add constraint audit_events_event_type_check check(event_type in ('organization_created','service_created','shared_lot_created','organization_renamed','service_metadata_changed'));
alter table zscore_private.invitation_events drop constraint invitation_events_event_type_check, add constraint invitation_events_event_type_check check(event_type in ('created','accepted','revoked','declined'));
create function zscore_private.rename_organization(target_org uuid, new_name text, expected_name text) returns uuid language plpgsql security definer set search_path='' as $$declare actor uuid:=auth.uid(); old_name text; begin
if actor is null or not zscore_private.session_ok(true) or zscore_private.org_role(target_org) is distinct from 'owner' then raise exception 'forbidden' using errcode='42501'; end if;
if new_name is null or char_length(trim(new_name)) not between 1 and 150 or expected_name is null then raise exception 'invalid_input' using errcode='22023';end if;
perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
if zscore_private.org_role(target_org) is distinct from 'owner' then raise exception 'forbidden' using errcode='42501';end if;
select name into old_name from public.collab_organizations where id=target_org for update;
if old_name=trim(new_name) then return target_org;end if;
if old_name is distinct from expected_name then raise exception 'name_conflict' using errcode='40001';end if;
update public.collab_organizations set name=trim(new_name) where id=target_org;
insert into zscore_private.audit_events(actor_id,organization_id,event_type) values(actor,target_org,'organization_renamed');return target_org;end$$;
create function public.collab_rename_organization(target_org uuid, new_name text, expected_name text) returns uuid language sql security invoker set search_path='' as $$select zscore_private.rename_organization(target_org,new_name,expected_name)$$;
revoke execute on function zscore_private.rename_organization(uuid,text,text),public.collab_rename_organization(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function zscore_private.rename_organization(uuid,text,text),public.collab_rename_organization(uuid,text,text) to authenticated;
create function zscore_private.my_display_name() returns text language plpgsql security definer set search_path='' as $$begin if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;return (select display_name from public.collab_profiles where user_id=auth.uid());end$$;
create function public.collab_my_display_name() returns text language sql security invoker set search_path='' as $$select zscore_private.my_display_name()$$;
revoke execute on function zscore_private.my_display_name(),public.collab_my_display_name() from public,anon,authenticated,service_role;
grant execute on function zscore_private.my_display_name(),public.collab_my_display_name() to authenticated;
create function zscore_private.update_my_display_name(new_name text) returns text language plpgsql security definer set search_path='' as $$begin if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;if new_name is null or char_length(trim(new_name)) not between 1 and 100 then raise exception 'invalid_input' using errcode='22023';end if;insert into public.collab_profiles(user_id,display_name) values(auth.uid(),trim(new_name)) on conflict(user_id) do update set display_name=excluded.display_name;return trim(new_name);end$$;
create function public.collab_update_my_display_name(new_name text) returns text language sql security invoker set search_path='' as $$select zscore_private.update_my_display_name(new_name)$$;
revoke execute on function zscore_private.update_my_display_name(text),public.collab_update_my_display_name(text) from public,anon,authenticated,service_role;
grant execute on function zscore_private.update_my_display_name(text),public.collab_update_my_display_name(text) to authenticated;
create function zscore_private.edit_service_metadata(target_org uuid, target_service uuid, new_name text, description_text text, expected_name text, expected_description text) returns uuid language plpgsql security definer set search_path='' as $$declare actor uuid:=auth.uid(); old_row public.collab_services%rowtype; begin
if actor is null or not zscore_private.session_ok(true) or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
if new_name is null or char_length(trim(new_name)) not between 1 and 150 or description_text is null or char_length(description_text)>500 or expected_name is null or expected_description is null then raise exception 'invalid_input' using errcode='22023';end if;
perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
if coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
select * into old_row from public.collab_services where organization_id=target_org and id=target_service for update;
if not found then raise exception 'forbidden' using errcode='42501';end if;
if old_row.name=trim(new_name) and old_row.description=trim(description_text) then return target_service;end if;
if old_row.name is distinct from expected_name or old_row.description is distinct from expected_description then raise exception 'metadata_conflict' using errcode='40001';end if;
update public.collab_services set name=trim(new_name),description=trim(description_text) where organization_id=target_org and id=target_service;
insert into zscore_private.audit_events(actor_id,organization_id,service_id,event_type) values(actor,target_org,target_service,'service_metadata_changed');return target_service;end$$;
create function public.collab_edit_service_metadata(target_org uuid, target_service uuid, new_name text, description_text text, expected_name text, expected_description text) returns uuid language sql security invoker set search_path='' as $$select zscore_private.edit_service_metadata(target_org,target_service,new_name,description_text,expected_name,expected_description)$$;
revoke execute on function zscore_private.edit_service_metadata(uuid,uuid,text,text,text,text),public.collab_edit_service_metadata(uuid,uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function zscore_private.edit_service_metadata(uuid,uuid,text,text,text,text),public.collab_edit_service_metadata(uuid,uuid,text,text,text,text) to authenticated;
create function zscore_private.create_service_described(target_org uuid, service_name text, description_text text, request_key uuid) returns uuid language plpgsql security definer set search_path='' as $$declare actor uuid:=auth.uid(); existing public.collab_services%rowtype; new_id uuid; quota_owner uuid; begin
if actor is null or not zscore_private.session_ok(true) or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
if service_name is null or char_length(trim(service_name)) not between 1 and 150 or description_text is null or char_length(description_text)>500 or request_key is null then raise exception 'invalid_input' using errcode='22023';end if;
select created_by into quota_owner from public.collab_organizations where id=target_org;
if quota_owner is null then raise exception 'forbidden' using errcode='42501';end if;
perform pg_advisory_xact_lock(hashtextextended('zscore-org:'||quota_owner::text,0));perform pg_advisory_xact_lock(hashtextextended('zscore-service:'||target_org::text,0));
if coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
select * into existing from public.collab_services where organization_id=target_org and created_by=actor and request_id=request_key;
if found then if existing.name<>trim(service_name) or existing.description<>trim(description_text) then raise exception 'request_conflict' using errcode='23505';end if;return existing.id;end if;
if (select count(*) from public.collab_services where organization_id=target_org)>=zscore_private.account_limit(quota_owner,'services') then raise exception 'service_quota_reached' using errcode='54000';end if;
insert into public.collab_services(organization_id,name,description,created_by,request_id) values(target_org,trim(service_name),trim(description_text),actor,request_key) returning id into new_id;
insert into zscore_private.audit_events(actor_id,organization_id,service_id,event_type) values(actor,target_org,new_id,'service_created');return new_id;end$$;
create function public.collab_create_service_described(target_org uuid, service_name text, description_text text, request_key uuid) returns uuid language sql security invoker set search_path='' as $$select zscore_private.create_service_described(target_org,service_name,description_text,request_key)$$;
revoke execute on function zscore_private.create_service_described(uuid,text,text,uuid),public.collab_create_service_described(uuid,text,text,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.create_service_described(uuid,text,text,uuid),public.collab_create_service_described(uuid,text,text,uuid) to authenticated;
create function zscore_private.service_catalog(target_org uuid, after_id uuid, page_size integer) returns jsonb language plpgsql security definer set search_path='' as $$declare r text; result jsonb; begin if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
r:=zscore_private.org_role(target_org);if r is null then raise exception 'forbidden' using errcode='42501';end if;
if page_size is null or page_size not between 1 and 100 then raise exception 'invalid_input' using errcode='22023';end if;
select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) into result from (select s.id,s.name,s.description,m.role from public.collab_services s left join public.collab_service_memberships m on m.organization_id=s.organization_id and m.service_id=s.id and m.user_id=auth.uid() and m.status='active' where s.organization_id=target_org and (r in ('owner','admin') or m.user_id is not null) and (after_id is null or s.id>after_id) order by s.id limit page_size) x;return result;end$$;
create function public.collab_service_catalog(target_org uuid, after_id uuid, page_size integer) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.service_catalog(target_org,after_id,page_size)$$;
revoke execute on function zscore_private.service_catalog(uuid,uuid,integer),public.collab_service_catalog(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function zscore_private.service_catalog(uuid,uuid,integer),public.collab_service_catalog(uuid,uuid,integer) to authenticated;
create function zscore_private.decline_invitation(invitation_id uuid) returns boolean language plpgsql security definer set search_path='' as $$declare actor uuid:=auth.uid(); item zscore_private.invitations%rowtype; address text; org_id uuid; begin
if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
select lower(trim(u.email)) into address from auth.users u where u.id=actor and u.email_confirmed_at is not null and coalesce(u.email_change,'')='';
if address is null then raise exception 'forbidden' using errcode='42501';end if;
select i.organization_id into org_id from zscore_private.invitations i where i.id=invitation_id and i.email=address;
if org_id is null then raise exception 'forbidden' using errcode='42501';end if;
perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||org_id::text,0));
select * into item from zscore_private.invitations i where i.id=invitation_id and i.email=address for update;
if item.id is null or item.accepted_at is not null or item.expires_at<=now() then raise exception 'forbidden' using errcode='42501';end if;
if item.revoked_at is not null then return exists(select 1 from zscore_private.invitation_events e where e.invitation_id=item.id and e.actor_id=actor and e.event_type='declined');end if;
update zscore_private.invitations set revoked_at=now() where id=item.id;
insert into zscore_private.invitation_events(invitation_id,actor_id,event_type) values(item.id,actor,'declined');return true;end$$;
create function public.collab_decline_invitation(invitation_id uuid) returns boolean language sql security invoker set search_path='' as $$select zscore_private.decline_invitation(invitation_id)$$;
revoke execute on function zscore_private.decline_invitation(uuid),public.collab_decline_invitation(uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.decline_invitation(uuid),public.collab_decline_invitation(uuid) to authenticated;
create function zscore_private.filtered_member_page(target_org uuid, requested_page integer, search_text text, filter_role text, filter_status text, filter_service uuid) returns jsonb language plpgsql security definer set search_path='' as $$declare result jsonb; actor_role text; begin
if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
actor_role:=zscore_private.org_role(target_org);if coalesce(actor_role,'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
if requested_page is null or requested_page<1 or search_text is null or char_length(search_text)>254 or (filter_role is not null and filter_role not in ('owner','admin','member')) or (filter_status is not null and filter_status not in ('active','suspended','revoked')) then raise exception 'invalid_input' using errcode='22023';end if;
if filter_service is not null and not exists(select 1 from public.collab_services where organization_id=target_org and id=filter_service) then raise exception 'forbidden' using errcode='42501';end if;
with eligible as materialized (
select m.user_id,p.display_name,m.role,m.status,m.revision,case when m.status='active' and u.email_confirmed_at is not null and coalesce(u.email_change,'')='' and u.deleted_at is null then u.email::text else null end as email
from public.collab_org_memberships m left join public.collab_profiles p on p.user_id=m.user_id left join auth.users u on u.id=m.user_id
where m.organization_id=target_org and (filter_role is null or m.role=filter_role) and (filter_status is null or m.status=filter_status)
and (filter_service is null or (m.status='active' and exists(select 1 from public.collab_service_memberships sm where sm.organization_id=target_org and sm.service_id=filter_service and sm.user_id=m.user_id and sm.status='active')))
), matched as materialized (select * from eligible e where trim(search_text)='' or strpos(lower(coalesce(e.display_name,'')),lower(trim(search_text)))>0 or strpos(lower(coalesce(e.email,'')),lower(trim(search_text)))>0),
bounds as (select count(*) total,least(requested_page::bigint,greatest(1,(count(*)+4)/5)) page from matched),
selected as (select * from matched order by user_id offset (select (page-1)*5 from bounds) limit 5),
payload as (select x.*,coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'role',sm.role) order by s.name,s.id) from public.collab_service_memberships sm join public.collab_services s on s.id=sm.service_id and s.organization_id=sm.organization_id where sm.organization_id=target_org and sm.user_id=x.user_id and sm.status='active' and x.status='active'),'[]'::jsonb) services from selected x)
select jsonb_build_object('page',b.page,'total',b.total,'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.user_id) from payload x),'[]'::jsonb)) into result from bounds b;
return result;end$$;
create function public.collab_filtered_member_page(target_org uuid, requested_page integer, search_text text, filter_role text, filter_status text, filter_service uuid) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.filtered_member_page(target_org,requested_page,search_text,filter_role,filter_status,filter_service)$$;
revoke execute on function zscore_private.filtered_member_page(uuid,integer,text,text,text,uuid),public.collab_filtered_member_page(uuid,integer,text,text,text,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.filtered_member_page(uuid,integer,text,text,text,uuid),public.collab_filtered_member_page(uuid,integer,text,text,text,uuid) to authenticated;

