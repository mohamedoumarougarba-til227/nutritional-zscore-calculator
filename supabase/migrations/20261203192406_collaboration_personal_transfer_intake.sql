-- H22: receive explicit personal transfers as pending requests, not clinical contributions.
create table zscore_private.personal_transfer_requests(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,service_id uuid not null,lot_id uuid not null,
 submitted_by uuid not null references auth.users(id) on delete restrict,
 request_id uuid not null,
 request_digest text not null check(request_digest ~ '^[0-9a-f]{64}$'),
 source_kind text not null default 'personal_local' check(source_kind='personal_local'),
 source_author text not null default 'unverified' check(source_author='unverified'),
 item_count smallint not null check(item_count between 1 and 25),
 created_at timestamptz not null default now(),
 foreign key(organization_id,service_id,lot_id) references zscore_private.shared_lots(organization_id,service_id,id) on delete restrict,
 unique(organization_id,service_id,id),unique(organization_id,submitted_by,request_id)
);
create index personal_transfer_requests_lot_idx on zscore_private.personal_transfer_requests(organization_id,service_id,lot_id,id);
create index personal_transfer_requests_actor_idx on zscore_private.personal_transfer_requests(submitted_by,organization_id,created_at);
create table zscore_private.personal_transfer_items(
 organization_id uuid not null,service_id uuid not null,transfer_id uuid not null,
 ordinal smallint not null check(ordinal between 1 and 25),
 subject_id uuid not null,visit_id uuid not null,
 observation jsonb not null check(jsonb_typeof(observation)='object' and pg_column_size(observation)<=8192),
 foreign key(organization_id,service_id,transfer_id) references zscore_private.personal_transfer_requests(organization_id,service_id,id) on delete restrict,
 primary key(organization_id,service_id,transfer_id,ordinal),
 unique(organization_id,service_id,visit_id)
);
alter table zscore_private.personal_transfer_requests enable row level security;
alter table zscore_private.personal_transfer_items enable row level security;
create policy personal_transfer_requests_no_client on zscore_private.personal_transfer_requests for all to authenticated using(false) with check(false);
create policy personal_transfer_items_no_client on zscore_private.personal_transfer_items for all to authenticated using(false) with check(false);
revoke all on table zscore_private.personal_transfer_requests,zscore_private.personal_transfer_items from public,anon,authenticated,service_role;

create function zscore_private.validate_personal_transfer_items(items jsonb) returns void
language plpgsql stable set search_path='' as $$
declare entry jsonb;v uuid;seen uuid[]:=array[]::uuid[];
begin
 if items is null or jsonb_typeof(items)<>'array' or octet_length(items::text)>131072 then raise exception 'invalid_input' using errcode='22023';end if;
 if jsonb_array_length(items) not between 1 and 25 then raise exception 'invalid_input' using errcode='22023';end if;
 for entry in select value from jsonb_array_elements(items) loop
  if jsonb_typeof(entry)<>'object' then raise exception 'invalid_input' using errcode='22023';end if;
  if (select count(*) from jsonb_object_keys(entry))<>3 or not(entry ?& array['subject_key','visit_key','observation']) then raise exception 'invalid_input' using errcode='22023';end if;
  if jsonb_typeof(entry->'subject_key') is distinct from 'string' or jsonb_typeof(entry->'visit_key') is distinct from 'string' or
     entry->>'subject_key' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' or
     entry->>'visit_key' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then raise exception 'invalid_input' using errcode='22023';end if;
  v:=(entry->>'visit_key')::uuid;
  if v=any(seen) then raise exception 'invalid_input' using errcode='22023';end if;
  seen:=array_append(seen,v);
  perform zscore_private.validate_shared_observation(entry->'observation');
 end loop;
end$$;
revoke execute on function zscore_private.validate_personal_transfer_items(jsonb) from public,anon,authenticated,service_role;

