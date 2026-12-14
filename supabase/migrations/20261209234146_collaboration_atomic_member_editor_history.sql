-- Versioned history and atomic administrative editing. No business rows are migrated.
CREATE OR REPLACE FUNCTION zscore_private.member_edit_assignment_page(target_org uuid, target_user uuid, requested_page integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); r text; member public.collab_org_memberships%rowtype; result jsonb;
begin
if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
r:=zscore_private.org_role(target_org);select * into member from public.collab_org_memberships where organization_id=target_org and user_id=target_user;
if member.user_id is null or coalesce(r,'') not in ('owner','admin') or (r='admin' and (member.role<>'member' or actor=target_user)) then raise exception 'forbidden' using errcode='42501';end if;
if requested_page is null or requested_page<1 then raise exception 'invalid_input' using errcode='22023';end if;
with eligible as materialized(select s.id,s.name,sm.role,sm.status,(s.archived_at is not null) archived,coalesce(sm.revision,0::bigint) revision from public.collab_services s left join public.collab_service_memberships sm on sm.organization_id=s.organization_id and sm.service_id=s.id and sm.user_id=target_user where s.organization_id=target_org),
bounds as(select count(*) total,least(requested_page::bigint,greatest(1,(count(*)+4)/5)) page from eligible),
selected as(select * from eligible order by id offset (select (page-1)*5 from bounds) limit 5)
select jsonb_build_object('page',b.page,'total',b.total,'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from selected x),'[]'::jsonb)) into result from bounds b;
return result;end$function$;
create table zscore_private.member_edit_receipts (
 actor_id uuid not null, request_id uuid not null, organization_id uuid not null,
 target_user uuid not null, payload jsonb not null, result jsonb not null, occurred_at timestamptz not null default now(),
 primary key(actor_id,request_id)
);
alter table zscore_private.member_edit_receipts enable row level security;
revoke all on zscore_private.member_edit_receipts from public,anon,authenticated,service_role;
create index membership_changes_org_history_idx on zscore_private.membership_changes(organization_id,occurred_at desc,request_id desc,actor_id desc);
create function zscore_private.apply_member_edit(target_org uuid,target_user uuid,expected_org_revision bigint,org_change jsonb,changes jsonb,assignment_reason text,request_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); ar text; m public.collab_org_memberships%rowtype; receipt zscore_private.member_edit_receipts%rowtype; payload jsonb; result jsonb; rev bigint; final_status text; item jsonb; service_results jsonb:='[]'::jsonb;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if $1 is null or $2 is null or $3 is null or $3<1 or $7 is null or jsonb_typeof($5) is distinct from 'array' or jsonb_array_length($5)>25 or ($4 is null and jsonb_array_length($5)=0) then raise exception 'invalid_input' using errcode='22023';end if;
 if $4 is not null and (jsonb_typeof($4) is distinct from 'object' or not ($4 ?& array['role','status','reason']) or (select count(*) from jsonb_object_keys($4))<>3 or jsonb_typeof($4->'role') is distinct from 'string' or jsonb_typeof($4->'status') is distinct from 'string' or jsonb_typeof($4->'reason') is distinct from 'string' or ($4->>'role') not in ('admin','member') or ($4->>'status') not in ('active','suspended','revoked') or char_length(trim($4->>'reason')) not between 1 and 500 or octet_length($4->>'reason')>2000) then raise exception 'invalid_input' using errcode='22023';end if;
 if (jsonb_array_length($5)>0 and ($6 is null or char_length(trim($6)) not between 1 and 500 or octet_length($6)>2000)) or (jsonb_array_length($5)=0 and $6 is not null) then raise exception 'invalid_input' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||$1::text,0));
 ar:=zscore_private.org_role($1);
 select * into m from public.collab_org_memberships where organization_id=$1 and user_id=$2 for update;
 if m.user_id is null or coalesce(ar,'') not in ('owner','admin') or (ar='admin' and (m.role<>'member' or actor=$2)) or ($4 is not null and (m.role='owner' or actor=$2 or (ar='admin' and $4->>'role'<>'member'))) then raise exception 'forbidden' using errcode='42501';end if;
 payload:=jsonb_build_object('org',$1,'user',$2,'expected',$3,'org_change',$4,'changes',$5,'assignment_reason',$6);
 -- A receipt binds the entire request, including omitted changes. Existing individual keys remain independent.
 select * into receipt from zscore_private.member_edit_receipts x where x.actor_id=actor and x.request_id=$7;
 if found then if receipt.payload<>payload then raise exception 'request_conflict' using errcode='23505';end if;return receipt.result;end if;
 if m.revision<>$3 then raise exception 'membership_revision_conflict' using errcode='40001';end if;
 final_status:=coalesce($4->>'status',m.status);
 if jsonb_array_length($5)>0 and final_status<>'active' then raise exception 'invalid_input' using errcode='22023';end if;
 -- Reject archived or foreign services before invoking the existing revision-checked mutation.
 for item in select value from jsonb_array_elements($5) loop
  if not exists(select 1 from public.collab_services s where s.organization_id=$1 and s.id=(item->>'service_id')::uuid and s.archived_at is null) then raise exception 'forbidden' using errcode='42501';end if;
 end loop;
 rev:=m.revision;
 if $4 is not null then
  if m.role=$4->>'role' and m.status=$4->>'status' then raise exception 'invalid_input' using errcode='22023';end if;
  if m.status='revoked' then
   rev:=zscore_private.restore_org_member($1,$2,$4->>'role',$4->>'status',$3,$4->>'reason',md5($7::text||':org')::uuid);
  else
   rev:=zscore_private.change_org_member($1,$2,$4->>'role',$4->>'status',$3,$4->>'reason',md5($7::text||':org')::uuid);
  end if;
 end if;
 if jsonb_array_length($5)>0 then
  service_results:=zscore_private.change_service_members_management_batch($1,$2,$5,$6,md5($7::text||':services')::uuid);
 end if;
 result:=jsonb_build_object('org_revision',rev,'assignments',service_results);
 insert into zscore_private.member_edit_receipts(actor_id,request_id,organization_id,target_user,payload,result) values(actor,$7,$1,$2,payload,result);
 return result;
