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
 begin perform public.collab_change_shared_contribution_in_lot(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,gen_random_uuid(),gen_random_uuid(),'submit',1,null,null,gen_random_uuid());raise exception 'closed scoped transition before feed fixture';exception when insufficient_privilege then null;end;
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
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;i uuid;v jsonb:=current_setting('zscore_test.observation')::jsonb;f jsonb;begin
 i:=(public.collab_create_shared_contribution(o,s,l,gen_random_uuid(),gen_random_uuid(),v,gen_random_uuid())->>'id')::uuid;
 perform public.collab_change_shared_contribution_in_lot(o,s,l,i,'submit',1,null,null,gen_random_uuid());
 perform set_config('zscore_test.contribution',i::text,true);
 f:=public.collab_service_notification_feed(o,s,(now() at time zone 'UTC')::date,50);
 if jsonb_array_length(f->'items')<>0 or f->'pending_contributions'<>'null'::jsonb or f->'pending_transfers'<>'null'::jsonb then raise exception 'author count leak';end if;
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;i uuid:=current_setting('zscore_test.contribution')::uuid;f jsonb;begin
 f:=public.collab_service_notification_feed(o,s,(now() at time zone 'UTC')::date,50);
 if f->>'pending_contributions'<>'1' or jsonb_array_length(f->'items')<>0 then raise exception 'review count incorrect';end if;
 perform public.collab_change_shared_contribution_in_lot(o,s,l,i,'validate',2,null,'Synthetic review, must not appear in feed',gen_random_uuid());
 f:=public.collab_service_notification_feed(o,s,(now() at time zone 'UTC')::date,50);
 if f->>'pending_contributions'<>'0' or jsonb_array_length(f->'items')<>0 then raise exception 'reviewer leak or stale count';end if;
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;f jsonb;begin
 f:=public.collab_service_notification_feed(o,s,(now() at time zone 'UTC')::date,50);
 if jsonb_array_length(f->'items')<>1 or f->'items'->0->>'kind'<>'contribution_validated' or f->'items'->0->>'object_id'<>current_setting('zscore_test.contribution') or f->'items'->0->>'revision'<>'3' then raise exception 'author decision missing';end if;
 if (select count(*) from jsonb_object_keys(f->'items'->0))<>4 or f::text like '%Synthetic review%' or f::text like '%observation%' then raise exception 'notification content leak';end if;
 begin perform public.collab_service_notification_feed(o,current_setting('zscore_test.other_service')::uuid,(now() at time zone 'UTC')::date,50);raise exception 'other service accepted';exception when insufficient_privilege then null;end;
 -- Inclusive UTC dates: today, the previous six days, and the previous 29 days.
 foreach f in array array[public.collab_service_notification_feed(o,s,(now() at time zone 'UTC')::date-6,50),public.collab_service_notification_feed(o,s,(now() at time zone 'UTC')::date-29,50)] loop
  if jsonb_array_length(f->'items')<>1 or f->'items'->0->>'kind'<>'contribution_validated' then raise exception 'inclusive window lost own decision';end if;
 end loop;
 begin perform public.collab_service_notification_feed(o,s,(now() at time zone 'UTC')::date-30,50);raise exception '31 calendar dates accepted';exception when invalid_parameter_value then null;end;
 begin perform public.collab_service_notification_feed(o,s,(now() at time zone 'UTC')::date+1,50);raise exception 'future date accepted';exception when invalid_parameter_value then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000004","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000004","aal":"aal2"}',true);
do $$begin begin perform public.collab_service_notification_feed(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,current_date,50);raise exception 'outsider feed';exception when insufficient_privilege then null;end;end$$;
rollback;
select 'PASS: local own notification, reviewer count, privacy, scope and bounded time' as outcome;
