-- Closed-gate smoke test; no persistent fixture rows or exposed keys.
do $$declare o uuid:=gen_random_uuid();s uuid:=gen_random_uuid();b jsonb;state jsonb;plan jsonb;k zscore_private.service_backup_keys%rowtype;c bytea;encoded text;mac text;begin
 begin perform public.collab_service_restore_receipts(o,s,null,null,20);raise exception 'closed receipt lookup accepted';exception when insufficient_privilege then null;end;
 if has_function_privilege('anon','public.collab_service_restore_receipts(uuid,uuid,uuid,uuid,integer)','EXECUTE') or has_function_privilege('service_role','public.collab_service_restore_receipts(uuid,uuid,uuid,uuid,integer)','EXECUTE') or not has_function_privilege('authenticated','public.collab_service_restore_receipts(uuid,uuid,uuid,uuid,integer)','EXECUTE') then raise exception 'receipt grants';end if;
 begin perform public.collab_create_service_backup(o,s);raise exception 'closed export accepted';exception when insufficient_privilege then null;end;
 begin perform public.collab_inspect_service_backup(o,s,'AAAA',repeat('a',64));raise exception 'closed inspect accepted';exception when insufficient_privilege then null;end;
 begin perform public.collab_restore_service_backup(o,s,'AAAA',repeat('a',64),repeat('a',64),gen_random_uuid(),gen_random_uuid());raise exception 'closed restore accepted';exception when insufficient_privilege then null;end;
 state:=zscore_private.service_backup_state(o,s);
 b:=jsonb_build_object('format','zscore-service-backup','version',1,'backup_id',gen_random_uuid(),'organization_id',o,'service_id',s,'created_at',now(),'tables',state);
 select * into strict k from zscore_private.service_backup_keys where singleton;
 c:=extensions.pgp_sym_encrypt(b::text,encode(k.encryption_key,'hex'),'cipher-algo=aes256,compress-algo=0');encoded:=replace(encode(c,'base64'),chr(10),'');mac:=encode(extensions.hmac(c,k.mac_key,'sha256'),'hex');
 if zscore_private.decode_service_backup(o,s,encoded,mac)<>b then raise exception 'backup crypto roundtrip';end if;
 begin perform zscore_private.decode_service_backup(o,s,encoded,repeat('0',64));raise exception 'bad MAC accepted';exception when invalid_parameter_value then null;end;
 begin perform zscore_private.decode_service_backup(o,gen_random_uuid(),encoded,mac);raise exception 'wrong scope accepted';exception when insufficient_privilege then null;end;
 plan:=zscore_private.plan_service_backup(b,state);
 if (plan->>'missing')::int<>0 or (plan->>'conflicts')::int<>0 or plan->>'plan_digest' !~ '^[0-9a-f]{64}$' then raise exception 'empty plan';end if;
 b:=jsonb_set(b,'{tables,lots}',jsonb_build_array(jsonb_build_object('id',o,'name','synthetic')));
 plan:=zscore_private.plan_service_backup(b,state);
 if (plan->>'missing')::int<>1 or (plan->>'conflicts')::int<>0 then raise exception 'missing plan';end if;
 state:=jsonb_set(state,'{lots}',jsonb_build_array(jsonb_build_object('id',o,'name','different')));
 plan:=zscore_private.plan_service_backup(b,state);
 if (plan->>'missing')::int<>0 or (plan->>'conflicts')::int<>1 then raise exception 'conflict plan';end if;
end$$;select 'PASS closed gate, opaque synthetic crypto, scope and comparison' as result;
