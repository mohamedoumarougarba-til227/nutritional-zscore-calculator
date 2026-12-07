-- Separate technical roles from clinical rights; cloud clinical features remain disabled.
create table zscore_private.clinical_gate (
 singleton boolean primary key default true check(singleton),
 synthetic_enabled boolean not null default false
);
insert into zscore_private.clinical_gate(singleton,synthetic_enabled) values(true,false);
create table zscore_private.clinical_authorizations (
 organization_id uuid not null,
 service_id uuid not null,
 user_id uuid not null,
 org_revision bigint not null,
 service_revision bigint not null,
 read_own boolean not null,
 read_all boolean not null,
 contribute boolean not null,
 review boolean not null,
 export_data boolean not null,
 restore_data boolean not null,
 revision bigint not null check(revision>0),
 granted_by uuid not null,
 updated_at timestamptz not null default now(),
 primary key(service_id,user_id),
 foreign key(organization_id,service_id) references public.collab_services(organization_id,id) on delete restrict,
 foreign key(organization_id,user_id) references public.collab_org_memberships(organization_id,user_id) on delete restrict,
 foreign key(service_id,user_id) references public.collab_service_memberships(service_id,user_id) on delete restrict
);
create index clinical_authorizations_org_service_idx on zscore_private.clinical_authorizations(organization_id,service_id);
create index clinical_authorizations_org_user_idx on zscore_private.clinical_authorizations(organization_id,user_id);
alter table zscore_private.clinical_gate enable row level security;
alter table zscore_private.clinical_authorizations enable row level security;
create policy clinical_gate_no_client on zscore_private.clinical_gate for all to authenticated using(false) with check(false);
create policy clinical_authorizations_no_client on zscore_private.clinical_authorizations for all to authenticated using(false) with check(false);
revoke all on table zscore_private.clinical_gate,zscore_private.clinical_authorizations from public,anon,authenticated,service_role;
-- Both active memberships and the exact revisions at authorization time are required.
-- No data operation is authorized by this helper while the server-side gate is closed.
create function zscore_private.clinical_allowed(target_org uuid,target_service uuid,permission text) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select case permission when 'read_own' then c.read_own or c.read_all when 'read_all' then c.read_all when 'contribute' then c.contribute when 'review' then c.review when 'export' then c.export_data when 'restore' then c.restore_data else false end
 from zscore_private.clinical_authorizations c
 join public.collab_org_memberships m on m.organization_id=c.organization_id and m.user_id=c.user_id and m.revision=c.org_revision
 join public.collab_service_memberships s on s.organization_id=c.organization_id and s.service_id=c.service_id and s.user_id=c.user_id and s.revision=c.service_revision
 where c.organization_id=target_org and c.service_id=target_service and c.user_id=(select auth.uid()) and m.status='active' and s.status='active'
 and zscore_private.org_role(target_org) is not null and (select zscore_private.session_ok(true))
 and (select synthetic_enabled from zscore_private.clinical_gate where singleton)),false)
