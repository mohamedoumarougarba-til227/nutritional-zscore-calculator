begin;
insert into auth.users(id,email,email_confirmed_at) values('61000000-0000-4000-8000-000000000001','clinical-owner@example.invalid',now()),('61000000-0000-4000-8000-000000000002','clinical-member@example.invalid',now());
insert into auth.sessions(id,user_id,aal) values('62000000-0000-4000-8000-000000000001','61000000-0000-4000-8000-000000000001','aal2'),('62000000-0000-4000-8000-000000000002','61000000-0000-4000-8000-000000000002','aal2');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"61000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"62000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
select set_config('zscore_test.org',public.collab_create_organization('Clinical synthetic','Owner',gen_random_uuid())::text,true);
select set_config('zscore_test.service',public.collab_create_service(current_setting('zscore_test.org')::uuid,'Service',gen_random_uuid())::text,true);
reset role;
insert into public.collab_org_memberships(organization_id,user_id,role) values(current_setting('zscore_test.org')::uuid,'61000000-0000-4000-8000-000000000002','member');
set local role authenticated;
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;u uuid:='61000000-0000-4000-8000-000000000002';k uuid:='63000000-0000-4000-8000-000000000001';v jsonb:='{"read_own":true,"read_all":false,"contribute":true,"review":false,"export":false,"restore":false}';begin
 if zscore_private.clinical_allowed(o,s,'read_all') then raise exception 'owner implicit clinical access';end if;
 perform public.collab_change_service_member(o,s,u,'contributor','active',0,'assign',gen_random_uuid());
 if (public.collab_clinical_authorization_context(o,s,u)->>'authorization_revision')::int<>0 then raise exception 'new context revision';end if;
 if (public.collab_clinical_authorization_context(o,s,u)->'ceilings'->>'review')::boolean then raise exception 'wrong ceiling';end if;
 begin perform public.collab_set_clinical_authorization(o,s,u,v,0,'old path',gen_random_uuid());raise exception 'old path enabled';exception when insufficient_privilege then null;end;
 begin perform public.collab_set_clinical_authorization_checked(o,s,u,v,0,1,2,'stale membership',gen_random_uuid());raise exception 'stale membership allowed';exception when serialization_failure then null;end;
 if public.collab_set_clinical_authorization_checked(o,s,u,v,0,1,1,'explicit',k)<>1 or public.collab_set_clinical_authorization_checked(o,s,u,v,0,1,1,'explicit',k)<>1 then raise exception 'grant replay';end if;
 begin perform public.collab_set_clinical_authorization_checked(o,s,u,v||'{"review":true,"read_all":true}',1,1,1,'invalid role',gen_random_uuid());raise exception 'role ceiling';exception when insufficient_privilege then null;end;
 begin perform public.collab_set_clinical_authorization_checked(o,s,u,v||'{"contribute":"true"}',1,1,1,'invalid type',gen_random_uuid());raise exception 'invalid type accepted';exception when invalid_parameter_value then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"61000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"62000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;begin
 if zscore_private.clinical_allowed(o,s,'contribute') then raise exception 'closed gate ignored';end if;
 begin perform public.collab_clinical_authorization_context(o,s,'61000000-0000-4000-8000-000000000002');raise exception 'ordinary member configuration access';exception when insufficient_privilege then null;end;
end$$;
reset role;
update zscore_private.clinical_gate set synthetic_enabled=true where singleton;
set local role authenticated;
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;begin
 if not zscore_private.clinical_allowed(o,s,'contribute') or not zscore_private.clinical_allowed(o,s,'read_own') or zscore_private.clinical_allowed(o,s,'read_all') or zscore_private.clinical_allowed(o,s,'review') or zscore_private.clinical_allowed(o,s,'export') then raise exception 'clinical scope';end if;
 if zscore_private.clinical_allowed(o,gen_random_uuid(),'read_own') then raise exception 'cross service';end if;
 begin perform count(*) from zscore_private.clinical_authorizations;raise exception 'private read';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"61000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"62000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
select public.collab_change_service_member(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,'61000000-0000-4000-8000-000000000002','reader','active',1,'role change',gen_random_uuid());
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;u uuid:='61000000-0000-4000-8000-000000000002';ctx jsonb;begin
 ctx:=public.collab_clinical_authorization_context(o,s,u);
 if (ctx->>'stale')::boolean is distinct from true or (ctx->>'authorization_revision')::int<>1 or (ctx->'permissions'->>'contribute')::boolean then raise exception 'stale context unsafe';end if;
 begin perform public.collab_set_clinical_authorization_checked(o,s,u,'{"read_own":true,"read_all":false,"contribute":false,"review":false,"export":false,"restore":false}',1,1,1,'stale form',gen_random_uuid());raise exception 'stale form accepted';exception when serialization_failure then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"61000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"62000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$begin if zscore_private.clinical_allowed(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,'contribute') then raise exception 'stale grant';end if;end$$;
reset role;
do $$begin
 if has_function_privilege('authenticated','public.collab_set_clinical_authorization(uuid,uuid,uuid,jsonb,bigint,text,uuid)','EXECUTE') or has_function_privilege('authenticated','zscore_private.set_clinical_authorization(uuid,uuid,uuid,jsonb,bigint,text,uuid)','EXECUTE') or has_function_privilege('anon','public.collab_clinical_authorization_context(uuid,uuid,uuid)','EXECUTE') then raise exception 'unsafe grant';end if;
end$$;
select 'PASS: checked clinical authorization, stale context, gate, grants, role ceilings and replay' as outcome;
rollback;
