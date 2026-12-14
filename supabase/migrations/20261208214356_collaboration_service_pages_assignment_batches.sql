-- Atomic per-organization assignment batches and bounded service paging.
create function zscore_private.service_catalog_page(target_org uuid,requested_page integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r text; result jsonb; begin
if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
r:=zscore_private.org_role(target_org);if r is null then raise exception 'forbidden' using errcode='42501';end if;
if requested_page is null or requested_page<1 then raise exception 'invalid_input' using errcode='22023';end if;
with eligible as materialized(select s.id,s.name,s.description,m.role from public.collab_services s left join public.collab_service_memberships m on m.organization_id=s.organization_id and m.service_id=s.id and m.user_id=auth.uid() and m.status='active' where s.organization_id=target_org and (r in ('owner','admin') or m.user_id is not null)),
bounds as(select count(*) total,least(requested_page::bigint,greatest(1,(count(*)+4)/5)) page from eligible),
selected as(select e.*,case when r in ('owner','admin') then (select count(*) from public.collab_service_memberships sm join public.collab_org_memberships om on om.organization_id=sm.organization_id and om.user_id=sm.user_id where sm.organization_id=target_org and sm.service_id=e.id and sm.status='active' and om.status='active') else null end as member_count from eligible e order by e.id offset (select (page-1)*5 from bounds) limit 5)
select jsonb_build_object('page',b.page,'total',b.total,'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from selected x),'[]'::jsonb)) into result from bounds b;
return result;end$$;
create function public.collab_service_catalog_page(target_org uuid,requested_page integer)
returns jsonb language sql stable security invoker set search_path='' as $$select zscore_private.service_catalog_page(target_org,requested_page)$$;
create function zscore_private.member_assignment_page(target_org uuid,target_user uuid,requested_page integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); r text; member public.collab_org_memberships%rowtype; result jsonb;
begin
if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
r:=zscore_private.org_role(target_org);select * into member from public.collab_org_memberships where organization_id=target_org and user_id=target_user;
if member.user_id is null or member.status<>'active' or coalesce(r,'') not in ('owner','admin') or (r='admin' and (member.role<>'member' or actor=target_user)) then raise exception 'forbidden' using errcode='42501';end if;
if requested_page is null or requested_page<1 then raise exception 'invalid_input' using errcode='22023';end if;
with eligible as materialized(select s.id,s.name,sm.role,sm.status,coalesce(sm.revision,0::bigint) revision from public.collab_services s left join public.collab_service_memberships sm on sm.organization_id=s.organization_id and sm.service_id=s.id and sm.user_id=target_user where s.organization_id=target_org),
bounds as(select count(*) total,least(requested_page::bigint,greatest(1,(count(*)+4)/5)) page from eligible),
selected as(select * from eligible order by id offset (select (page-1)*5 from bounds) limit 5)
select jsonb_build_object('page',b.page,'total',b.total,'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from selected x),'[]'::jsonb)) into result from bounds b;
return result;end$$;
create function public.collab_member_assignment_page(target_org uuid,target_user uuid,requested_page integer)
returns jsonb language sql stable security invoker set search_path='' as $$select zscore_private.member_assignment_page(target_org,target_user,requested_page)$$;
create function zscore_private.change_service_members_batch(target_org uuid,target_user uuid,changes jsonb,reason text,request_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); r text; member public.collab_org_memberships%rowtype; item jsonb; svc uuid; rev bigint; result jsonb:='[]'::jsonb; seen uuid[]:='{}';
begin
if actor is null or not zscore_private.session_ok(true) or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
if target_user is null or request_key is null or jsonb_typeof(changes) is distinct from 'array' or jsonb_array_length(changes) not between 1 and 25 or reason is null or char_length(trim(reason)) not between 1 and 500 or octet_length(reason)>2000 then raise exception 'invalid_input' using errcode='22023';end if;
perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
r:=zscore_private.org_role(target_org);select * into member from public.collab_org_memberships where organization_id=target_org and user_id=target_user for update;
if member.user_id is null or member.status<>'active' or coalesce(r,'') not in ('owner','admin') or (r='admin' and (member.role<>'member' or actor=target_user)) then raise exception 'forbidden' using errcode='42501';end if;
for item in select value from jsonb_array_elements(changes) order by value->>'service_id' loop
 if jsonb_typeof(item) is distinct from 'object' or not (item ?& array['service_id','role','status','expected_revision']) or (select count(*) from jsonb_object_keys(item))<>4 or jsonb_typeof(item->'expected_revision') is distinct from 'number' or (item->>'expected_revision')!~'^[0-9]+$' or (item->>'role') not in ('manager','contributor','reader') or (item->>'status') not in ('active','suspended') then raise exception 'invalid_input' using errcode='22023';end if;
 svc:=(item->>'service_id')::uuid;
 if svc is null or svc=any(seen) then raise exception 'invalid_input' using errcode='22023';end if;
 seen:=array_append(seen,svc);
 rev:=zscore_private.change_service_member(target_org,svc,target_user,item->>'role',item->>'status',(item->>'expected_revision')::bigint,reason,md5(request_key::text||':'||svc::text)::uuid);
 result:=result||jsonb_build_array(jsonb_build_object('service_id',svc,'revision',rev));
end loop;
return result;end$$;
create function public.collab_change_service_members_batch(target_org uuid,target_user uuid,changes jsonb,reason text,request_key uuid)
returns jsonb language sql security invoker set search_path='' as $$select zscore_private.change_service_members_batch(target_org,target_user,changes,reason,request_key)$$;
revoke execute on function zscore_private.service_catalog_page(uuid,integer),public.collab_service_catalog_page(uuid,integer),zscore_private.member_assignment_page(uuid,uuid,integer),public.collab_member_assignment_page(uuid,uuid,integer),zscore_private.change_service_members_batch(uuid,uuid,jsonb,text,uuid),public.collab_change_service_members_batch(uuid,uuid,jsonb,text,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.service_catalog_page(uuid,integer),public.collab_service_catalog_page(uuid,integer),zscore_private.member_assignment_page(uuid,uuid,integer),public.collab_member_assignment_page(uuid,uuid,integer),zscore_private.change_service_members_batch(uuid,uuid,jsonb,text,uuid),public.collab_change_service_members_batch(uuid,uuid,jsonb,text,uuid) to authenticated;
