-- Chronological history uses a separate RPC to preserve the previous UUID-ordered API.
create index invitations_org_created_id_idx on zscore_private.invitations(organization_id,created_at desc,id desc);
create function zscore_private.invitation_recent_history_page(target_org uuid,requested_page integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor_role text; total bigint; actual_page bigint; payload jsonb;
begin
 if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 actor_role:=zscore_private.org_role(target_org);
 if coalesce(actor_role,'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 if requested_page is null or requested_page<1 then raise exception 'invalid_input' using errcode='22023';end if;
 select count(*) into total from zscore_private.invitations i where i.organization_id=target_org and (actor_role='owner' or i.org_role='member') and (i.accepted_at is not null or i.revoked_at is not null or i.expires_at<=now());
 actual_page:=least(requested_page::bigint,greatest(1,(total+4)/5));
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id desc),'[]'::jsonb) into payload from (
 select i.id,i.email as recipient,i.service_id,i.org_role,i.service_role,i.created_at,
 case when i.accepted_at is not null then 'accepted' when i.revoked_at is not null and exists(select 1 from zscore_private.invitation_events e where e.invitation_id=i.id and e.event_type='declined') then 'declined' when i.revoked_at is not null then 'revoked' else 'expired' end as status,i.expires_at
 from zscore_private.invitations i where i.organization_id=target_org and (actor_role='owner' or i.org_role='member') and (i.accepted_at is not null or i.revoked_at is not null or i.expires_at<=now())
 order by i.created_at desc,i.id desc offset ((actual_page-1)*5) limit 5) x;
 return jsonb_build_object('page',actual_page,'total',total,'rows',payload);
end$$;
create function public.collab_invitation_recent_history_page(target_org uuid,requested_page integer)
returns jsonb language sql stable security invoker set search_path='' as $$select zscore_private.invitation_recent_history_page(target_org,requested_page)$$;
revoke execute on function zscore_private.invitation_recent_history_page(uuid,integer),public.collab_invitation_recent_history_page(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function zscore_private.invitation_recent_history_page(uuid,integer),public.collab_invitation_recent_history_page(uuid,integer) to authenticated;