create function zscore_private.submit_personal_transfer(target_org uuid,target_service uuid,target_lot uuid,items jsonb,request_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();prior zscore_private.personal_transfer_requests%rowtype;new_id uuid;digest text;entry jsonb;n integer:=0;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_lot is null or request_key is null then raise exception 'invalid_input' using errcode='22023';end if;
 if not(zscore_private.clinical_allowed(target_org,target_service,'contribute') and zscore_private.clinical_allowed(target_org,target_service,'read_own')) then raise exception 'forbidden' using errcode='42501';end if;
 perform zscore_private.validate_personal_transfer_items(items);
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 if not(zscore_private.clinical_allowed(target_org,target_service,'contribute') and zscore_private.clinical_allowed(target_org,target_service,'read_own')) then raise exception 'forbidden' using errcode='42501';end if;
 if not exists(select 1 from zscore_private.shared_lots l where l.organization_id=target_org and l.service_id=target_service and l.id=target_lot) then raise exception 'forbidden' using errcode='42501';end if;
 digest:=encode(sha256(convert_to(jsonb_build_object('format','zscore-personal-transfer-server-v1','org',target_org,'service',target_service,'lot',target_lot,'actor',actor,'items',items)::text,'UTF8')),'hex');
 select * into prior from zscore_private.personal_transfer_requests r where r.organization_id=target_org and r.submitted_by=actor and r.request_id=request_key;
 if found then
  if prior.request_digest<>digest then raise exception 'request_conflict' using errcode='23505';end if;
  return jsonb_build_object('id',prior.id,'item_count',prior.item_count,'status','pending');
 end if;
 if (select count(*) from zscore_private.personal_transfer_requests r where r.organization_id=target_org and r.submitted_by=actor and r.created_at>now()-interval '1 hour')>=10 then raise exception 'quota_or_rate_limit' using errcode='54000';end if;
 -- Duplicate prevention is service-wide for this destination-derived visit key.
 -- Do not disclose the other record or its owner.
 if exists(select 1 from jsonb_array_elements(items) e(value) join zscore_private.shared_contributions c on c.organization_id=target_org and c.service_id=target_service and c.visit_id=(e.value->>'visit_key')::uuid)
 or exists(select 1 from jsonb_array_elements(items) e(value) join zscore_private.personal_transfer_items t on t.organization_id=target_org and t.service_id=target_service and t.visit_id=(e.value->>'visit_key')::uuid) then raise exception 'request_conflict' using errcode='23505';end if;
 insert into zscore_private.personal_transfer_requests(organization_id,service_id,lot_id,submitted_by,request_id,request_digest,item_count) values(target_org,target_service,target_lot,actor,request_key,digest,jsonb_array_length(items)) returning id into new_id;
 for entry in select value from jsonb_array_elements(items) loop
  n:=n+1;
  insert into zscore_private.personal_transfer_items(organization_id,service_id,transfer_id,ordinal,subject_id,visit_id,observation)
   values(target_org,target_service,new_id,n,(entry->>'subject_key')::uuid,(entry->>'visit_key')::uuid,entry->'observation');
 end loop;
 return jsonb_build_object('id',new_id,'item_count',n,'status','pending');
end$$;

create function zscore_private.list_personal_transfers(target_org uuid,target_service uuid,target_lot uuid,after_id uuid,page_size integer)
returns table(id uuid,submitted_by uuid,created_at timestamptz,item_count smallint,source_kind text,source_author text,status text)
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();own_ok boolean;review_ok boolean;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_lot is null or page_size is null or page_size not between 1 and 50 then raise exception 'invalid_input' using errcode='22023';end if;
 own_ok:=zscore_private.clinical_allowed(target_org,target_service,'read_own');
 review_ok:=zscore_private.clinical_allowed(target_org,target_service,'read_all') and zscore_private.clinical_allowed(target_org,target_service,'review');
 if not(own_ok or review_ok) then raise exception 'forbidden' using errcode='42501';end if;
 if not exists(select 1 from zscore_private.shared_lots l where l.organization_id=target_org and l.service_id=target_service and l.id=target_lot) then raise exception 'forbidden' using errcode='42501';end if;
 return query select r.id,r.submitted_by,r.created_at,r.item_count,r.source_kind,r.source_author,'pending'::text
 from zscore_private.personal_transfer_requests r where r.organization_id=target_org and r.service_id=target_service and r.lot_id=target_lot
 and (after_id is null or r.id>after_id) and ((own_ok and r.submitted_by=actor) or review_ok) order by r.id limit page_size;
end$$;

create function zscore_private.read_personal_transfer(target_org uuid,target_service uuid,target_lot uuid,target_transfer uuid)
returns table(ordinal smallint,subject_id uuid,visit_id uuid,observation jsonb)
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();r zscore_private.personal_transfer_requests%rowtype;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_lot is null or target_transfer is null then raise exception 'invalid_input' using errcode='22023';end if;
 select * into r from zscore_private.personal_transfer_requests t where t.organization_id=target_org and t.service_id=target_service and t.lot_id=target_lot and t.id=target_transfer;
 if r.id is null or not ((r.submitted_by=actor and zscore_private.clinical_allowed(target_org,target_service,'read_own')) or (zscore_private.clinical_allowed(target_org,target_service,'review') and zscore_private.clinical_allowed(target_org,target_service,'read_all'))) then raise exception 'forbidden' using errcode='42501';end if;
 return query select t.ordinal,t.subject_id,t.visit_id,t.observation from zscore_private.personal_transfer_items t where t.organization_id=target_org and t.service_id=target_service and t.transfer_id=r.id order by t.ordinal;
end$$;

create function public.collab_submit_personal_transfer(target_org uuid,target_service uuid,target_lot uuid,items jsonb,request_key uuid) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.submit_personal_transfer(target_org,target_service,target_lot,items,request_key)$$;
create function public.collab_list_personal_transfers(target_org uuid,target_service uuid,target_lot uuid,after_id uuid,page_size integer)
returns table(id uuid,submitted_by uuid,created_at timestamptz,item_count smallint,source_kind text,source_author text,status text)
language sql stable security invoker set search_path='' as $$select * from zscore_private.list_personal_transfers(target_org,target_service,target_lot,after_id,page_size)$$;
create function public.collab_read_personal_transfer(target_org uuid,target_service uuid,target_lot uuid,target_transfer uuid)
returns table(ordinal smallint,subject_id uuid,visit_id uuid,observation jsonb)
language sql stable security invoker set search_path='' as $$select * from zscore_private.read_personal_transfer(target_org,target_service,target_lot,target_transfer)$$;
revoke execute on function zscore_private.submit_personal_transfer(uuid,uuid,uuid,jsonb,uuid),zscore_private.list_personal_transfers(uuid,uuid,uuid,uuid,integer),zscore_private.read_personal_transfer(uuid,uuid,uuid,uuid),public.collab_submit_personal_transfer(uuid,uuid,uuid,jsonb,uuid),public.collab_list_personal_transfers(uuid,uuid,uuid,uuid,integer),public.collab_read_personal_transfer(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.submit_personal_transfer(uuid,uuid,uuid,jsonb,uuid),zscore_private.list_personal_transfers(uuid,uuid,uuid,uuid,integer),zscore_private.read_personal_transfer(uuid,uuid,uuid,uuid),public.collab_submit_personal_transfer(uuid,uuid,uuid,jsonb,uuid),public.collab_list_personal_transfers(uuid,uuid,uuid,uuid,integer),public.collab_read_personal_transfer(uuid,uuid,uuid,uuid) to authenticated;
