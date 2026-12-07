-- H24 candidate: isolated local qualification only. Apply after all 25 migrations.
-- Preserve the existing request digest and historical events; no data rewrite.
begin;
create function zscore_private.change_shared_contribution_in_lot(target_org uuid,target_service uuid,target_lot uuid,target_contribution uuid,operation text,expected_revision bigint,new_observation jsonb,reason text,request_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();permission text;
begin
 if actor is null or not zscore_private.session_ok(true) then raise exception 'forbidden' using errcode='42501';end if;
 if target_org is null or target_service is null or target_lot is null or target_contribution is null or request_key is null or operation is null or operation not in ('edit','submit','request_correction','validate','refuse','archive') then raise exception 'invalid_input' using errcode='22023';end if;
 permission:=case when operation in ('edit','submit') then 'contribute' else 'review' end;
 if not zscore_private.clinical_allowed(target_org,target_service,permission) then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('zscore-members:'||target_org::text,0));
 if not zscore_private.clinical_allowed(target_org,target_service,permission) then raise exception 'forbidden' using errcode='42501';end if;
 perform 1 from zscore_private.shared_contributions c where c.organization_id=target_org and c.service_id=target_service and c.lot_id=target_lot and c.id=target_contribution for update;
 if not found then raise exception 'forbidden' using errcode='42501';end if;
 -- A legacy non-evidenced edit may only replay a previously committed request.
 -- New content changes must use collab_write_evidenced_observation.
 if operation='edit' and not exists(select 1 from zscore_private.shared_contribution_events e where e.organization_id=target_org and e.service_id=target_service and e.contribution_id=target_contribution and e.actor_id=actor and e.request_id=request_key and e.action='edit') then raise exception 'invalid_input' using errcode='22023';end if;
 return zscore_private.change_shared_contribution(target_org,target_service,target_contribution,operation,expected_revision,new_observation,reason,request_key);
end$$;
create function public.collab_change_shared_contribution_in_lot(target_org uuid,target_service uuid,target_lot uuid,target_contribution uuid,operation text,expected_revision bigint,new_observation jsonb,reason text,request_key uuid)
returns jsonb language sql security invoker set search_path='' as $$select zscore_private.change_shared_contribution_in_lot(target_org,target_service,target_lot,target_contribution,operation,expected_revision,new_observation,reason,request_key)$$;
revoke execute on function zscore_private.change_shared_contribution_in_lot(uuid,uuid,uuid,uuid,text,bigint,jsonb,text,uuid),public.collab_change_shared_contribution_in_lot(uuid,uuid,uuid,uuid,text,bigint,jsonb,text,uuid) from public,anon,authenticated,service_role;
grant execute on function zscore_private.change_shared_contribution_in_lot(uuid,uuid,uuid,uuid,text,bigint,jsonb,text,uuid),public.collab_change_shared_contribution_in_lot(uuid,uuid,uuid,uuid,text,bigint,jsonb,text,uuid) to authenticated;
-- Close the old unbound entry points. The private implementation remains
-- callable by its owner (evidence-bearing SECURITY DEFINER RPC).
revoke execute on function public.collab_change_shared_contribution(uuid,uuid,uuid,text,bigint,jsonb,text,uuid),zscore_private.change_shared_contribution(uuid,uuid,uuid,text,bigint,jsonb,text,uuid) from public,anon,authenticated,service_role;
commit;
