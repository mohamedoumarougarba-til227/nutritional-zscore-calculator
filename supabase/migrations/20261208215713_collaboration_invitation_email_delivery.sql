-- Business invitation email: one delivery claim per invitation, no plaintext code stored.
create table zscore_private.invitation_email_deliveries (
 invitation_id uuid primary key references zscore_private.invitations(id),
 claim_id uuid not null unique default gen_random_uuid(),
 actor_id uuid not null,
 status text not null default 'claimed' check(status in ('claimed','sent','failed','unknown')),
 claimed_at timestamptz not null default now(),
 finished_at timestamptz,
 provider_id text check(provider_id is null or char_length(provider_id)<=250)
);
alter table zscore_private.invitation_email_deliveries enable row level security;
revoke all on zscore_private.invitation_email_deliveries from public,anon,authenticated;
create index invitation_email_actor_time on zscore_private.invitation_email_deliveries(actor_id,claimed_at);
create function zscore_private.claim_invitation_email(invitation_id uuid,token_hex text,preferred_language text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); inv zscore_private.invitations%rowtype; delivery zscore_private.invitation_email_deliveries%rowtype; org_name text; svc_name text; lang text;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if invitation_id is null or token_hex is null or token_hex !~ '^[0-9a-f]{64}$' or preferred_language is null or preferred_language not in ('fr','en','ar') then raise exception 'invalid_input' using errcode='22023';end if;
 select * into inv from zscore_private.invitations i where i.id=$1 and i.invited_by=actor;
 if not found then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||inv.organization_id::text,0));
 select * into inv from zscore_private.invitations i where i.id=$1 and i.invited_by=actor;
 if not found or inv.token_hash<>sha256(decode(token_hex,'hex')) or inv.accepted_at is not null or inv.revoked_at is not null or inv.expires_at<=now() or not zscore_private.can_invite(inv.organization_id,inv.org_role) or (inv.service_id is not null and not zscore_private.service_active(inv.organization_id,inv.service_id)) then raise exception 'forbidden' using errcode='42501';end if;
 select * into delivery from zscore_private.invitation_email_deliveries d where d.invitation_id=$1;
 if found then return jsonb_build_object('status',case when delivery.status='claimed' then 'unknown' else delivery.status end);end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-invite-mail:'||actor::text,0));
 if (select count(*) from zscore_private.invitation_email_deliveries d where d.actor_id=actor and d.claimed_at>now()-interval '1 hour')>=20 then return jsonb_build_object('status','rate_limited');end if;
 select o.name into org_name from public.collab_organizations o where o.id=inv.organization_id;
 select s.name into svc_name from public.collab_services s where s.id=inv.service_id and s.organization_id=inv.organization_id;
 select case when u.raw_user_meta_data->>'language' in ('fr','en','ar') then u.raw_user_meta_data->>'language' else null end into lang from auth.users u where lower(u.email)=inv.email and u.deleted_at is null limit 1;
 insert into zscore_private.invitation_email_deliveries(invitation_id,actor_id) values(inv.id,actor) returning * into delivery;
 return jsonb_build_object('status','claimed','claim_id',delivery.claim_id,'recipient',inv.email,'organization',org_name,'service',svc_name,'language',coalesce(lang,preferred_language),'expires_at',inv.expires_at);
end $$;
create function public.collab_claim_invitation_email(invitation_id uuid,token_hex text,preferred_language text)
returns jsonb language sql security invoker set search_path='' as $$select zscore_private.claim_invitation_email($1,$2,$3)$$;
revoke all on function zscore_private.claim_invitation_email(uuid,text,text),public.collab_claim_invitation_email(uuid,text,text) from public,anon;
grant execute on function zscore_private.claim_invitation_email(uuid,text,text),public.collab_claim_invitation_email(uuid,text,text) to authenticated;
create function zscore_private.finish_invitation_email(claim_id uuid,outcome text,provider_id text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if outcome is null or outcome not in ('sent','failed','unknown') or (outcome='sent' and (provider_id is null or char_length(provider_id) not between 1 and 250)) then raise exception 'invalid_input' using errcode='22023';end if;
 update zscore_private.invitation_email_deliveries d set status=outcome,finished_at=now(),provider_id=case when outcome='sent' then $3 else null end where d.claim_id=$1 and d.status='claimed';
 return found;
end $$;
create function public.collab_finish_invitation_email(claim_id uuid,outcome text,provider_id text)
returns boolean language sql security invoker set search_path='' as $$select zscore_private.finish_invitation_email($1,$2,$3)$$;
revoke all on function zscore_private.finish_invitation_email(uuid,text,text),public.collab_finish_invitation_email(uuid,text,text) from public,anon,authenticated;
grant execute on function zscore_private.finish_invitation_email(uuid,text,text),public.collab_finish_invitation_email(uuid,text,text) to service_role;
