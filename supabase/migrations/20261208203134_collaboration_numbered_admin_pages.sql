-- Numbered administrative pages; fixed size, existing tenant and session boundaries.
create function zscore_private.member_directory_page(target_org uuid,requested_page integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare total bigint; actual_page bigint; offset_rows bigint; cursor_id uuid; payload jsonb;
begin
 if auth.uid() is null or not zscore_private.session_ok(true) or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 if requested_page is null or requested_page<1 then raise exception 'invalid_input' using errcode='22023';end if;
 select count(*) into total from public.collab_org_memberships m where m.organization_id=target_org;
 actual_page:=least(requested_page::bigint,greatest(1,(total+4)/5));
 offset_rows:=(actual_page-1)*5;
 if offset_rows>0 then select m.user_id into cursor_id from public.collab_org_memberships m where m.organization_id=target_org order by m.user_id offset (offset_rows-1) limit 1;end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.user_id),'[]'::jsonb) into payload from zscore_private.member_directory(target_org,cursor_id,5) x;
 return jsonb_build_object('page',actual_page,'total',total,'rows',payload);
end$$;
create function public.collab_member_directory_page(target_org uuid,requested_page integer)
returns jsonb language sql stable security invoker set search_path='' as $$select zscore_private.member_directory_page(target_org,requested_page)$$;
create function zscore_private.invitation_numbered_page(target_org uuid,requested_page integer,history boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor_role text; total bigint; actual_page bigint; payload jsonb;
begin
 if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 actor_role:=zscore_private.org_role(target_org);
 if coalesce(actor_role,'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 if requested_page is null or requested_page<1 or history is null then raise exception 'invalid_input' using errcode='22023';end if;
 select count(*) into total from zscore_private.invitations i where i.organization_id=target_org and (actor_role='owner' or i.org_role='member') and (i.accepted_at is not null or i.revoked_at is not null or i.expires_at<=now())=history;
 actual_page:=least(requested_page::bigint,greatest(1,(total+4)/5));
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) into payload from (
 select i.id,i.email as recipient,i.service_id,i.org_role,i.service_role,
 case when i.accepted_at is not null then 'accepted' when i.revoked_at is not null then 'revoked' when i.expires_at<=now() then 'expired' else 'pending' end as status,i.expires_at
 from zscore_private.invitations i where i.organization_id=target_org and (actor_role='owner' or i.org_role='member') and (i.accepted_at is not null or i.revoked_at is not null or i.expires_at<=now())=history
 order by i.id offset ((actual_page-1)*5) limit 5) x;
 return jsonb_build_object('page',actual_page,'total',total,'rows',payload);
end$$;
create function public.collab_invitation_numbered_page(target_org uuid,requested_page integer,history boolean)
returns jsonb language sql stable security invoker set search_path='' as $$select zscore_private.invitation_numbered_page(target_org,requested_page,history)$$;
revoke execute on function zscore_private.member_directory_page(uuid,integer),public.collab_member_directory_page(uuid,integer),zscore_private.invitation_numbered_page(uuid,integer,boolean),public.collab_invitation_numbered_page(uuid,integer,boolean) from public,anon,authenticated,service_role;
grant execute on function zscore_private.member_directory_page(uuid,integer),public.collab_member_directory_page(uuid,integer),zscore_private.invitation_numbered_page(uuid,integer,boolean),public.collab_invitation_numbered_page(uuid,integer,boolean) to authenticated;
