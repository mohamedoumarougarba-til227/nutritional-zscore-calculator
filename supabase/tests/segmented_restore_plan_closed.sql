-- Closed gate and synthetic empty dependency checks. No live write.
do $$declare o uuid:=gen_random_uuid();s uuid:=gen_random_uuid();r uuid:=gen_random_uuid();sig text;begin
 begin perform public.collab_begin_segmented_restore_plan(o,s,r,r);raise exception 'closed plan accepted';exception when insufficient_privilege then null;end;
 begin perform public.collab_next_segmented_restore_plan(o,s,r,r,1,repeat('a',64));raise exception 'closed plan step accepted';exception when insufficient_privilege then null;end;
 if zscore_private.restore_stage_has(r,1,r,0) then raise exception 'empty dependency';end if;
 if zscore_private.restore_stage_dependencies(r,1,jsonb_build_object('created_by',r)) then raise exception 'unknown identity';end if;
 if zscore_private.restore_plan_increment('{"lots":{"missing":0}}','lots','missing')<>'{"lots":{"missing":1}}'::jsonb then raise exception 'counter';end if;
 foreach sig in array array['public.collab_begin_segmented_restore_plan(uuid,uuid,uuid,uuid)','public.collab_next_segmented_restore_plan(uuid,uuid,uuid,uuid,bigint,text)'] loop
  if has_function_privilege('anon',sig,'EXECUTE') or has_function_privilege('service_role',sig,'EXECUTE') or not has_function_privilege('authenticated',sig,'EXECUTE') then raise exception 'plan API grants';end if;
 end loop;
 if has_table_privilege('authenticated','zscore_private.segmented_restore_plans','SELECT') or has_function_privilege('authenticated','zscore_private.restore_stage_disposition(uuid,uuid,uuid,integer,uuid,bigint,jsonb)','EXECUTE') then raise exception 'private comparison exposed';end if;
end$$;
select 'PASS: segmented restore plan closed gate, dependency helper and private privileges' as outcome;
