-- Invitation boundary: no public invitation table or raw invitation tokens.
-- The client generates 32 cryptographically random bytes; creation submits their SHA-256 hex digest.
-- Delivery of the token by email is a separate, not yet enabled workflow.
create table zscore_private.invitations (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.collab_organizations(id) on delete restrict,
 service_id uuid,
 email text not null check(char_length(email) between 3 and 254),
 org_role text not null check(org_role in ('admin','member')),
 service_role text check(service_role in ('manager','contributor','reader')),
 token_hash bytea not null unique check(octet_length(token_hash)=32),
 invited_by uuid not null references auth.users(id) on delete restrict,
 request_id uuid not null,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 accepted_at timestamptz,
 accepted_by uuid references auth.users(id) on delete restrict,
 revoked_at timestamptz,
 unique(invited_by,request_id),
 foreign key(organization_id,service_id) references public.collab_services(organization_id,id) on delete restrict,
 check((service_id is null)=(service_role is null)),
 check((accepted_at is null)=(accepted_by is null)),
 check(not(accepted_at is not null and revoked_at is not null)),
 check(expires_at>created_at)
);
create index invitations_org_service_idx on zscore_private.invitations(organization_id,service_id);
create index invitations_org_email_idx on zscore_private.invitations(organization_id,email);
create index invitations_accepted_by_idx on zscore_private.invitations(accepted_by);
alter table zscore_private.invitations enable row level security;
create policy invitations_no_direct_client on zscore_private.invitations for all to authenticated using(false) with check(false);
revoke all on table zscore_private.invitations from public,anon,authenticated,service_role;
-- Separate private log: never log address or token/hash.
create table zscore_private.invitation_events (
 id bigint generated always as identity primary key,
 invitation_id uuid not null references zscore_private.invitations(id) on delete restrict,
 actor_id uuid not null,
 event_type text not null check(event_type in ('created','accepted','revoked')),
 occurred_at timestamptz not null default now(),
 unique(invitation_id,event_type)
);
alter table zscore_private.invitation_events enable row level security;
create policy invitation_events_no_client on zscore_private.invitation_events for all to authenticated using(false) with check(false);
revoke all on table zscore_private.invitation_events from public,anon,authenticated,service_role;
create function zscore_private.can_invite(target_org uuid,requested_org_role text) returns boolean
language sql stable security invoker set search_path='' as $$
 select coalesce(zscore_private.org_role(target_org)='owner' or (zscore_private.org_role(target_org)='admin' and requested_org_role='member'),false)
$$;
create function zscore_private.create_invitation(target_org uuid,target_service uuid,recipient text,requested_org_role text,requested_service_role text,digest_hex text,request_key uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); normalized text; prior zscore_private.invitations%rowtype; new_id uuid; h bytea;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'mfa_required' using errcode='42501';end if;
 if target_org is null or request_key is null or recipient is null or octet_length(recipient)>1024 or requested_org_role is null or requested_org_role not in ('admin','member') or (target_service is null)<>(requested_service_role is null) or (requested_service_role is not null and requested_service_role not in ('manager','contributor','reader')) or digest_hex is null or digest_hex !~ '^[0-9a-f]{64}$' then raise exception 'invalid_invitation' using errcode='22023';end if;
 normalized:=lower(trim(recipient));
 if char_length(normalized) not between 3 and 254 or normalized !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then raise exception 'invalid_invitation' using errcode='22023';end if;
 h:=decode(digest_hex,'hex');
 -- Lock per organization; all future membership mutators must acquire the same lock.
 if not zscore_private.can_invite(target_org,requested_org_role) then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 if not zscore_private.can_invite(target_org,requested_org_role) then raise exception 'forbidden' using errcode='42501';end if;
 if target_service is not null and not exists(select 1 from public.collab_services where organization_id=target_org and id=target_service) then raise exception 'invalid_invitation' using errcode='22023';end if;
 select * into prior from zscore_private.invitations where invited_by=actor and request_id=request_key;
 if found then
  if prior.organization_id<>target_org or prior.service_id is distinct from target_service or prior.email<>normalized or prior.org_role<>requested_org_role or prior.service_role is distinct from requested_service_role or prior.token_hash<>h then raise exception 'request_conflict' using errcode='23505';end if;
  return prior.id;
 end if;
 -- Provisional anti-abuse bounds; no delivery email is sent by this function.
 if (select count(*) from zscore_private.invitations where organization_id=target_org and created_at>now()-interval '1 hour')>=30 then raise exception 'invitation_rate_limit' using errcode='54000';end if;
 if exists(select 1 from zscore_private.invitations where organization_id=target_org and email=normalized and service_id is not distinct from target_service and accepted_at is null and revoked_at is null and expires_at>now()) then raise exception 'invitation_already_pending' using errcode='23505';end if;
 insert into zscore_private.invitations(organization_id,service_id,email,org_role,service_role,token_hash,invited_by,request_id,expires_at)
 values(target_org,target_service,normalized,requested_org_role,requested_service_role,h,actor,request_key,now()+interval '48 hours') returning id into new_id;
 insert into zscore_private.invitation_events(invitation_id,actor_id,event_type) values(new_id,actor,'created');
 return new_id;
