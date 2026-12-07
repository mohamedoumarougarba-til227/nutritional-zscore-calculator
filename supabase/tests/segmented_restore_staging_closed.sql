-- Closed gate; no fixture accounts, staging or live writes.
do $$declare o uuid:=gen_random_uuid();s uuid:=gen_random_uuid();r uuid:=gen_random_uuid();sig text;begin
 begin perform public.collab_begin_segmented_service_restore(o,s,r,'{}');raise exception 'closed begin';exception when insufficient_privilege then null;end;
 begin perform public.collab_append_segmented_service_restore(o,s,r,'{}');raise exception 'closed append';exception when insufficient_privilege then null;end;
 begin perform public.collab_confirm_segmented_service_restore(o,s,r,repeat('a',64));raise exception 'closed confirm';exception when insufficient_privilege then null;end;
 begin perform public.collab_cancel_segmented_service_restore(o,s,r);raise exception 'closed cancel';exception when insufficient_privilege then null;end;
 begin perform zscore_private.check_segmented_restore_body('{}');raise exception 'invalid shape accepted';exception when invalid_parameter_value then null;end;
 begin perform zscore_private.check_segmented_restore_row(o,s,1,'{}');raise exception 'invalid row accepted';exception when invalid_parameter_value then null;end;
 foreach sig in array array['public.collab_begin_segmented_service_restore(uuid,uuid,uuid,jsonb)','public.collab_append_segmented_service_restore(uuid,uuid,uuid,jsonb)','public.collab_confirm_segmented_service_restore(uuid,uuid,uuid,text)','public.collab_cancel_segmented_service_restore(uuid,uuid,uuid)'] loop
  if has_function_privilege('anon',sig,'EXECUTE') or has_function_privilege('service_role',sig,'EXECUTE') or not has_function_privilege('authenticated',sig,'EXECUTE') then raise exception 'stage RPC grants';end if;
 end loop;
 if has_table_privilege('authenticated','zscore_private.segmented_restore_rows','SELECT') or has_table_privilege('anon','zscore_private.segmented_restore_frames','SELECT') or has_function_privilege('authenticated','zscore_private.purge_expired_segmented_service_restore()','EXECUTE') or has_function_privilege('authenticated','zscore_private.check_segmented_restore_row(uuid,uuid,integer,jsonb)','EXECUTE') then raise exception 'private stage exposed';end if;
end$$;
select 'PASS: segmented restore staging closed gate and private boundary' as outcome;