end$$;
create function zscore_private.organization_history_page(target_org uuid,history_kind text,requested_page integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare ar text; total bigint; page bigint; rows jsonb; inv jsonb;
begin
 if auth.uid() is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 ar:=zscore_private.org_role($1);
 if coalesce(ar,'') not in ('owner','admin') then raise exception 'forbidden' using errcode='42501';end if;
 if $2 is null or $2 not in ('invitations','members','assignments') or $3 is null or $3<1 then raise exception 'invalid_input' using errcode='22023';end if;
 if $2='invitations' then
  inv:=zscore_private.invitation_recent_history_page($1,$3);
  select coalesce(jsonb_agg(x.value||jsonb_build_object('service_name',s.name) order by x.ordinality),'[]'::jsonb) into rows from jsonb_array_elements(inv->'rows') with ordinality x(value,ordinality) left join public.collab_services s on s.organization_id=$1 and s.id=(x.value->>'service_id')::uuid;
  return inv||jsonb_build_object('rows',rows);
 end if;
 -- Admins see changes concerning ordinary members only, never privileged membership changes.
 with eligible as materialized (
 select c.actor_id,c.request_id,c.target_user,c.service_id,c.occurred_at,c.old_state,c.new_state,c.payload->>'reason' as reason
 from zscore_private.membership_changes c join public.collab_org_memberships m on m.organization_id=c.organization_id and m.user_id=c.target_user
 where c.organization_id=$1 and (c.service_id is null)=($2='members')
 and (ar='owner' or (m.role='member' and (c.service_id is not null or (coalesce(c.old_state->>'role','member')='member' and c.new_state->>'role'='member'))))
 ), bounds as (select count(*) total,least($3::bigint,greatest(1,(count(*)+4)/5)) page from eligible),
 selected as (select * from eligible order by occurred_at desc,request_id desc,actor_id desc offset (select (page-1)*5 from bounds) limit 5),
 rendered as (select c.*,p.display_name as member_name,a.display_name as actor_name,s.name as service_name from selected c left join public.collab_profiles p on p.user_id=c.target_user left join public.collab_profiles a on a.user_id=c.actor_id left join public.collab_services s on s.organization_id=$1 and s.id=c.service_id)
 select b.total,b.page,coalesce((select jsonb_agg(to_jsonb(x) order by x.occurred_at desc,x.request_id desc,x.actor_id desc) from rendered x),'[]'::jsonb) into total,page,rows from bounds b;
 return jsonb_build_object('total',total,'page',page,'rows',rows);
end$$;
create function public.collab_member_edit_assignment_page(target_org uuid,target_user uuid,requested_page integer) returns jsonb language sql stable security invoker set search_path='' as $$select zscore_private.member_edit_assignment_page($1,$2,$3)$$;
create function public.collab_apply_member_edit(target_org uuid,target_user uuid,expected_org_revision bigint,org_change jsonb,changes jsonb,assignment_reason text,request_key uuid) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.apply_member_edit($1,$2,$3,$4,$5,$6,$7)$$;
create function public.collab_organization_history_page(target_org uuid,history_kind text,requested_page integer) returns jsonb language sql stable security invoker set search_path='' as $$select zscore_private.organization_history_page($1,$2,$3)$$;
revoke execute on function zscore_private.member_edit_assignment_page(uuid,uuid,integer),public.collab_member_edit_assignment_page(uuid,uuid,integer),zscore_private.apply_member_edit(uuid,uuid,bigint,jsonb,jsonb,text,uuid),public.collab_apply_member_edit(uuid,uuid,bigint,jsonb,jsonb,text,uuid),zscore_private.organization_history_page(uuid,text,integer),public.collab_organization_history_page(uuid,text,integer) from public,anon,authenticated,service_role;
grant execute on function zscore_private.member_edit_assignment_page(uuid,uuid,integer),public.collab_member_edit_assignment_page(uuid,uuid,integer),zscore_private.apply_member_edit(uuid,uuid,bigint,jsonb,jsonb,text,uuid),public.collab_apply_member_edit(uuid,uuid,bigint,jsonb,jsonb,text,uuid),zscore_private.organization_history_page(uuid,text,integer),public.collab_organization_history_page(uuid,text,integer) to authenticated;
