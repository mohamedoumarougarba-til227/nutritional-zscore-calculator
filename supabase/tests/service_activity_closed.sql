-- Structural and closed-gate checks. Positive local fixtures are separate.
do $$begin
 if (select synthetic_enabled from zscore_private.clinical_gate where singleton) is distinct from false then raise exception 'gate not closed';end if;
 if has_function_privilege('anon','public.collab_service_activity(uuid,uuid,date,date,integer,integer)','EXECUTE') or has_function_privilege('service_role','public.collab_service_activity(uuid,uuid,date,date,integer,integer)','EXECUTE') or not has_function_privilege('authenticated','public.collab_service_activity(uuid,uuid,date,date,integer,integer)','EXECUTE') then raise exception 'incorrect grants';end if;
 begin perform public.collab_service_activity(gen_random_uuid(),gen_random_uuid(),current_date-7,current_date+1,0,25);raise exception 'unauthenticated activity read';exception when insufficient_privilege then null;end;
end$$;
select 'PASS: activity closed gate and grants' as outcome;
