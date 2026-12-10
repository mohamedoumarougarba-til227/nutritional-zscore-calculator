-- Additive, revision-checked integrated editor; never changes clinical_gate.
create function zscore_private.member_edit_assignment_page_v2(target_org uuid,target_user uuid,requested_page integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare page_data jsonb; m public.collab_org_memberships%rowtype; item jsonb; a zscore_private.clinical_authorizations%rowtype; ctx jsonb; rows jsonb:='[]'; p jsonb; stale boolean;
begin
 page_data:=zscore_private.member_edit_assignment_page($1,$2,$3);
 select * into m from public.collab_org_memberships where organization_id=$1 and user_id=$2;
 for item in select value from jsonb_array_elements(page_data->'rows') loop
  select * into a from zscore_private.clinical_authorizations where organization_id=$1 and service_id=(item->>'id')::uuid and user_id=$2;
  p:='{"read_own":false,"read_all":false,"contribute":false,"review":false,"export":false,"restore":false}';
  stale:=a.user_id is not null and (a.org_revision<>m.revision or a.service_revision<>(item->>'revision')::bigint);
  if m.status='active' and item->>'status'='active' and not (item->>'archived')::boolean then
   ctx:=zscore_private.clinical_authorization_context($1,(item->>'id')::uuid,$2);
   p:=ctx->'permissions'; stale:=(ctx->>'stale')::boolean;
  end if;
  rows:=rows||jsonb_build_array(item||jsonb_build_object('clinical_org_revision',m.revision,'clinical_revision',coalesce(a.revision,0),'clinical_permissions',p,'clinical_stale',stale));
 end loop;
 return page_data||jsonb_build_object('rows',rows);
end$$;

create function zscore_private.apply_member_edit_v2(target_org uuid,target_user uuid,expected_org_revision bigint,org_change jsonb,changes jsonb,assignment_reason text,clinical_changes jsonb,request_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); ar text; m public.collab_org_memberships%rowtype; receipt zscore_private.member_edit_receipts%rowtype; payload jsonb; result jsonb; item jsonb; svc uuid; seen uuid[]:='{}'; service_rev bigint; clinical_rev bigint; ctx jsonb; clinical_results jsonb:='[]'; final_rev bigint; assignment_reason_only text;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if $1 is null or $2 is null or $3 is null or $3<1 or $8 is null or jsonb_typeof($5) is distinct from 'array' or jsonb_typeof($7) is distinct from 'array' then raise exception 'invalid_input' using errcode='22023';end if;
 if jsonb_array_length($5)>25 or jsonb_array_length($7)>25 or ($4 is null and jsonb_array_length($5)=0 and jsonb_array_length($7)=0) then raise exception 'invalid_input' using errcode='22023';end if;
 if (jsonb_array_length($5)+jsonb_array_length($7)>0 and ($6 is null or char_length(trim($6)) not between 1 and 500 or octet_length($6)>2000)) or (jsonb_array_length($5)+jsonb_array_length($7)=0 and $6 is not null) then raise exception 'invalid_input' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||$1::text,0));
 ar:=zscore_private.org_role($1);
 select * into m from public.collab_org_memberships where organization_id=$1 and user_id=$2 for update;
 if m.user_id is null or coalesce(ar,'') not in ('owner','admin') or (ar='admin' and (m.role<>'member' or actor=$2)) then raise exception 'forbidden' using errcode='42501';end if;
 payload:=jsonb_build_object('kind','member_edit_v2','org',$1,'user',$2,'expected',$3,'org_change',$4,'changes',$5,'assignment_reason',$6,'clinical_changes',$7);
 select * into receipt from zscore_private.member_edit_receipts x where x.actor_id=actor and x.request_id=$8;
 if found then if receipt.payload<>payload then raise exception 'request_conflict' using errcode='23505';end if;return receipt.result;end if;
 if m.revision<>$3 then raise exception 'membership_revision_conflict' using errcode='40001';end if;
 if jsonb_array_length($7)>0 and coalesce($4->>'status',m.status)<>'active' then raise exception 'invalid_input' using errcode='22023';end if;
 -- Capture clinical and service revisions before changing membership. Common organization lock serializes writers.
 for item in select value from jsonb_array_elements($7) order by value->>'service_id' loop
  if jsonb_typeof(item) is distinct from 'object' or not(item ?& array['service_id','expected_service_revision','expected_revision','permissions']) or (select count(*) from jsonb_object_keys(item))<>4 or jsonb_typeof(item->'expected_service_revision') is distinct from 'number' or jsonb_typeof(item->'expected_revision') is distinct from 'number' or (item->>'expected_service_revision')!~'^[0-9]+$' or (item->>'expected_revision')!~'^[0-9]+$' then raise exception 'invalid_input' using errcode='22023';end if;
  svc:=(item->>'service_id')::uuid;
  if svc is null or svc=any(seen) then raise exception 'invalid_input' using errcode='22023';end if;
  seen:=array_append(seen,svc);
  if not exists(select 1 from public.collab_services s where s.organization_id=$1 and s.id=svc and s.archived_at is null) then raise exception 'forbidden' using errcode='42501';end if;
  select coalesce((select revision from public.collab_service_memberships where organization_id=$1 and service_id=svc and user_id=$2),0) into service_rev;
  select coalesce((select revision from zscore_private.clinical_authorizations where organization_id=$1 and service_id=svc and user_id=$2),0) into clinical_rev;
  if service_rev<>(item->>'expected_service_revision')::bigint or clinical_rev<>(item->>'expected_revision')::bigint then raise exception 'clinical_revision_conflict' using errcode='40001';end if;
 end loop;
 if $4 is not null or jsonb_array_length($5)>0 then
  assignment_reason_only:=case when jsonb_array_length($5)>0 then $6 else null end;
  result:=zscore_private.apply_member_edit($1,$2,$3,$4,$5,assignment_reason_only,md5($8::text||':membership-v2')::uuid);
 else result:=jsonb_build_object('org_revision',m.revision,'assignments','[]'::jsonb);end if;
 final_rev:=(result->>'org_revision')::bigint;
 -- Only explicit drafts may set permissions. No restoration or permission inheritance.
 for item in select value from jsonb_array_elements($7) order by value->>'service_id' loop
  svc:=(item->>'service_id')::uuid;
  if not exists(select 1 from public.collab_services s where s.organization_id=$1 and s.id=svc and s.archived_at is null) then raise exception 'forbidden' using errcode='42501';end if;
  ctx:=zscore_private.clinical_authorization_context($1,svc,$2);
  clinical_rev:=zscore_private.set_clinical_authorization_checked($1,svc,$2,item->'permissions',(item->>'expected_revision')::bigint,final_rev,(ctx->>'service_revision')::bigint,$6,md5($8::text||':clinical:'||svc::text)::uuid);
  clinical_results:=clinical_results||jsonb_build_array(jsonb_build_object('service_id',svc,'revision',clinical_rev));
 end loop;
 result:=result||jsonb_build_object('clinical',clinical_results);
 insert into zscore_private.member_edit_receipts(actor_id,request_id,organization_id,target_user,payload,result) values(actor,$8,$1,$2,payload,result);
 return result;