$$;
-- Exact boolean payload, explicit reason, current membership and role ceiling.
-- Owner can explicitly authorize own clinical rights; no implicit right. Admin only ordinary members.
create function zscore_private.set_clinical_authorization(target_org uuid,target_service uuid,target_user uuid,permissions jsonb,expected_revision bigint,reason text,request_key uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); actor_role text; m public.collab_org_memberships%rowtype; s public.collab_service_memberships%rowtype; prior zscore_private.clinical_authorizations%rowtype; replay zscore_private.membership_changes%rowtype; payload jsonb; rev bigint; k text; own_read boolean; all_read boolean; write_ok boolean; review_ok boolean; export_ok boolean; restore_ok boolean;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'mfa_required' using errcode='42501';end if;
 if target_org is null or target_service is null or target_user is null or request_key is null or expected_revision is null or expected_revision<0 or reason is null or octet_length(reason)>2000 or char_length(trim(reason)) not between 1 and 500 or permissions is null or jsonb_typeof(permissions)<>'object' or pg_column_size(permissions)>1024 then raise exception 'invalid_clinical_permissions' using errcode='22023';end if;
 if (select count(*) from jsonb_object_keys(permissions))<>6 then raise exception 'invalid_clinical_permissions' using errcode='22023';end if;
 foreach k in array array['read_own','read_all','contribute','review','export','restore'] loop
  if jsonb_typeof(permissions->k) is distinct from 'boolean' then raise exception 'invalid_clinical_permissions' using errcode='22023';end if;
 end loop;
 own_read:=(permissions->>'read_own')::boolean;all_read:=(permissions->>'read_all')::boolean;write_ok:=(permissions->>'contribute')::boolean;review_ok:=(permissions->>'review')::boolean;export_ok:=(permissions->>'export')::boolean;restore_ok:=(permissions->>'restore')::boolean;
 if coalesce(zscore_private.org_role(target_org),'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 actor_role:=zscore_private.org_role(target_org);
 select * into m from public.collab_org_memberships where organization_id=target_org and user_id=target_user;
 select * into s from public.collab_service_memberships where organization_id=target_org and service_id=target_service and user_id=target_user;
 if m.user_id is null or s.user_id is null or m.status<>'active' or s.status<>'active' or coalesce(actor_role,'') not in ('owner','admin') or (actor_role='admin' and (m.role<>'member' or actor=target_user)) then raise exception 'forbidden' using errcode='42501';end if;
 if (write_ok and s.role not in ('manager','contributor')) or (all_read and s.role='contributor' and m.role='member') or (review_ok and s.role<>'manager' and m.role='member') or ((export_ok or restore_ok) and m.role not in ('owner','admin')) then raise exception 'clinical_role_ceiling' using errcode='42501';end if;
 if (review_ok or export_ok or restore_ok) and not all_read then raise exception 'clinical_read_required' using errcode='22023';end if;
 payload:=jsonb_build_object('kind','clinical','org',target_org,'service',target_service,'user',target_user,'permissions',permissions,'expected',expected_revision,'reason',trim(reason));
 select * into replay from zscore_private.membership_changes where actor_id=actor and request_id=request_key;
 if found then
  if replay.payload<>payload then raise exception 'request_conflict' using errcode='23505';end if;
  return replay.result_revision;
 end if;
 select * into prior from zscore_private.clinical_authorizations where service_id=target_service and user_id=target_user for update;
 if coalesce(prior.revision,0)<>expected_revision then raise exception 'clinical_revision_conflict' using errcode='40001';end if;
 rev:=expected_revision+1;
 insert into zscore_private.clinical_authorizations(organization_id,service_id,user_id,org_revision,service_revision,read_own,read_all,contribute,review,export_data,restore_data,revision,granted_by)
 values(target_org,target_service,target_user,m.revision,s.revision,own_read,all_read,write_ok,review_ok,export_ok,restore_ok,rev,actor)
 on conflict(service_id,user_id) do update set org_revision=excluded.org_revision,service_revision=excluded.service_revision,read_own=excluded.read_own,read_all=excluded.read_all,contribute=excluded.contribute,review=excluded.review,export_data=excluded.export_data,restore_data=excluded.restore_data,revision=excluded.revision,granted_by=excluded.granted_by,updated_at=now();
 insert into zscore_private.membership_changes(actor_id,request_id,organization_id,target_user,service_id,payload,old_state,new_state,result_revision) values(actor,request_key,target_org,target_user,target_service,payload,case when prior.user_id is null then null else to_jsonb(prior) end,permissions,rev);
 return rev;
end$$;
create function public.collab_set_clinical_authorization(target_org uuid,target_service uuid,target_user uuid,permissions jsonb,expected_revision bigint,reason text,request_key uuid) returns bigint language sql security invoker set search_path='' as $$select zscore_private.set_clinical_authorization(target_org,target_service,target_user,permissions,expected_revision,reason,request_key)$$;
create function public.collab_clinical_capabilities(target_org uuid,target_service uuid) returns jsonb language sql stable security invoker set search_path='' as $$select jsonb_build_object('read_own',zscore_private.clinical_allowed(target_org,target_service,'read_own'),'read_all',zscore_private.clinical_allowed(target_org,target_service,'read_all'),'contribute',zscore_private.clinical_allowed(target_org,target_service,'contribute'),'review',zscore_private.clinical_allowed(target_org,target_service,'review'),'export',zscore_private.clinical_allowed(target_org,target_service,'export'),'restore',zscore_private.clinical_allowed(target_org,target_service,'restore'))$$;
revoke execute on function zscore_private.clinical_allowed(uuid,uuid,text),zscore_private.set_clinical_authorization(uuid,uuid,uuid,jsonb,bigint,text,uuid),public.collab_set_clinical_authorization(uuid,uuid,uuid,jsonb,bigint,text,uuid),public.collab_clinical_capabilities(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.clinical_allowed(uuid,uuid,text),zscore_private.set_clinical_authorization(uuid,uuid,uuid,jsonb,bigint,text,uuid),public.collab_set_clinical_authorization(uuid,uuid,uuid,jsonb,bigint,text,uuid),public.collab_clinical_capabilities(uuid,uuid) to authenticated;
