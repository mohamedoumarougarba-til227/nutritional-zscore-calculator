-- Audited role defaults only for new service assignments created by invitation acceptance.
-- No backfill, no clinical gate change, no implicit backup grants; original ACL and checks preserved.
CREATE OR REPLACE FUNCTION zscore_private.accept_invitation(invitation_id uuid, token_hex text, profile_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); item zscore_private.invitations%rowtype; member public.collab_org_memberships%rowtype; service_member public.collab_service_memberships%rowtype; confirmed_email text; target_org uuid; h bytea; initial_permissions jsonb; initial_org_revision bigint; initial_service_revision bigint;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'mfa_required' using errcode='42501';end if;
 if invitation_id is null or token_hex is null or token_hex !~ '^[0-9a-f]{64}$' or profile_name is null or char_length(trim(profile_name)) not between 1 and 100 then raise exception 'invalid_invitation' using errcode='22023';end if;
 h:=sha256(decode(token_hex,'hex'));
 select i.organization_id into target_org from zscore_private.invitations i where i.id=invitation_id and i.token_hash=h;
 if target_org is null then raise exception 'invalid_or_expired_invitation' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 select * into item from zscore_private.invitations i where i.id=invitation_id and i.token_hash=h for update;
 select lower(trim(u.email)) into confirmed_email from auth.users u where u.id=actor and u.email_confirmed_at is not null and u.email_change='' ;
 -- email_change can be null on fresh users; use current verified address only.
 if confirmed_email is null then select lower(trim(u.email)) into confirmed_email from auth.users u where u.id=actor and u.email_confirmed_at is not null and coalesce(u.email_change,'')='';end if;
 if item.id is null or confirmed_email is distinct from item.email then raise exception 'invalid_or_expired_invitation' using errcode='42501';end if;
 if item.accepted_by=actor and item.accepted_at is not null then
  if zscore_private.org_role(item.organization_id) is null then raise exception 'invalid_or_expired_invitation' using errcode='42501';end if;
  return item.organization_id;
 end if;
 if item.revoked_at is not null or item.accepted_at is not null or item.expires_at<=now() then raise exception 'invalid_or_expired_invitation' using errcode='42501';end if;
 -- The inviting member must still hold sufficient authority, even after invitation creation.
 if not exists(select 1 from public.collab_org_memberships m join public.collab_organizations o on o.id=m.organization_id where m.organization_id=item.organization_id and m.user_id=item.invited_by and m.status='active' and o.verification_status<>'suspended' and (m.role='owner' or (m.role='admin' and item.org_role='member'))) then raise exception 'invalid_or_expired_invitation' using errcode='42501';end if;
 select * into member from public.collab_org_memberships where organization_id=item.organization_id and user_id=actor for update;
 if found then
  -- No reactivation or role change through invitations. Explicit administration required.
  if member.status<>'active' or member.role<>item.org_role then raise exception 'membership_conflict' using errcode='23505';end if;
 end if;
 if item.service_id is not null then
  if not zscore_private.service_active(item.organization_id,item.service_id) then raise exception 'invalid_or_expired_invitation' using errcode='42501';end if;
  select * into service_member from public.collab_service_memberships where service_id=item.service_id and user_id=actor for update;
  if found and (service_member.status<>'active' or service_member.role<>item.service_role) then raise exception 'membership_conflict' using errcode='23505';end if;
 end if;
 insert into public.collab_profiles(user_id,display_name) values(actor,trim(profile_name)) on conflict(user_id) do nothing;
 insert into public.collab_org_memberships(organization_id,user_id,role) values(item.organization_id,actor,item.org_role) on conflict(organization_id,user_id) do nothing;
 if item.service_id is not null then
  insert into public.collab_service_memberships(organization_id,service_id,user_id,role) values(item.organization_id,item.service_id,actor,item.service_role) on conflict(service_id,user_id) do nothing returning revision into initial_service_revision;
  -- Only a newly created assignment receives explicit defaults from the invited role.
  -- Replays, existing assignments, reactivations and organization-only invitations never grant permissions.
  if found then
   select m.revision into strict initial_org_revision from public.collab_org_memberships m where m.organization_id=item.organization_id and m.user_id=actor and m.status='active';
   initial_permissions:=jsonb_build_object('read_own',true,'read_all',item.service_role in ('reader','manager'),'contribute',item.service_role in ('contributor','manager'),'review',item.service_role='manager','export',false,'restore',false);
   insert into zscore_private.clinical_authorizations(organization_id,service_id,user_id,org_revision,service_revision,read_own,read_all,contribute,review,export_data,restore_data,revision,granted_by)
   values(item.organization_id,item.service_id,actor,initial_org_revision,initial_service_revision,true,item.service_role in ('reader','manager'),item.service_role in ('contributor','manager'),item.service_role='manager',false,false,1,item.invited_by);
   insert into zscore_private.membership_changes(actor_id,request_id,organization_id,target_user,service_id,payload,old_state,new_state,result_revision)
   values(item.invited_by,md5('invitation-default-permissions:'||item.id::text)::uuid,item.organization_id,actor,item.service_id,
   jsonb_build_object('kind','clinical','source','invitation_role_defaults','invitation_id',item.id,'org',item.organization_id,'service',item.service_id,'user',actor,'permissions',initial_permissions,'expected',0,'reason','Invitation service role defaults'),null,initial_permissions,1);
  end if;
 end if;
 update zscore_private.invitations set accepted_at=now(),accepted_by=actor where id=item.id;
 insert into zscore_private.invitation_events(invitation_id,actor_id,event_type) values(item.id,actor,'accepted');
 return item.organization_id;
end$function$;