end$$;
create function public.collab_member_edit_assignment_page_v2(target_org uuid,target_user uuid,requested_page integer) returns jsonb language sql stable security invoker set search_path='' as $$select zscore_private.member_edit_assignment_page_v2($1,$2,$3)$$;
create function public.collab_apply_member_edit_v2(target_org uuid,target_user uuid,expected_org_revision bigint,org_change jsonb,changes jsonb,assignment_reason text,clinical_changes jsonb,request_key uuid) returns jsonb language sql security invoker set search_path='' as $$select zscore_private.apply_member_edit_v2($1,$2,$3,$4,$5,$6,$7,$8)$$;
revoke execute on function zscore_private.member_edit_assignment_page_v2(uuid,uuid,integer),public.collab_member_edit_assignment_page_v2(uuid,uuid,integer),zscore_private.apply_member_edit_v2(uuid,uuid,bigint,jsonb,jsonb,text,jsonb,uuid),public.collab_apply_member_edit_v2(uuid,uuid,bigint,jsonb,jsonb,text,jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.member_edit_assignment_page_v2(uuid,uuid,integer),public.collab_member_edit_assignment_page_v2(uuid,uuid,integer),zscore_private.apply_member_edit_v2(uuid,uuid,bigint,jsonb,jsonb,text,jsonb,uuid),public.collab_apply_member_edit_v2(uuid,uuid,bigint,jsonb,jsonb,text,jsonb,uuid) to authenticated;

-- Clinical audit records remain in membership_changes, but are not role/status history rows.
CREATE OR REPLACE FUNCTION zscore_private.organization_history_page(target_org uuid, history_kind text, requested_page integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 where c.organization_id=$1 and (c.service_id is null)=($2='members') and c.new_state ?& array['role','status','revision']
 and (ar='owner' or (m.role='member' and (c.service_id is not null or (coalesce(c.old_state->>'role','member')='member' and c.new_state->>'role'='member'))))
 ), bounds as (select count(*) total,least($3::bigint,greatest(1,(count(*)+4)/5)) page from eligible),
 selected as (select * from eligible order by occurred_at desc,request_id desc,actor_id desc offset (select (b0.page-1)*5 from bounds b0) limit 5),
 rendered as (select c.*,p.display_name as member_name,a.display_name as actor_name,s.name as service_name from selected c left join public.collab_profiles p on p.user_id=c.target_user left join public.collab_profiles a on a.user_id=c.actor_id left join public.collab_services s on s.organization_id=$1 and s.id=c.service_id)
 select b.total,b.page,coalesce((select jsonb_agg(to_jsonb(x) order by x.occurred_at desc,x.request_id desc,x.actor_id desc) from rendered x),'[]'::jsonb) into total,page,rows from bounds b;
 return jsonb_build_object('total',total,'page',page,'rows',rows);
end$function$;
