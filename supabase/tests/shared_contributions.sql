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
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;v jsonb:=current_setting('zscore_test.observation')::jsonb;subject uuid:=gen_random_uuid();visit uuid:=gen_random_uuid();k uuid:=gen_random_uuid();c jsonb;i uuid;begin
 c:=public.collab_create_shared_contribution(o,s,l,subject,visit,v,k);i:=(c->>'id')::uuid;
 if c->>'status'<>'draft' or (c->>'revision')::int<>1 or c<>public.collab_create_shared_contribution(o,s,l,subject,visit,v,k) then raise exception 'creation replay';end if;
 begin perform public.collab_create_shared_contribution(o,s,l,subject,visit,v||'{"weight":12500}',k);raise exception 'changed replay';exception when unique_violation then null;end;
 begin perform public.collab_create_shared_contribution(o,s,l,subject,visit,v,gen_random_uuid());raise exception 'duplicate visit';exception when unique_violation then null;end;
 begin perform public.collab_create_shared_contribution(o,s,gen_random_uuid(),subject,gen_random_uuid(),v,gen_random_uuid());raise exception 'foreign lot';exception when insufficient_privilege then null;end;
 if (select count(*) from public.collab_list_shared_contributions(o,s,l,null,50))<>1 then raise exception 'own draft hidden';end if;
 if (select count(*) from public.collab_list_shared_contribution_history(o,s,i,0,50))<>1 then raise exception 'draft history';end if;
 begin perform public.collab_change_shared_contribution(o,s,i,'validate',1,null,'self',gen_random_uuid());raise exception 'author review';exception when insufficient_privilege then null;end;
 perform set_config('zscore_test.contribution',i::text,true);
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;i uuid:=current_setting('zscore_test.contribution')::uuid;begin
 if (select count(*) from public.collab_list_shared_contributions(o,s,l,null,50))<>0 then raise exception 'foreign draft leak';end if;
 begin perform public.collab_list_shared_contribution_history(o,s,i,0,50);raise exception 'foreign draft history';exception when insufficient_privilege then null;end;
 begin perform public.collab_change_shared_contribution(o,s,i,'edit',1,current_setting('zscore_test.observation')::jsonb,'not author',gen_random_uuid());raise exception 'silent edit allowed';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;i uuid:=current_setting('zscore_test.contribution')::uuid;k uuid:=gen_random_uuid();r jsonb;begin
 r:=public.collab_change_shared_contribution(o,s,i,'submit',1,null,null,k);
 if r->>'status'<>'submitted' or r<>public.collab_change_shared_contribution(o,s,i,'submit',1,null,null,k) then raise exception 'submit replay';end if;
 begin perform public.collab_change_shared_contribution(o,s,i,'edit',1,current_setting('zscore_test.observation')::jsonb,'stale',gen_random_uuid());raise exception 'stale accepted';exception when serialization_failure then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;i uuid:=current_setting('zscore_test.contribution')::uuid;begin
 if (select count(*) from public.collab_list_shared_contributions(o,s,l,null,50))<>1 then raise exception 'submitted hidden';end if;
 if public.collab_change_shared_contribution(o,s,i,'request_correction',2,null,'Synthetic correction',gen_random_uuid())->>'status'<>'correction' then raise exception 'correction failed';end if;
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;i uuid:=current_setting('zscore_test.contribution')::uuid;begin
 perform public.collab_change_shared_contribution(o,s,i,'edit',3,current_setting('zscore_test.observation')::jsonb||'{"weight":12100}','Synthetic correction',gen_random_uuid());
 perform public.collab_change_shared_contribution(o,s,i,'submit',4,null,null,gen_random_uuid());
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;i uuid:=current_setting('zscore_test.contribution')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;begin
 if public.collab_change_shared_contribution(o,s,i,'validate',5,null,'Synthetic review',gen_random_uuid())->>'status'<>'validated' then raise exception 'validation';end if;
 if public.collab_change_shared_contribution(o,s,i,'archive',6,null,'Synthetic archive',gen_random_uuid())->>'status'<>'archived' then raise exception 'archive';end if;
 if (select count(*) from public.collab_list_shared_contribution_history(o,s,i,0,50))<>7 then raise exception 'history missing';end if;
 if (select count(*) from public.collab_list_shared_contribution_history(o,s,i,2,2))<>2 then raise exception 'history pagination';end if;
 if not exists(select 1 from public.collab_list_shared_contributions(o,s,l,null,50) c where c.status='archived' and c.observation->>'weight'='12100' and c.created_by='81000000-0000-4000-8000-000000000002') then raise exception 'provenance changed';end if;
 begin perform public.collab_list_shared_contributions(o,current_setting('zscore_test.other_service')::uuid,l,null,50);raise exception 'cross service';exception when insufficient_privilege then null;end;
end$$;
-- Independently exercise reviewer self-validation and refusal.
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;i uuid;begin
 i:=(public.collab_create_shared_contribution(o,s,l,gen_random_uuid(),gen_random_uuid(),current_setting('zscore_test.observation')::jsonb,gen_random_uuid())->>'id')::uuid;
 perform public.collab_change_shared_contribution(o,s,i,'submit',1,null,null,gen_random_uuid());
 begin perform public.collab_change_shared_contribution(o,s,i,'validate',2,null,'self review',gen_random_uuid());raise exception 'reviewer self validation';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;i uuid;begin
 i:=(public.collab_create_shared_contribution(o,s,l,gen_random_uuid(),gen_random_uuid(),current_setting('zscore_test.observation')::jsonb,gen_random_uuid())->>'id')::uuid;
 perform public.collab_change_shared_contribution(o,s,i,'submit',1,null,null,gen_random_uuid());
 perform set_config('zscore_test.refusal',i::text,true);
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $$begin
 if public.collab_change_shared_contribution(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,current_setting('zscore_test.refusal')::uuid,'refuse',2,null,'Synthetic refusal',gen_random_uuid())->>'status'<>'refused' then raise exception 'refusal failed';end if;
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000004","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000004","aal":"aal2"}',true);
do $$begin begin perform public.collab_list_shared_contribution_history(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,current_setting('zscore_test.contribution')::uuid,0,50);raise exception 'outsider history';exception when insufficient_privilege then null;end;end$$;
reset role;
do $$begin
 if (select count(*) from zscore_private.shared_contributions)<>3 or (select count(*) from zscore_private.shared_contribution_events)<>12 then raise exception 'duplicate record/event';end if;
 if (select count(*) from zscore_private.shared_contribution_events where observation is not null)<>4 then raise exception 'unexpected copied payload';end if;
 if has_function_privilege('anon','public.collab_create_shared_contribution(uuid,uuid,uuid,uuid,uuid,jsonb,uuid)','EXECUTE') or has_table_privilege('authenticated','zscore_private.shared_contributions','SELECT') or has_table_privilege('authenticated','zscore_private.shared_contribution_events','INSERT') then raise exception 'unsafe grants';end if;
end$$;
select 'PASS: versioned synthetic observations, workflow, provenance, idempotence, revision, own/all, reviewer separation and history' as outcome;
rollback;
