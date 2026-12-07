-- Closed-gate, no identity creation, no fixture or key output. Run as migration owner.
do $$declare o uuid:=gen_random_uuid();s uuid:=gen_random_uuid();b uuid:=gen_random_uuid();body jsonb;env jsonb;page jsonb;i integer;signature text;begin
 for i in 1..8 loop
  page:=zscore_private.segmented_service_page(o,s,i,null,null);
  if page->'rows'<>'[]'::jsonb or page->'complete'<>'true'::jsonb then raise exception 'empty page';end if;
 end loop;
 body:=jsonb_build_object('format','zscore-service-segmented-backup','version',2,'key_version',1,'backup_id',b,'organization_id',o,'service_id',s,
 'revision_id',gen_random_uuid(),'created_at',now(),'kind','header','sequence',0,'previous_digest',null,'dataset',null,'row_count',0,'complete',false,'counts',null,'segment_count',null,'rows',null);
 env:=zscore_private.seal_service_segment(body);
 if zscore_private.decode_service_segment(o,s,env)<>body then raise exception 'frame crypto roundtrip';end if;
 begin perform zscore_private.decode_service_segment(o,s,env||jsonb_build_object('sequence',1));raise exception 'changed outer metadata';exception when invalid_parameter_value then null;end;
 begin perform zscore_private.decode_service_segment(o,s,env||jsonb_build_object('mac',repeat('0',64)));raise exception 'bad MAC';exception when invalid_parameter_value then null;end;
 begin perform zscore_private.decode_service_segment(o,gen_random_uuid(),env);raise exception 'foreign scope';exception when insufficient_privilege then null;end;
 begin perform public.collab_begin_segmented_service_export(o,s,b);raise exception 'closed begin';exception when insufficient_privilege then null;end;
 begin perform public.collab_next_segmented_service_export(o,s,b,1,repeat('0',64));raise exception 'closed next';exception when insufficient_privilege then null;end;
 begin perform public.collab_cancel_segmented_service_export(o,s,b);raise exception 'closed cancel';exception when insufficient_privilege then null;end;
 begin perform public.collab_inspect_segmented_service_frame(o,s,env);raise exception 'closed inspect';exception when insufficient_privilege then null;end;
 foreach signature in array array['public.collab_begin_segmented_service_export(uuid,uuid,uuid)','public.collab_next_segmented_service_export(uuid,uuid,uuid,bigint,text)','public.collab_cancel_segmented_service_export(uuid,uuid,uuid)','public.collab_inspect_segmented_service_frame(uuid,uuid,jsonb)'] loop
  if has_function_privilege('anon',signature,'EXECUTE') or has_function_privilege('service_role',signature,'EXECUTE') or not has_function_privilege('authenticated',signature,'EXECUTE') then raise exception 'bad API grants';end if;
 end loop;
 if has_function_privilege('authenticated','zscore_private.decode_service_segment(uuid,uuid,jsonb)','EXECUTE') or has_function_privilege('authenticated','zscore_private.segmented_service_page(uuid,uuid,integer,uuid,bigint)','EXECUTE') then raise exception 'plaintext helper exposed';end if;
 if has_table_privilege('authenticated','zscore_private.segmented_service_exports','SELECT') or has_table_privilege('authenticated','zscore_private.service_snapshot_revisions','SELECT') then raise exception 'private transport exposed';end if;
 if (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='zscore_private' and t.tgname in ('backup_revision_insert','backup_revision_update','backup_revision_delete','backup_revision_truncate') and t.tgenabled='O')<>32 then raise exception 'revision trigger coverage';end if;
end$$;
select 'PASS: segmented export closed gate, keyset empty pages, authenticated frame and privileges' as outcome;
