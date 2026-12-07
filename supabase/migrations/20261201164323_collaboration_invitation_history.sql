-- Administrative invitation history, never expose the secret or its digest.
create function zscore_private.list_invitations(target_org uuid,after_id uuid,page_size integer)
returns table(id uuid,recipient text,service_id uuid,org_role text,service_role text,status text,expires_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
declare actor_role text;
begin
 if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or page_size is null or page_size not between 1 and 100 then raise exception 'invalid_input' using errcode='22023';end if;
 actor_role:=zscore_private.org_role(target_org);
 if coalesce(actor_role,'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 return query select i.id,i.email,i.service_id,i.org_role,i.service_role,
 case when i.accepted_at is not null then 'accepted' when i.revoked_at is not null then 'revoked' when i.expires_at<=now() then 'expired' else 'pending' end,i.expires_at
 from zscore_private.invitations i
 where i.organization_id=target_org and (actor_role='owner' or i.org_role='member') and (after_id is null or i.id>after_id)
 order by i.id limit page_size;
end$$;
create function public.collab_list_invitations(target_org uuid,after_id uuid,page_size integer)
returns table(id uuid,recipient text,service_id uuid,org_role text,service_role text,status text,expires_at timestamptz)
language sql stable security invoker set search_path='' as $$select * from zscore_private.list_invitations(target_org,after_id,page_size)$$;
revoke execute on function zscore_private.list_invitations(uuid,uuid,integer),public.collab_list_invitations(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function zscore_private.list_invitations(uuid,uuid,integer),public.collab_list_invitations(uuid,uuid,integer) to authenticated;
create index invitations_org_id_idx on zscore_private.invitations(organization_id,id);
