-- LOCAL isolated synthetic qualification only. Run with psql -v ON_ERROR_STOP=1 -v zscore_local_fixture=true.
\if :{?zscore_local_fixture}
\else
\echo 'Refusing: isolated synthetic local fixture required.'
\quit
\endif
-- Synthetic-only fixtures; entire transaction rolled back.
begin;
insert into auth.users(id,email,email_confirmed_at) values
('81000000-0000-4000-8000-000000000001','workflow-owner@example.invalid',now()),
('81000000-0000-4000-8000-000000000002','workflow-author@example.invalid',now()),
('81000000-0000-4000-8000-000000000003','workflow-reviewer@example.invalid',now()),
('81000000-0000-4000-8000-000000000004','workflow-outsider@example.invalid',now());
insert into auth.sessions(id,user_id,aal) select ('82000000-0000-4000-8000-'||right(id::text,12))::uuid,id,'aal2' from auth.users where id in ('81000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000002','81000000-0000-4000-8000-000000000003','81000000-0000-4000-8000-000000000004');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
select set_config('zscore_test.org',public.collab_create_organization('Synthetic workflow','Owner',gen_random_uuid())::text,true);
select set_config('zscore_test.service',public.collab_create_service(current_setting('zscore_test.org')::uuid,'Synthetic service',gen_random_uuid())::text,true);
select set_config('zscore_test.other_service',public.collab_create_service(current_setting('zscore_test.org')::uuid,'Other service',gen_random_uuid())::text,true);
reset role;
insert into public.collab_org_memberships(organization_id,user_id,role) values
(current_setting('zscore_test.org')::uuid,'81000000-0000-4000-8000-000000000002','member'),
(current_setting('zscore_test.org')::uuid,'81000000-0000-4000-8000-000000000003','member');
set local role authenticated;
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;a uuid:='81000000-0000-4000-8000-000000000002';r uuid:='81000000-0000-4000-8000-000000000003';begin
 perform public.collab_change_service_member(o,s,a,'contributor','active',0,'synthetic',gen_random_uuid());
 perform public.collab_change_service_member(o,s,r,'manager','active',0,'synthetic',gen_random_uuid());
 perform public.collab_set_clinical_authorization_checked(o,s,a,'{"read_own":true,"read_all":false,"contribute":true,"review":false,"export":false,"restore":false}',0,1,1,'synthetic',gen_random_uuid());
 perform public.collab_set_clinical_authorization_checked(o,s,r,'{"read_own":true,"read_all":true,"contribute":true,"review":true,"export":false,"restore":false}',0,1,1,'synthetic',gen_random_uuid());
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$begin begin perform public.collab_create_shared_contribution(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'{}',gen_random_uuid());raise exception 'closed write';exception when insufficient_privilege then null;end;end$$;
do $closed_gate$begin
 begin perform public.collab_change_shared_contribution_in_lot(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,gen_random_uuid(),gen_random_uuid(),'submit',1,null,null,gen_random_uuid());raise exception 'closed scoped transition';exception when insufficient_privilege then null;end;
end$closed_gate$;
reset role;
update zscore_private.clinical_gate set synthetic_enabled=true where singleton;
do $$declare v jsonb:='{"schemaVersion":1,"growthProfile":"who","ageMode":"months","measurementDate":"2026-11-01","ageYears":2,"ageMonths":3,"gender":"F","position":"H","oedema":"n","weight":12000,"height":88,"muac":130,"careProtocol":"niger2025","maternalRisk":"n"}';b jsonb;begin
 perform zscore_private.validate_shared_observation(v);
 perform zscore_private.validate_shared_observation('{"schemaVersion":1,"growthProfile":"us","ageMode":"dates","measurementDate":"2026-11-01","birthDate":"2020-11-01","gender":"M","position":"H","oedema":"","weight":20000,"height":115}');
 perform zscore_private.validate_shared_observation('{"schemaVersion":1,"growthProfile":"intergrowth","ageMode":"pma","measurementDate":"2026-11-01","postmenstrualDays":224,"gender":"M","position":"L","oedema":"n","height":41}');
 perform zscore_private.validate_shared_observation('{"schemaVersion":1,"growthProfile":"intergrowth","ageMode":"days","measurementDate":"2026-11-01","ageDays":14,"gestationalAgeWeeks":30,"gestationalAgeDays":0,"gender":"F","position":"L","oedema":"n","weight":1500}');
 foreach b in array array[v||'{"name":"Not allowed"}',v||'{"weight":"12000"}',v||'{"measurementDate":"2026-02-30"}',v||'{"ageDays":30}',v||'{"ageMonths":12}',v||'{"oedemaGrade":"3"}',v||'{"careProtocol":"unknown"}',v||'{"schemaVersion":2}',v||'{"result":{"value":0}}'] loop
  begin perform zscore_private.validate_shared_observation(b);raise exception 'invalid observation accepted';exception when invalid_parameter_value then null;end;
 end loop;
 perform set_config('zscore_test.observation',v::text,true);
