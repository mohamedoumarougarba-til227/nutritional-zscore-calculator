-- Synthetic fixtures only; all changes rolled back.
begin;
insert into auth.users(id,email,email_confirmed_at) values
('71000000-0000-4000-8000-000000000001','lot-owner@example.invalid',now()),
('71000000-0000-4000-8000-000000000002','lot-contributor@example.invalid',now()),
('71000000-0000-4000-8000-000000000003','lot-outsider@example.invalid',now());
insert into auth.sessions(id,user_id,aal) select ('72000000-0000-4000-8000-'||right(id::text,12))::uuid,id,'aal2' from auth.users where id in ('71000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000002','71000000-0000-4000-8000-000000000003');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"72000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
select set_config('zscore_test.org',public.collab_create_organization('Synthetic lots','Owner',gen_random_uuid())::text,true);
select set_config('zscore_test.service',public.collab_create_service(current_setting('zscore_test.org')::uuid,'Synthetic service',gen_random_uuid())::text,true);
select set_config('zscore_test.other_service',public.collab_create_service(current_setting('zscore_test.org')::uuid,'Other synthetic service',gen_random_uuid())::text,true);
reset role;
insert into public.collab_org_memberships(organization_id,user_id,role) values(current_setting('zscore_test.org')::uuid,'71000000-0000-4000-8000-000000000002','member');
set local role authenticated;
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;u uuid:='71000000-0000-4000-8000-000000000002';v jsonb:='{"read_own":true,"read_all":false,"contribute":true,"review":false,"export":false,"restore":false}';begin
 perform public.collab_change_service_member(o,s,u,'contributor','active',0,'synthetic assignment',gen_random_uuid());
 perform public.collab_set_clinical_authorization_checked(o,s,u,v,0,1,1,'synthetic configuration',gen_random_uuid());
 begin perform public.collab_create_shared_lot(o,s,'No implicit rights',gen_random_uuid());raise exception 'owner implicit write';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"72000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;ctx jsonb;begin
 ctx:=public.collab_service_workspace_context(o,s);
 if ctx->>'account_id'<>auth.uid()::text or ctx->>'organization_id'<>o::text or ctx->>'service_id'<>s::text or (ctx->>'synthetic_enabled')::boolean or (ctx->'permissions'->>'contribute')::boolean then raise exception 'closed context unsafe';end if;
 begin perform public.collab_create_shared_lot(o,s,'Closed gate',gen_random_uuid());raise exception 'closed write';exception when insufficient_privilege then null;end;
 begin perform public.collab_list_shared_lots(o,s,null,10);raise exception 'closed read';exception when insufficient_privilege then null;end;
end$$;
reset role;
update zscore_private.clinical_gate set synthetic_enabled=true where singleton;
set local role authenticated;
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;t uuid:=current_setting('zscore_test.other_service')::uuid;k uuid:=gen_random_uuid();l uuid;begin
 l:=public.collab_create_shared_lot(o,s,' Synthetic lot ',k);
 if l is distinct from public.collab_create_shared_lot(o,s,'Synthetic lot',k) then raise exception 'replay mismatch';end if;
 begin perform public.collab_create_shared_lot(o,s,'Different lot',k);raise exception 'different replay';exception when unique_violation then null;end;
 perform public.collab_create_shared_lot(o,s,'Synthetic lot',gen_random_uuid());
 if (select count(*) from public.collab_list_shared_lots(o,s,null,100))<>2 then raise exception 'same-name lots collapsed';end if;
 if (select count(*) from public.collab_list_shared_lots(o,s,null,1))<>1 then raise exception 'page size';end if;
 if (select count(*) from public.collab_list_shared_lots(o,s,(select id from public.collab_list_shared_lots(o,s,null,1)),100))<>1 then raise exception 'cursor';end if;
 begin perform public.collab_list_shared_lots(o,t,null,10);raise exception 'foreign service read';exception when insufficient_privilege then null;end;
 begin perform public.collab_service_workspace_context(o,t);raise exception 'foreign context';exception when insufficient_privilege then null;end;
 begin perform public.collab_list_shared_lots(o,s,null,101);raise exception 'unbounded page';exception when invalid_parameter_value then null;end;
 begin perform count(*) from zscore_private.shared_lots;raise exception 'private table visible';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"72000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $$begin begin perform public.collab_list_shared_lots(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,null,10);raise exception 'outsider read';exception when insufficient_privilege then null;end;end$$;
select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"72000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
select public.collab_change_service_member(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,'71000000-0000-4000-8000-000000000002','reader','active',1,'synthetic role change',gen_random_uuid());
select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"72000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$begin begin perform public.collab_list_shared_lots(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,null,10);raise exception 'stale permission read';exception when insufficient_privilege then null;end;end$$;
reset role;
do $$begin
 if (select count(*) from zscore_private.shared_lots)<>2 then raise exception 'unexpected lot count';end if;
 if (select count(*) from zscore_private.audit_events where event_type='shared_lot_created')<>2 then raise exception 'duplicate/missing audit';end if;
 if has_function_privilege('anon','public.collab_create_shared_lot(uuid,uuid,text,uuid)','EXECUTE') or has_function_privilege('service_role','public.collab_list_shared_lots(uuid,uuid,uuid,integer)','EXECUTE') then raise exception 'unexpected grant';end if;
end$$;
select 'PASS: scoped workspace, closed gate, lot creation, idempotence, pagination, revocation, audit and grants' as outcome;
rollback;
