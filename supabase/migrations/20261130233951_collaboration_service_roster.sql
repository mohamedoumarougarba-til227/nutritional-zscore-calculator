-- Scoped administrative service roster: existing memberships and eligible active organization members.
-- This is not clinical authorization and never exposes email, tokens or clinical records.
create function zscore_private.list_service_roster(target_org uuid,target_service uuid,after_user uuid,page_size integer)
returns table(user_id uuid,display_name text,org_role text,org_status text,service_role text,service_status text,service_revision bigint)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not zscore_private.session_ok(true) or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or page_size is null or page_size not between 1 and 100 then raise exception 'invalid_input' using errcode='22023';end if;
 if not exists(select 1 from public.collab_services s where s.organization_id=target_org and s.id=target_service) then raise exception 'forbidden' using errcode='42501';end if;
 return query select m.user_id,p.display_name,m.role,m.status,sm.role,sm.status,coalesce(sm.revision,0::bigint)
 from public.collab_org_memberships m
 left join public.collab_service_memberships sm on sm.organization_id=m.organization_id and sm.service_id=target_service and sm.user_id=m.user_id
 left join public.collab_profiles p on p.user_id=m.user_id
 where m.organization_id=target_org and (m.status='active' or sm.user_id is not null) and (after_user is null or m.user_id>after_user)
 order by m.user_id limit page_size;
end$$;
create function public.collab_list_service_roster(target_org uuid,target_service uuid,after_user uuid,page_size integer)
returns table(user_id uuid,display_name text,org_role text,org_status text,service_role text,service_status text,service_revision bigint)
language sql stable security invoker set search_path='' as $$select * from zscore_private.list_service_roster(target_org,target_service,after_user,page_size)$$;
revoke execute on function zscore_private.list_service_roster(uuid,uuid,uuid,integer),public.collab_list_service_roster(uuid,uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function zscore_private.list_service_roster(uuid,uuid,uuid,integer),public.collab_list_service_roster(uuid,uuid,uuid,integer) to authenticated;
