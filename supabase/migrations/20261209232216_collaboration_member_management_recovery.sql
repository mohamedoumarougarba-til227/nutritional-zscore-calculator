-- Versioned administrative APIs: legacy readers and terminal revocation endpoints unchanged.
CREATE OR REPLACE FUNCTION zscore_private.member_management_page(target_org uuid, requested_page integer, search_text text, filter_role text, filter_status text, filter_service uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare result jsonb; actor_role text; begin
if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
actor_role:=zscore_private.org_role(target_org);if coalesce(actor_role,'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
if requested_page is null or requested_page<1 or search_text is null or char_length(search_text)>254 or (filter_role is not null and filter_role not in ('owner','admin','member')) or (filter_status is not null and filter_status not in ('active','suspended','revoked')) then raise exception 'invalid_input' using errcode='22023';end if;
if filter_service is not null and not exists(select 1 from public.collab_services where organization_id=target_org and id=filter_service) then raise exception 'forbidden' using errcode='42501';end if;
with eligible as materialized (
select m.user_id,p.display_name,m.role,m.status,m.revision,case when u.email_confirmed_at is not null and coalesce(u.email_change,'')='' and u.deleted_at is null then u.email::text else null end as email
from public.collab_org_memberships m left join public.collab_profiles p on p.user_id=m.user_id left join auth.users u on u.id=m.user_id
where m.organization_id=target_org and (filter_role is null or m.role=filter_role) and (filter_status is null or m.status=filter_status)
and (filter_service is null or (m.status='active' and exists(select 1 from public.collab_service_memberships sm where sm.organization_id=target_org and sm.service_id=filter_service and sm.user_id=m.user_id and sm.status='active')))
), matched as materialized (select * from eligible e where trim(search_text)='' or strpos(lower(coalesce(e.display_name,'')),lower(trim(search_text)))>0 or strpos(lower(coalesce(e.email,'')),lower(trim(search_text)))>0),
bounds as (select count(*) total,least(requested_page::bigint,greatest(1,(count(*)+4)/5)) page from matched),
selected as (select * from matched order by user_id offset (select (page-1)*5 from bounds) limit 5),
payload as (select x.*,coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'role',sm.role) order by s.name,s.id) from public.collab_service_memberships sm join public.collab_services s on s.id=sm.service_id and s.organization_id=sm.organization_id where sm.organization_id=target_org and sm.user_id=x.user_id and sm.status='active' and x.status='active'),'[]'::jsonb) services from selected x)
select jsonb_build_object('page',b.page,'total',b.total,'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.user_id) from payload x),'[]'::jsonb)) into result from bounds b;
return result;end$function$;
CREATE OR REPLACE FUNCTION zscore_private.restore_org_member(target_org uuid, target_user uuid, new_role text, new_status text, expected_revision bigint, reason text, request_key uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); actor_role text; prior public.collab_org_memberships%rowtype; replay zscore_private.membership_changes%rowtype; payload jsonb; rev bigint;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'mfa_required' using errcode='42501';end if;
 if target_org is null or target_user is null or request_key is null or expected_revision is null or expected_revision<1 or new_role is null or new_role not in ('admin','member') or new_status is null or new_status not in ('active','suspended','revoked') or reason is null or octet_length(reason)>2000 or char_length(trim(reason)) not between 1 and 500 then raise exception 'invalid_member_change' using errcode='22023';end if;
 if actor=target_user or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor_role:=zscore_private.org_role(target_org);
 if coalesce(actor_role,'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 select * into prior from public.collab_org_memberships where organization_id=target_org and user_id=target_user for update;
 if not found or prior.role='owner' or (actor_role='admin' and (prior.role<>'member' or new_role<>'member')) then raise exception 'forbidden' using errcode='42501';end if;
 payload:=jsonb_build_object('kind','org_restore','org',target_org,'user',target_user,'role',new_role,'status',new_status,'expected',expected_revision,'reason',trim(reason));
 select * into replay from zscore_private.membership_changes where actor_id=actor and request_id=request_key;
 if found then
  if replay.payload<>payload then raise exception 'request_conflict' using errcode='23505';end if;
  return replay.result_revision;
 end if;
 if prior.revision<>expected_revision then raise exception 'membership_revision_conflict' using errcode='40001';end if;
 -- Explicit administrative restoration only. Existing service and clinical rights stay closed.
 if prior.status<>'revoked' or new_status not in ('active','suspended') or new_role<>prior.role then raise exception 'forbidden' using errcode='42501';end if;
 if not exists(select 1 from auth.users u where u.id=target_user and u.email_confirmed_at is not null and u.deleted_at is null and coalesce(u.email_change,'')='') then raise exception 'forbidden' using errcode='42501';end if;
 -- Never restore a service implicitly, including inconsistent legacy rows.
 if exists(select 1 from public.collab_service_memberships sm where sm.organization_id=target_org and sm.user_id=target_user and sm.status='active') then raise exception 'forbidden' using errcode='42501';end if;
 rev:=prior.revision+1;
 update public.collab_org_memberships set role=new_role,status=new_status,revision=rev where organization_id=target_org and user_id=target_user;
 if new_status<>'active' then
  update public.collab_service_memberships set status=case when new_status='revoked' then 'revoked' else 'suspended' end,revision=revision+1
   where organization_id=target_org and user_id=target_user and status='active';
 end if;
 insert into zscore_private.membership_changes(actor_id,request_id,organization_id,target_user,payload,old_state,new_state,result_revision)
 values(actor,request_key,target_org,target_user,payload,jsonb_build_object('role',prior.role,'status',prior.status,'revision',prior.revision),jsonb_build_object('role',new_role,'status',new_status,'revision',rev),rev);
 return rev;
end$function$;
CREATE OR REPLACE FUNCTION zscore_private.change_service_member_management(target_org uuid, target_service uuid, target_user uuid, new_role text, new_status text, expected_revision bigint, reason text, request_key uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); actor_role text; member public.collab_org_memberships%rowtype; prior public.collab_service_memberships%rowtype; replay zscore_private.membership_changes%rowtype; payload jsonb; rev bigint;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'mfa_required' using errcode='42501';end if;
 if target_org is null or target_service is null or target_user is null or request_key is null or expected_revision is null or expected_revision<0 or new_role is null or new_role not in ('manager','contributor','reader') or new_status is null or new_status not in ('active','suspended','revoked') or reason is null or octet_length(reason)>2000 or char_length(trim(reason)) not between 1 and 500 then raise exception 'invalid_member_change' using errcode='22023';end if;
 if coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor_role:=zscore_private.org_role(target_org);
 select * into member from public.collab_org_memberships where organization_id=target_org and user_id=target_user for update;
 if not found or member.status<>'active' or coalesce(actor_role,'') not in ('owner','admin') or (actor_role='admin' and (member.role<>'member' or actor=target_user)) then raise exception 'forbidden' using errcode='42501';end if;
 if not exists(select 1 from public.collab_services where organization_id=target_org and id=target_service) then raise exception 'forbidden' using errcode='42501';end if;
 payload:=jsonb_build_object('kind','service_management','org',target_org,'service',target_service,'user',target_user,'role',new_role,'status',new_status,'expected',expected_revision,'reason',trim(reason));
 select * into replay from zscore_private.membership_changes where actor_id=actor and request_id=request_key;
 if found then
  if replay.payload<>payload then raise exception 'request_conflict' using errcode='23505';end if;
  return replay.result_revision;
 end if;
 select * into prior from public.collab_service_memberships where service_id=target_service and user_id=target_user for update;
 if coalesce(prior.revision,0)<>expected_revision then raise exception 'membership_revision_conflict' using errcode='40001';end if;
 if prior.status='revoked' and new_status<>'revoked' and not exists(select 1 from auth.users u where u.id=target_user and u.email_confirmed_at is not null and u.deleted_at is null and coalesce(u.email_change,'')='') then raise exception 'forbidden' using errcode='42501';end if;
 if prior.user_id is null and new_status<>'active' then raise exception 'invalid_member_change' using errcode='22023';end if;
 rev:=expected_revision+1;
 insert into public.collab_service_memberships(organization_id,service_id,user_id,role,status,revision) values(target_org,target_service,target_user,new_role,new_status,rev)
 on conflict(service_id,user_id) do update set role=excluded.role,status=excluded.status,revision=excluded.revision;
 insert into zscore_private.membership_changes(actor_id,request_id,organization_id,target_user,service_id,payload,old_state,new_state,result_revision)
 values(actor,request_key,target_org,target_user,target_service,payload,case when prior.user_id is null then null else jsonb_build_object('role',prior.role,'status',prior.status,'revision',prior.revision) end,jsonb_build_object('role',new_role,'status',new_status,'revision',rev),rev);
 return rev;
end$function$;
CREATE OR REPLACE FUNCTION zscore_private.change_service_members_management_batch(target_org uuid, target_user uuid, changes jsonb, reason text, request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); r text; member public.collab_org_memberships%rowtype; item jsonb; svc uuid; rev bigint; result jsonb:='[]'::jsonb; seen uuid[]:='{}';
begin
if actor is null or not zscore_private.session_ok(true) or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
if target_user is null or request_key is null or jsonb_typeof(changes) is distinct from 'array' or jsonb_array_length(changes) not between 1 and 25 or reason is null or char_length(trim(reason)) not between 1 and 500 or octet_length(reason)>2000 then raise exception 'invalid_input' using errcode='22023';end if;
perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
r:=zscore_private.org_role(target_org);select * into member from public.collab_org_memberships where organization_id=target_org and user_id=target_user for update;
if member.user_id is null or member.status<>'active' or coalesce(r,'') not in ('owner','admin') or (r='admin' and (member.role<>'member' or actor=target_user)) then raise exception 'forbidden' using errcode='42501';end if;
for item in select value from jsonb_array_elements(changes) order by value->>'service_id' loop
 if jsonb_typeof(item) is distinct from 'object' or not (item ?& array['service_id','role','status','expected_revision']) or (select count(*) from jsonb_object_keys(item))<>4 or jsonb_typeof(item->'expected_revision') is distinct from 'number' or (item->>'expected_revision')!~'^[0-9]+$' or (item->>'role') not in ('manager','contributor','reader') or (item->>'status') not in ('active','suspended','revoked') then raise exception 'invalid_input' using errcode='22023';end if;
 svc:=(item->>'service_id')::uuid;
 if svc is null or svc=any(seen) then raise exception 'invalid_input' using errcode='22023';end if;
 seen:=array_append(seen,svc);
 rev:=zscore_private.change_service_member_management(target_org,svc,target_user,item->>'role',item->>'status',(item->>'expected_revision')::bigint,reason,md5(request_key::text||':'||svc::text)::uuid);
 result:=result||jsonb_build_array(jsonb_build_object('service_id',svc,'revision',rev));
end loop;
return result;end$function$;

create function public.collab_member_management_page(target_org uuid, requested_page integer, search_text text, filter_role text, filter_status text, filter_service uuid) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.member_management_page($1,$2,$3,$4,$5,$6)$$;
create function public.collab_restore_org_member(target_org uuid,target_user uuid,new_role text,new_status text,expected_revision bigint,reason text,request_key uuid) returns bigint language sql security invoker set search_path='' as $$select zscore_private.restore_org_member($1,$2,$3,$4,$5,$6,$7)$$;
create function public.collab_change_service_members_management_batch(target_org uuid,target_user uuid,changes jsonb,reason text,request_key uuid) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.change_service_members_management_batch($1,$2,$3,$4,$5)$$;
revoke execute on function zscore_private.member_management_page(uuid,integer,text,text,text,uuid),public.collab_member_management_page(uuid,integer,text,text,text,uuid),zscore_private.restore_org_member(uuid,uuid,text,text,bigint,text,uuid),public.collab_restore_org_member(uuid,uuid,text,text,bigint,text,uuid),zscore_private.change_service_member_management(uuid,uuid,uuid,text,text,bigint,text,uuid),zscore_private.change_service_members_management_batch(uuid,uuid,jsonb,text,uuid),public.collab_change_service_members_management_batch(uuid,uuid,jsonb,text,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.member_management_page(uuid,integer,text,text,text,uuid),public.collab_member_management_page(uuid,integer,text,text,text,uuid),zscore_private.restore_org_member(uuid,uuid,text,text,bigint,text,uuid),public.collab_restore_org_member(uuid,uuid,text,text,bigint,text,uuid),zscore_private.change_service_members_management_batch(uuid,uuid,jsonb,text,uuid),public.collab_change_service_members_management_batch(uuid,uuid,jsonb,text,uuid) to authenticated;
