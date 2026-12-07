-- Fresh membership revisions for an explicit ownership offer; no mutation.
create function zscore_private.ownership_offer_context(target_org uuid,target_user uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); owner_rev bigint; candidate_rev bigint;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_user is null or target_user=actor then raise exception 'invalid_input' using errcode='22023';end if;
 if zscore_private.org_role(target_org) is distinct from 'owner' then raise exception 'forbidden' using errcode='42501';end if;
 select revision into owner_rev from public.collab_org_memberships where organization_id=target_org and user_id=actor and role='owner' and status='active';
 select revision into candidate_rev from public.collab_org_memberships where organization_id=target_org and user_id=target_user and role='admin' and status='active';
 if owner_rev is null or candidate_rev is null then raise exception 'forbidden' using errcode='42501';end if;
 return jsonb_build_object('owner_revision',owner_rev,'target_revision',candidate_rev);
end$$;
create function public.collab_ownership_offer_context(target_org uuid,target_user uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select zscore_private.ownership_offer_context(target_org,target_user)$$;
revoke execute on function zscore_private.ownership_offer_context(uuid,uuid),public.collab_ownership_offer_context(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.ownership_offer_context(uuid,uuid),public.collab_ownership_offer_context(uuid,uuid) to authenticated;
