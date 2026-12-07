-- Bounded discovery of the signed-in user's spaces. No clinical data.
create function zscore_private.list_my_organizations(after_id uuid,page_size integer) returns table(id uuid,name text,verification_status text,role text)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if page_size is null or page_size not between 1 and 100 then raise exception 'invalid_page_size' using errcode='22023';end if;
 return query select o.id,o.name,o.verification_status,m.role from public.collab_org_memberships m join public.collab_organizations o on o.id=m.organization_id
 where m.user_id=auth.uid() and m.status='active' and o.verification_status<>'suspended' and (after_id is null or o.id>after_id) order by o.id limit page_size;
end$$;
create function zscore_private.list_my_services(target_org uuid,after_id uuid,page_size integer) returns table(id uuid,name text,role text)
language plpgsql stable security definer set search_path='' as $$
declare r text;
begin
 if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or page_size is null or page_size not between 1 and 100 then raise exception 'invalid_input' using errcode='22023';end if;
 r:=zscore_private.org_role(target_org);if r is null then raise exception 'forbidden' using errcode='42501';end if;
 return query select s.id,s.name,m.role from public.collab_services s
 left join public.collab_service_memberships m on m.organization_id=s.organization_id and m.service_id=s.id and m.user_id=auth.uid() and m.status='active'
 where s.organization_id=target_org and (r in ('owner','admin') or m.user_id is not null) and (after_id is null or s.id>after_id) order by s.id limit page_size;
end$$;
create function public.collab_list_my_organizations(after_id uuid,page_size integer) returns table(id uuid,name text,verification_status text,role text) language sql stable security invoker set search_path='' as $$select * from zscore_private.list_my_organizations(after_id,page_size)$$;
create function public.collab_list_my_services(target_org uuid,after_id uuid,page_size integer) returns table(id uuid,name text,role text) language sql stable security invoker set search_path='' as $$select * from zscore_private.list_my_services(target_org,after_id,page_size)$$;
revoke execute on function zscore_private.list_my_organizations(uuid,integer),zscore_private.list_my_services(uuid,uuid,integer),public.collab_list_my_organizations(uuid,integer),public.collab_list_my_services(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function zscore_private.list_my_organizations(uuid,integer),zscore_private.list_my_services(uuid,uuid,integer),public.collab_list_my_organizations(uuid,integer),public.collab_list_my_services(uuid,uuid,integer) to authenticated;
