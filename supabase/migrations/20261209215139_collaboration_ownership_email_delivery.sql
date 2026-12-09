-- Independent, bounded ownership mail claims. No delivery can change ownership.
create table zscore_private.ownership_email_deliveries(
 offer_id uuid not null references zscore_private.ownership_offers(id) on delete restrict,
 event text not null check(event in ('offered','accepted','cancelled')),
 audience text not null check(audience in ('from','to')),
 claim_id uuid not null unique default gen_random_uuid(),
 actor_id uuid not null,
 status text not null default 'claimed' check(status in ('claimed','sent','failed','unknown')),
 claimed_at timestamptz not null default now(), finished_at timestamptz,
 provider_id text check(provider_id is null or char_length(provider_id)<=250),
 primary key(offer_id,event,audience)
);
alter table zscore_private.ownership_email_deliveries enable row level security;
revoke all on zscore_private.ownership_email_deliveries from public,anon,authenticated,service_role;
create index ownership_email_actor_time_idx on zscore_private.ownership_email_deliveries(actor_id,claimed_at);
create function zscore_private.claim_ownership_email(offer_id uuid,event_name text,preferred_language text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); f zscore_private.ownership_offers%rowtype; event_at timestamptz; claims jsonb;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if $1 is null or $2 is null or $2 not in ('offered','accepted','cancelled') or $3 is null or $3 not in ('fr','en','ar') then raise exception 'invalid_input' using errcode='22023';end if;
 select * into f from zscore_private.ownership_offers x where x.id=$1 and actor in (x.offered_by,x.target_user);
 if not found then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||f.organization_id::text,0));
 select * into f from zscore_private.ownership_offers x where x.id=$1;
 if coalesce(zscore_private.org_role(f.organization_id),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 if $2='offered' then
  if actor<>f.offered_by or f.accepted_at is not null or f.cancelled_at is not null or f.expires_at<=now() or zscore_private.org_role(f.organization_id)<>'owner' then raise exception 'forbidden' using errcode='42501';end if;
  event_at:=f.created_at;
 elsif $2='accepted' then
  if actor<>f.target_user or f.accepted_at is null or zscore_private.org_role(f.organization_id)<>'owner' then raise exception 'forbidden' using errcode='42501';end if;
  event_at:=f.accepted_at;
 else
  if f.cancelled_at is null or f.accepted_at is not null then raise exception 'forbidden' using errcode='42501';end if;
  event_at:=f.cancelled_at;
 end if;
 if event_at is null or event_at<now()-interval '15 minutes' then raise exception 'forbidden' using errcode='42501';end if;
 if exists(select 1 from zscore_private.ownership_email_deliveries d where d.offer_id=$1 and d.event=$2) then
  return jsonb_build_object('status',case when (select count(*) from zscore_private.ownership_email_deliveries d where d.offer_id=$1 and d.event=$2 and d.status='sent')=2 then 'sent' else 'unknown' end);
 end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-owner-mail:'||actor::text,0));
 if (select count(*) from zscore_private.ownership_email_deliveries d where d.actor_id=actor and d.claimed_at>now()-interval '1 hour')>=30 then return jsonb_build_object('status','rate_limited');end if;
 with created as (insert into zscore_private.ownership_email_deliveries(offer_id,event,audience,actor_id) values($1,$2,'from',actor),($1,$2,'to',actor) returning claim_id)
 select jsonb_agg(claim_id) into claims from created;
 return jsonb_build_object('status','claimed','claims',claims);
end$$;
create function public.collab_claim_ownership_email(offer_id uuid,event_name text,preferred_language text)
returns jsonb language sql security invoker set search_path='' as $$select zscore_private.claim_ownership_email($1,$2,$3)$$;
revoke execute on function zscore_private.claim_ownership_email(uuid,text,text),public.collab_claim_ownership_email(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function zscore_private.claim_ownership_email(uuid,text,text),public.collab_claim_ownership_email(uuid,text,text) to authenticated;
-- Service-only payload: no email addresses are returned to browser callers.
create function public.collab_ownership_email_payload(claim_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare payload jsonb;
begin
 select jsonb_build_object('recipient',u.email,'organization',o.name,'audience',d.audience,'event',d.event,'expires_at',f.expires_at) into payload
 from zscore_private.ownership_email_deliveries d join zscore_private.ownership_offers f on f.id=d.offer_id
 join public.collab_organizations o on o.id=f.organization_id
 join auth.users u on u.id=case when d.audience='from' then f.offered_by else f.target_user end
 where d.claim_id=$1 and d.status='claimed' and d.claimed_at>now()-interval '5 minutes' and u.deleted_at is null and u.email_confirmed_at is not null and u.email is not null
 and ((d.event='offered' and f.accepted_at is null and f.cancelled_at is null and f.expires_at>now()) or (d.event='accepted' and f.accepted_at is not null) or (d.event='cancelled' and f.cancelled_at is not null and f.accepted_at is null));
 return payload;
end$$;
create function public.collab_finish_ownership_email(claim_id uuid,outcome text,provider_id text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if $2 is null or $2 not in ('sent','failed','unknown') or ($2='sent' and ($3 is null or char_length($3) not between 1 and 250)) then raise exception 'invalid_input' using errcode='22023';end if;
 update zscore_private.ownership_email_deliveries d set status=$2,finished_at=now(),provider_id=case when $2='sent' then $3 else null end where d.claim_id=$1 and d.status='claimed';
 return found;
end$$;
revoke execute on function public.collab_ownership_email_payload(uuid),public.collab_finish_ownership_email(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.collab_ownership_email_payload(uuid),public.collab_finish_ownership_email(uuid,text,text) to service_role;
