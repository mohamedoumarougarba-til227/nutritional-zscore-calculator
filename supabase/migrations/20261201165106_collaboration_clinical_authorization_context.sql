-- Read only the configuration needed for explicit clinical authorization.
create function zscore_private.clinical_authorization_context(target_org uuid,target_service uuid,target_user uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); actor_role text; m public.collab_org_memberships%rowtype; s public.collab_service_memberships%rowtype; c zscore_private.clinical_authorizations%rowtype; stale boolean;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_user is null then raise exception 'invalid_input' using errcode='22023';end if;
 actor_role:=zscore_private.org_role(target_org);
 if coalesce(actor_role,'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 select * into m from public.collab_org_memberships where organization_id=target_org and user_id=target_user;
 select * into s from public.collab_service_memberships where organization_id=target_org and service_id=target_service and user_id=target_user;
 if m.user_id is null or s.user_id is null or m.status<>'active' or s.status<>'active' or (actor_role='admin' and (m.role<>'member' or actor=target_user)) then raise exception 'forbidden' using errcode='42501';end if;
 select * into c from zscore_private.clinical_authorizations where organization_id=target_org and service_id=target_service and user_id=target_user;
 stale:=c.user_id is not null and (c.org_revision<>m.revision or c.service_revision<>s.revision);
 return jsonb_build_object('org_revision',m.revision,'service_revision',s.revision,'authorization_revision',coalesce(c.revision,0),'stale',stale,
 'permissions',jsonb_build_object('read_own',coalesce(c.read_own and not stale,false),'read_all',coalesce(c.read_all and not stale,false),'contribute',coalesce(c.contribute and not stale,false),'review',coalesce(c.review and not stale,false),'export',coalesce(c.export_data and not stale,false),'restore',coalesce(c.restore_data and not stale,false)),
 'ceilings',jsonb_build_object('read_own',true,'read_all',not(s.role='contributor' and m.role='member'),'contribute',s.role in ('manager','contributor'),'review',s.role='manager' or m.role in ('owner','admin'),'export',m.role in ('owner','admin'),'restore',m.role in ('owner','admin')));
end$$;
create function public.collab_clinical_authorization_context(target_org uuid,target_service uuid,target_user uuid) returns jsonb language sql stable security invoker set search_path='' as $$select zscore_private.clinical_authorization_context(target_org,target_service,target_user)$$;
-- Preserve the original audited write implementation as an internal helper.
-- The same tenant lock serializes membership changes, authorization and ownership transfer.
create function zscore_private.set_clinical_authorization_checked(target_org uuid,target_service uuid,target_user uuid,permissions jsonb,expected_revision bigint,expected_org_revision bigint,expected_service_revision bigint,reason text,request_key uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare context jsonb;
begin
 if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_user is null or expected_org_revision is null or expected_service_revision is null or expected_org_revision<1 or expected_service_revision<1 then raise exception 'invalid_input' using errcode='22023';end if;
 if coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 context:=zscore_private.clinical_authorization_context(target_org,target_service,target_user);
 if (context->>'org_revision')::bigint<>expected_org_revision or (context->>'service_revision')::bigint<>expected_service_revision then raise exception 'membership_revision_conflict' using errcode='40001';end if;
 return zscore_private.set_clinical_authorization(target_org,target_service,target_user,permissions,expected_revision,reason,request_key);
end$$;
create function public.collab_set_clinical_authorization_checked(target_org uuid,target_service uuid,target_user uuid,permissions jsonb,expected_revision bigint,expected_org_revision bigint,expected_service_revision bigint,reason text,request_key uuid) returns bigint language sql security invoker set search_path='' as $$select zscore_private.set_clinical_authorization_checked(target_org,target_service,target_user,permissions,expected_revision,expected_org_revision,expected_service_revision,reason,request_key)$$;
revoke execute on function public.collab_set_clinical_authorization(uuid,uuid,uuid,jsonb,bigint,text,uuid),zscore_private.set_clinical_authorization(uuid,uuid,uuid,jsonb,bigint,text,uuid) from public,anon,authenticated,service_role;
revoke execute on function zscore_private.clinical_authorization_context(uuid,uuid,uuid),public.collab_clinical_authorization_context(uuid,uuid,uuid),zscore_private.set_clinical_authorization_checked(uuid,uuid,uuid,jsonb,bigint,bigint,bigint,text,uuid),public.collab_set_clinical_authorization_checked(uuid,uuid,uuid,jsonb,bigint,bigint,bigint,text,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.clinical_authorization_context(uuid,uuid,uuid),public.collab_clinical_authorization_context(uuid,uuid,uuid),zscore_private.set_clinical_authorization_checked(uuid,uuid,uuid,jsonb,bigint,bigint,bigint,text,uuid),public.collab_set_clinical_authorization_checked(uuid,uuid,uuid,jsonb,bigint,bigint,bigint,text,uuid) to authenticated;
