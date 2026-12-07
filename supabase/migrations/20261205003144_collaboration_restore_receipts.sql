-- Read-only actor-scoped restore receipt lookup. No archive ciphertext or clinical data.
create index service_backup_actions_restore_page_idx on zscore_private.service_backup_actions(organization_id,service_id,actor_id,created_at desc,id desc) where action='restore';
create function zscore_private.service_restore_receipts(target_org uuid,target_service uuid,target_request uuid,after_request uuid,page_size integer) returns jsonb
language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare actor uuid;cursor_at timestamptz;cursor_id uuid;result jsonb;
begin
 actor:=zscore_private.authorize_service_backup(target_org,target_service,'restore');
 perform zscore_private.authorize_service_backup(target_org,target_service,'export');
 if page_size is null or page_size<1 or page_size>50 or (target_request is not null and after_request is not null) then raise exception 'invalid_input' using errcode='22023';end if;
 if after_request is not null then
  select a.created_at,a.id into cursor_at,cursor_id from zscore_private.service_backup_actions a where a.organization_id=target_org and a.service_id=target_service and a.actor_id=actor and a.action='restore' and a.request_id=after_request;
  if not found then raise exception 'invalid_input' using errcode='22023';end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('request_key',q.request_id,'receipt',q.receipt) order by q.created_at desc,q.id desc),'[]'::jsonb) into result
 from (select a.request_id,a.receipt,a.created_at,a.id from zscore_private.service_backup_actions a where a.organization_id=target_org and a.service_id=target_service and a.actor_id=actor and a.action='restore' and (target_request is null or a.request_id=target_request) and (after_request is null or (a.created_at,a.id)<(cursor_at,cursor_id)) order by a.created_at desc,a.id desc limit page_size) q;
 return result;
end$$;
create function public.collab_service_restore_receipts(target_org uuid,target_service uuid,target_request uuid,after_request uuid,page_size integer) returns jsonb
language sql stable security invoker set search_path='' as $$select zscore_private.service_restore_receipts(target_org,target_service,target_request,after_request,page_size)$$;
revoke execute on function zscore_private.service_restore_receipts(uuid,uuid,uuid,uuid,integer),public.collab_service_restore_receipts(uuid,uuid,uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function zscore_private.service_restore_receipts(uuid,uuid,uuid,uuid,integer),public.collab_service_restore_receipts(uuid,uuid,uuid,uuid,integer) to authenticated;