end$$;
create function zscore_private.accept_invitation(invitation_id uuid,token_hex text,profile_name text) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); item zscore_private.invitations%rowtype; member public.collab_org_memberships%rowtype; service_member public.collab_service_memberships%rowtype; confirmed_email text; target_org uuid; h bytea;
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
  select * into service_member from public.collab_service_memberships where service_id=item.service_id and user_id=actor for update;
  if found and (service_member.status<>'active' or service_member.role<>item.service_role) then raise exception 'membership_conflict' using errcode='23505';end if;
 end if;
 insert into public.collab_profiles(user_id,display_name) values(actor,trim(profile_name)) on conflict(user_id) do nothing;
 insert into public.collab_org_memberships(organization_id,user_id,role) values(item.organization_id,actor,item.org_role) on conflict(organization_id,user_id) do nothing;
 if item.service_id is not null then
  insert into public.collab_service_memberships(organization_id,service_id,user_id,role) values(item.organization_id,item.service_id,actor,item.service_role) on conflict(service_id,user_id) do nothing;
 end if;
 update zscore_private.invitations set accepted_at=now(),accepted_by=actor where id=item.id;
 insert into zscore_private.invitation_events(invitation_id,actor_id,event_type) values(item.id,actor,'accepted');
 return item.organization_id;
end$$;
create function zscore_private.revoke_invitation(target_org uuid,invitation_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); item zscore_private.invitations%rowtype;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'mfa_required' using errcode='42501';end if;
 if target_org is null or invitation_id is null or coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 select * into item from zscore_private.invitations i where i.id=invitation_id and i.organization_id=target_org for update;
 if item.id is null or not zscore_private.can_invite(target_org,item.org_role) then raise exception 'forbidden' using errcode='42501';end if;
 if item.accepted_at is not null then raise exception 'invitation_already_accepted' using errcode='23505';end if;
 if item.revoked_at is not null then return true;end if;
 update zscore_private.invitations set revoked_at=now() where id=item.id;
 insert into zscore_private.invitation_events(invitation_id,actor_id,event_type) values(item.id,actor,'revoked');
 return true;
end$$;
create function public.collab_create_invitation(target_org uuid,target_service uuid,recipient text,requested_org_role text,requested_service_role text,digest_hex text,request_key uuid) returns uuid language sql security invoker set search_path='' as $$select zscore_private.create_invitation(target_org,target_service,recipient,requested_org_role,requested_service_role,digest_hex,request_key)$$;
create function public.collab_accept_invitation(invitation_id uuid,token_hex text,profile_name text) returns uuid language sql security invoker set search_path='' as $$select zscore_private.accept_invitation(invitation_id,token_hex,profile_name)$$;
create function public.collab_revoke_invitation(target_org uuid,invitation_id uuid) returns boolean language sql security invoker set search_path='' as $$select zscore_private.revoke_invitation(target_org,invitation_id)$$;
revoke execute on function zscore_private.can_invite(uuid,text),zscore_private.create_invitation(uuid,uuid,text,text,text,text,uuid),zscore_private.accept_invitation(uuid,text,text),zscore_private.revoke_invitation(uuid,uuid),public.collab_create_invitation(uuid,uuid,text,text,text,text,uuid),public.collab_accept_invitation(uuid,text,text),public.collab_revoke_invitation(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.create_invitation(uuid,uuid,text,text,text,text,uuid),zscore_private.accept_invitation(uuid,text,text),zscore_private.revoke_invitation(uuid,uuid),public.collab_create_invitation(uuid,uuid,text,text,text,text,uuid),public.collab_accept_invitation(uuid,text,text),public.collab_revoke_invitation(uuid,uuid) to authenticated;
