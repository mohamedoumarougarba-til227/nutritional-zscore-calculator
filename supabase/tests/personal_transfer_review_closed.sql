-- Closed-gate contract checks, no account fixture or clinical writes.
do $$begin
 if (select synthetic_enabled from zscore_private.clinical_gate where singleton) is distinct from false then raise exception 'gate not closed';end if;
 if not zscore_private.valid_transfer_decision(array[]::integer[],2,'Refused') or not zscore_private.valid_transfer_decision(array[2],2,'Partial') or not zscore_private.valid_transfer_decision(array[1,2],2,'Accepted') then raise exception 'valid decisions rejected';end if;
 if zscore_private.valid_transfer_decision(array[1,1],2,'Duplicate') or zscore_private.valid_transfer_decision(array[3],2,'Out of range') or zscore_private.valid_transfer_decision(array[null::integer],2,'Null') or zscore_private.valid_transfer_decision(array[1],2,' ') or zscore_private.valid_transfer_decision(null,2,'Null array') then raise exception 'invalid decision accepted';end if;
 if has_table_privilege('authenticated','zscore_private.personal_transfer_decisions','INSERT') or has_table_privilege('authenticated','zscore_private.personal_transfer_materializations','SELECT') or has_function_privilege('anon','public.collab_review_personal_transfer(uuid,uuid,uuid,uuid,integer[],text,uuid)','EXECUTE') then raise exception 'unsafe grants';end if;
 begin perform public.collab_review_personal_transfer(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),array[1],'Synthetic',gen_random_uuid());raise exception 'unauthenticated review';exception when insufficient_privilege then null;end;
 if (select count(*) from zscore_private.personal_transfer_decisions)<>0 or (select count(*) from zscore_private.personal_transfer_materializations)<>0 then raise exception 'unexpected rows';end if;
end$$;
select 'PASS: closed gate, transfer decision contract, grants and no residual rows' as outcome;
