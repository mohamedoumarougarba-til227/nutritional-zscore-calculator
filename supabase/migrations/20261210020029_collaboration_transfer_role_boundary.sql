-- Restrict ownership transfer administration to current organization owners/admins.
-- No changes to organization data, clinical gate or invitation inbox.
CREATE OR REPLACE FUNCTION zscore_private.list_ownership_offers(target_org uuid, page_size integer)
 RETURNS TABLE(id uuid, organization_id uuid, offered_by uuid, target_user uuid, expires_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or not zscore_private.session_ok(true) or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 if page_size is null or page_size not between 1 and 50 then raise exception 'invalid_page_size' using errcode='22023';end if;
 return query select f.id,f.organization_id,f.offered_by,f.target_user,f.expires_at from zscore_private.ownership_offers f where f.organization_id=target_org and (f.offered_by=auth.uid() or f.target_user=auth.uid()) and f.accepted_at is null and f.cancelled_at is null and f.expires_at>now() order by f.created_at desc,f.id limit page_size;
end$function$;

CREATE OR REPLACE FUNCTION zscore_private.resolve_ownership(offer_id uuid, decision text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); item zscore_private.ownership_offers%rowtype; a public.collab_org_memberships%rowtype; b public.collab_org_memberships%rowtype; target_org uuid;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'mfa_required' using errcode='42501';end if;
 if offer_id is null or decision is null or decision not in ('accept','cancel') then raise exception 'invalid_ownership_decision' using errcode='22023';end if;
 select organization_id into target_org from zscore_private.ownership_offers where id=offer_id and (offered_by=actor or target_user=actor);
 if target_org is null then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 select * into item from zscore_private.ownership_offers where id=offer_id for update;
 if decision='cancel' then
  if item.accepted_at is not null or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
  if item.cancelled_at is null then update zscore_private.ownership_offers set cancelled_at=now() where id=offer_id;end if;
  return target_org;
 end if;
 if actor<>item.target_user then raise exception 'forbidden' using errcode='42501';end if;
 if item.accepted_at is not null then
  if zscore_private.org_role(target_org) is distinct from 'owner' then raise exception 'forbidden' using errcode='42501';end if;
  return target_org;
 end if;
 if item.cancelled_at is not null or item.expires_at<=now() or zscore_private.org_role(target_org) is distinct from 'admin' then raise exception 'invalid_or_expired_offer' using errcode='42501';end if;
 select * into a from public.collab_org_memberships where organization_id=target_org and user_id=item.offered_by for update;
 select * into b from public.collab_org_memberships where organization_id=target_org and user_id=actor for update;
 if a.role<>'owner' or a.status<>'active' or b.role<>'admin' or b.status<>'active' or a.revision<>item.owner_revision or b.revision<>item.target_revision then raise exception 'membership_revision_conflict' using errcode='40001';end if;
 -- Demotion followed by promotion in same transaction; unique owner index prevents two owners.
 update public.collab_org_memberships set role='admin',revision=revision+1 where organization_id=target_org and user_id=item.offered_by;
 update public.collab_org_memberships set role='owner',revision=revision+1 where organization_id=target_org and user_id=actor;
 update zscore_private.ownership_offers set accepted_at=now() where id=offer_id;
 return target_org;
end$function$;
