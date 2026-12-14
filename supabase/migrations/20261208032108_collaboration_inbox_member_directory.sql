-- Additive non-clinical directory reads; existing invitation acceptance and ownership writes unchanged.
create function zscore_private.my_pending_invitation_details(after_id uuid,page_size integer)
returns table(id uuid,organization_id uuid,organization_name text,service_id uuid,service_name text,inviter_name text,org_role text,service_role text,expires_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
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
 and (i.service_id is null or s.id is not null) and (after_id is null or i.id>after_id)
 order by i.id limit page_size;
end$$;
create function public.collab_my_pending_invitation_details(after_id uuid,page_size integer)
returns table(id uuid,organization_id uuid,organization_name text,service_id uuid,service_name text,inviter_name text,org_role text,service_role text,expires_at timestamptz)
language sql stable security invoker set search_path='' as $$select * from zscore_private.my_pending_invitation_details(after_id,page_size)$$;
create function zscore_private.member_directory(target_org uuid,after_user uuid,page_size integer)
returns table(user_id uuid,display_name text,role text,status text,revision bigint,email text,services jsonb)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not zscore_private.session_ok(true) or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 if page_size is null or page_size not between 1 and 25 then raise exception 'invalid_input' using errcode='22023';end if;
 return query select m.user_id,p.display_name,m.role,m.status,m.revision,
 case when m.status='active' and u.email_confirmed_at is not null and coalesce(u.email_change,'')='' and u.deleted_at is null then u.email::text else null end,
 coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'role',sm.role) order by s.name,s.id)
 from public.collab_service_memberships sm join public.collab_services s on s.id=sm.service_id and s.organization_id=sm.organization_id
 where sm.organization_id=target_org and sm.user_id=m.user_id and sm.status='active' and m.status='active'),'[]'::jsonb)
 from public.collab_org_memberships m left join public.collab_profiles p on p.user_id=m.user_id
 left join auth.users u on u.id=m.user_id
 where m.organization_id=target_org and (after_user is null or m.user_id>after_user) order by m.user_id limit page_size;
end$$;
create function public.collab_member_directory(target_org uuid,after_user uuid,page_size integer)
returns table(user_id uuid,display_name text,role text,status text,revision bigint,email text,services jsonb)
language sql stable security invoker set search_path='' as $$select * from zscore_private.member_directory(target_org,after_user,page_size)$$;
create function zscore_private.find_ownership_candidate(target_org uuid,recipient text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not zscore_private.session_ok(true) or zscore_private.org_role(target_org) is distinct from 'owner' then raise exception 'forbidden' using errcode='42501';end if;
 if recipient is null or char_length(trim(recipient)) not between 3 and 254 then raise exception 'invalid_input' using errcode='22023';end if;
 select jsonb_build_object('user_id',m.user_id,'display_name',p.display_name,'role',m.role,'status',m.status,'revision',m.revision)
 into result from public.collab_org_memberships m join auth.users u on u.id=m.user_id left join public.collab_profiles p on p.user_id=m.user_id
 where m.organization_id=target_org and m.role='admin' and m.status='active' and m.user_id<>auth.uid()
 and lower(trim(u.email))=lower(trim(recipient)) and u.email_confirmed_at is not null and coalesce(u.email_change,'')='' and u.deleted_at is null and not u.is_anonymous and (u.banned_until is null or u.banned_until<=now());
 return result;
end$$;
create function public.collab_find_ownership_candidate(target_org uuid,recipient text)
returns jsonb language sql stable security invoker set search_path='' as $$select zscore_private.find_ownership_candidate(target_org,recipient)$$;
revoke execute on function zscore_private.my_pending_invitation_details(uuid,integer),public.collab_my_pending_invitation_details(uuid,integer),zscore_private.member_directory(uuid,uuid,integer),public.collab_member_directory(uuid,uuid,integer),zscore_private.find_ownership_candidate(uuid,text),public.collab_find_ownership_candidate(uuid,text) from public,anon,authenticated,service_role;
grant execute on function zscore_private.my_pending_invitation_details(uuid,integer),public.collab_my_pending_invitation_details(uuid,integer),zscore_private.member_directory(uuid,uuid,integer),public.collab_member_directory(uuid,uuid,integer),zscore_private.find_ownership_candidate(uuid,text),public.collab_find_ownership_candidate(uuid,text) to authenticated;
