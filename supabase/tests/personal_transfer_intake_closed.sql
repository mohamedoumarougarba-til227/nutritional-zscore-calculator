-- Closed-gate structural and input-contract checks only. No accounts or data writes.
do $$declare x jsonb:='[{"subject_key":"81000000-0000-8000-8000-000000000001","visit_key":"81000000-0000-8000-8000-000000000002","observation":{"schemaVersion":1,"growthProfile":"who","ageMode":"months","measurementDate":"2026-11-01","ageYears":2,"ageMonths":3,"gender":"F","position":"H","oedema":"n","weight":12000,"height":88}}]';bad jsonb;begin
 if (select synthetic_enabled from zscore_private.clinical_gate where singleton) is distinct from false then raise exception 'gate not closed';end if;
 perform zscore_private.validate_personal_transfer_items(x);
 foreach bad in array array['[]'::jsonb,'{}'::jsonb,x||x,jsonb_build_array(x->0||'{"name":"unexpected"}'::jsonb),jsonb_build_array(x->0||'{"visit_key":"bad"}'::jsonb)] loop
  begin perform zscore_private.validate_personal_transfer_items(bad);raise exception 'invalid transfer accepted';exception when invalid_parameter_value then null;end;
 end loop;
 if has_function_privilege('anon','public.collab_submit_personal_transfer(uuid,uuid,uuid,jsonb,uuid)','EXECUTE') or has_function_privilege('service_role','public.collab_read_personal_transfer(uuid,uuid,uuid,uuid)','EXECUTE') or has_table_privilege('authenticated','zscore_private.personal_transfer_requests','SELECT') or has_table_privilege('authenticated','zscore_private.personal_transfer_items','INSERT') then raise exception 'unsafe grants';end if;
 if not has_function_privilege('authenticated','public.collab_submit_personal_transfer(uuid,uuid,uuid,jsonb,uuid)','EXECUTE') then raise exception 'missing grant';end if;
 begin perform public.collab_submit_personal_transfer(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),x,gen_random_uuid());raise exception 'unauthenticated write';exception when insufficient_privilege then null;end;
 if (select count(*) from zscore_private.personal_transfer_requests)<>0 or (select count(*) from zscore_private.personal_transfer_items)<>0 then raise exception 'unexpected rows';end if;
end$$;
select 'PASS: closed gate, transfer shape, grants, no rows' as outcome;
