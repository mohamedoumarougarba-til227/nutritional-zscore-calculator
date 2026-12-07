-- Connected service context and persistent named lots. No patient data schema in this lot.
alter table zscore_private.audit_events drop constraint audit_events_event_type_check;
alter table zscore_private.audit_events add constraint audit_events_event_type_check check(event_type in ('organization_created','service_created','shared_lot_created'));
create table zscore_private.shared_lots(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 service_id uuid not null,
 name text not null check(char_length(trim(name)) between 1 and 150 and octet_length(name)<=600),
 created_by uuid not null references auth.users(id) on delete restrict,
 request_id uuid not null,
 created_at timestamptz not null default now(),
 revision bigint not null default 1 check(revision>0),
 foreign key(organization_id,service_id) references public.collab_services(organization_id,id) on delete restrict,
 unique(organization_id,service_id,created_by,request_id),
 unique(organization_id,service_id,id)
);
create index shared_lots_creator_rate_idx on zscore_private.shared_lots(organization_id,created_by,created_at);
create index shared_lots_user_idx on zscore_private.shared_lots(created_by);
alter table zscore_private.shared_lots enable row level security;
create policy shared_lots_no_client on zscore_private.shared_lots for all to authenticated using(false) with check(false);
revoke all on table zscore_private.shared_lots from public,anon,authenticated,service_role;
create function zscore_private.service_workspace_context(target_org uuid,target_service uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); org_role text; svc_role text;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null then raise exception 'invalid_input' using errcode='22023';end if;
 org_role:=zscore_private.org_role(target_org);
 select m.role into svc_role from public.collab_service_memberships m where m.organization_id=target_org and m.service_id=target_service and m.user_id=actor and m.status='active';
 if org_role is null or svc_role is null then raise exception 'forbidden' using errcode='42501';end if;
 return jsonb_build_object('account_id',actor,'organization_id',target_org,'service_id',target_service,'org_role',org_role,'service_role',svc_role,'synthetic_enabled',(select synthetic_enabled from zscore_private.clinical_gate where singleton),'permissions',public.collab_clinical_capabilities(target_org,target_service));
end$$;
create function zscore_private.create_shared_lot(target_org uuid,target_service uuid,lot_name text,request_key uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); prior zscore_private.shared_lots%rowtype; new_id uuid;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or request_key is null or lot_name is null or char_length(trim(lot_name)) not between 1 and 150 or octet_length(lot_name)>600 then raise exception 'invalid_input' using errcode='22023';end if;
 if not zscore_private.clinical_allowed(target_org,target_service,'contribute') then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 if not zscore_private.clinical_allowed(target_org,target_service,'contribute') then raise exception 'forbidden' using errcode='42501';end if;
 select * into prior from zscore_private.shared_lots where organization_id=target_org and service_id=target_service and created_by=actor and request_id=request_key;
 if found then
  if prior.name<>trim(lot_name) then raise exception 'request_conflict' using errcode='23505';end if;
  return prior.id;
 end if;
 if (select count(*) from zscore_private.shared_lots where organization_id=target_org and created_by=actor and created_at>now()-interval '1 hour')>=30 then raise exception 'quota_or_rate_limit' using errcode='54000';end if;
 insert into zscore_private.shared_lots(organization_id,service_id,name,created_by,request_id) values(target_org,target_service,trim(lot_name),actor,request_key) returning id into new_id;
 insert into zscore_private.audit_events(actor_id,organization_id,service_id,event_type) values(actor,target_org,target_service,'shared_lot_created');
 return new_id;
end$$;
create function zscore_private.list_shared_lots(target_org uuid,target_service uuid,after_id uuid,page_size integer)
returns table(id uuid,name text,created_by uuid,created_at timestamptz,revision bigint)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or page_size is null or page_size not between 1 and 100 then raise exception 'invalid_input' using errcode='22023';end if;
 if not (zscore_private.clinical_allowed(target_org,target_service,'read_own') or zscore_private.clinical_allowed(target_org,target_service,'read_all') or zscore_private.clinical_allowed(target_org,target_service,'contribute') or zscore_private.clinical_allowed(target_org,target_service,'review')) then raise exception 'forbidden' using errcode='42501';end if;
 return query select l.id,l.name,l.created_by,l.created_at,l.revision from zscore_private.shared_lots l where l.organization_id=target_org and l.service_id=target_service and (after_id is null or l.id>after_id) order by l.id limit page_size;
end$$;
create function public.collab_service_workspace_context(target_org uuid,target_service uuid) returns jsonb language sql stable security invoker set search_path='' as $$select zscore_private.service_workspace_context(target_org,target_service)$$;
create function public.collab_create_shared_lot(target_org uuid,target_service uuid,lot_name text,request_key uuid) returns uuid language sql security invoker set search_path='' as $$select zscore_private.create_shared_lot(target_org,target_service,lot_name,request_key)$$;
create function public.collab_list_shared_lots(target_org uuid,target_service uuid,after_id uuid,page_size integer) returns table(id uuid,name text,created_by uuid,created_at timestamptz,revision bigint) language sql stable security invoker set search_path='' as $$select * from zscore_private.list_shared_lots(target_org,target_service,after_id,page_size)$$;
revoke execute on function zscore_private.service_workspace_context(uuid,uuid),zscore_private.create_shared_lot(uuid,uuid,text,uuid),zscore_private.list_shared_lots(uuid,uuid,uuid,integer),public.collab_service_workspace_context(uuid,uuid),public.collab_create_shared_lot(uuid,uuid,text,uuid),public.collab_list_shared_lots(uuid,uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function zscore_private.service_workspace_context(uuid,uuid),zscore_private.create_shared_lot(uuid,uuid,text,uuid),zscore_private.list_shared_lots(uuid,uuid,uuid,integer),public.collab_service_workspace_context(uuid,uuid),public.collab_create_shared_lot(uuid,uuid,text,uuid),public.collab_list_shared_lots(uuid,uuid,uuid,integer) to authenticated;