end$$;
set local role authenticated;
select set_config('zscore_test.lot',public.collab_create_shared_lot(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,'Synthetic lot',gen_random_uuid())::text,true);
-- Simulate a pre-upgrade committed request via the preserved owner-only implementation.
select set_config('zscore_test.legacy_id',(public.collab_create_shared_contribution(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,current_setting('zscore_test.lot')::uuid,gen_random_uuid(),gen_random_uuid(),current_setting('zscore_test.observation')::jsonb,gen_random_uuid())->>'id'),true);
select set_config('zscore_test.legacy_key',gen_random_uuid()::text,true);
reset role;
select set_config('zscore_test.legacy_receipt',zscore_private.change_shared_contribution(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,current_setting('zscore_test.legacy_id')::uuid,'submit',1,null,null,current_setting('zscore_test.legacy_key')::uuid)::text,true);
set local role authenticated;
do $$begin
 if public.collab_change_shared_contribution_in_lot(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,current_setting('zscore_test.lot')::uuid,current_setting('zscore_test.legacy_id')::uuid,'submit',1,null,null,current_setting('zscore_test.legacy_key')::uuid)<>current_setting('zscore_test.legacy_receipt')::jsonb then raise exception 'legacy receipt changed';end if;
end$$;
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;other uuid;i uuid;k uuid:=gen_random_uuid();r jsonb;v jsonb:=current_setting('zscore_test.observation')::jsonb;begin
 other:=public.collab_create_shared_lot(o,s,'Other lot same service',gen_random_uuid());
 i:=(public.collab_create_shared_contribution(o,s,l,gen_random_uuid(),gen_random_uuid(),v,gen_random_uuid())->>'id')::uuid;
 begin perform public.collab_change_shared_contribution_in_lot(o,s,other,i,'submit',1,null,null,k);raise exception 'wrong lot accepted';exception when insufficient_privilege then null;end;
 begin perform public.collab_change_shared_contribution_in_lot(o,s,l,i,'edit',1,v,'no evidence',gen_random_uuid());raise exception 'unproven edit accepted';exception when invalid_parameter_value then null;end;
 r:=public.collab_change_shared_contribution_in_lot(o,s,l,i,'submit',1,null,null,k);
 if r->>'status'<>'submitted' or r->>'revision'<>'2' or r<>public.collab_change_shared_contribution_in_lot(o,s,l,i,'submit',1,null,null,k) then raise exception 'submit replay';end if;
 begin perform public.collab_change_shared_contribution_in_lot(o,s,other,i,'submit',1,null,null,k);raise exception 'wrong lot replay accepted';exception when insufficient_privilege then null;end;
 perform set_config('zscore_test.contribution',i::text,true);perform set_config('zscore_test.other_lot',other::text,true);
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;i uuid:=current_setting('zscore_test.contribution')::uuid;k uuid:=gen_random_uuid();r jsonb;begin
 begin perform public.collab_change_shared_contribution_in_lot(o,s,current_setting('zscore_test.other_lot')::uuid,i,'validate',2,null,'synthetic',k);raise exception 'wrong review lot accepted';exception when insufficient_privilege then null;end;
 r:=public.collab_change_shared_contribution_in_lot(o,s,l,i,'validate',2,null,'synthetic',k);
 if r->>'status'<>'validated' or r<>public.collab_change_shared_contribution_in_lot(o,s,l,i,'validate',2,null,'synthetic',k) then raise exception 'review replay';end if;
end$$;
reset role;
do $$begin
 if (select count(*) from zscore_private.shared_contribution_events where contribution_id=current_setting('zscore_test.contribution')::uuid)<>3 then raise exception 'duplicate event';end if;
 if has_function_privilege('authenticated','public.collab_change_shared_contribution(uuid,uuid,uuid,text,bigint,jsonb,text,uuid)','EXECUTE') or has_function_privilege('authenticated','zscore_private.change_shared_contribution(uuid,uuid,uuid,text,bigint,jsonb,text,uuid)','EXECUTE') or has_function_privilege('anon','public.collab_change_shared_contribution_in_lot(uuid,uuid,uuid,uuid,text,bigint,jsonb,text,uuid)','EXECUTE') then raise exception 'unsafe transition grants';end if;
end$$;
rollback;
select 'PASS: scoped transition candidate, wrong lot rejection, replay and grants' as outcome;
