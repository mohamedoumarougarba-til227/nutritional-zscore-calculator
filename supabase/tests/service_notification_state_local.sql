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
select set_config('zscore_test.invite',public.collab_create_invitation(current_setting('zscore_test.org')::uuid,null,'workflow-outsider@example.invalid','member',null,repeat('a',64),gen_random_uuid())::text,true);
do $invitations$begin
 if public.collab_my_pending_invitation_count()<>0 then raise exception 'other recipient count leak';end if;
end$invitations$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000004","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000004","aal":"aal2"}',true);
do $invitations$begin
 if public.collab_my_pending_invitation_count()<>1 then raise exception 'own pending invite missing';end if;
end$invitations$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$begin begin perform public.collab_create_shared_contribution(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'{}',gen_random_uuid());raise exception 'closed write';exception when insufficient_privilege then null;end;end$$;
do $closed_gate$begin
 begin perform public.collab_change_shared_contribution_in_lot(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,gen_random_uuid(),gen_random_uuid(),'submit',1,null,null,gen_random_uuid());raise exception 'closed scoped transition before feed fixture';exception when insufficient_privilege then null;end;
end$closed_gate$;
do $closed$begin
 begin perform public.collab_service_notification_page(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,current_date,50,null,null,null);raise exception 'closed notification page';exception when insufficient_privilege then null;end;
end$closed$;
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
do $author$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;i uuid;v jsonb:=current_setting('zscore_test.observation')::jsonb;n integer;ids uuid[]:='{}';begin
 for n in 1..3 loop
  i:=(public.collab_create_shared_contribution(o,s,l,gen_random_uuid(),gen_random_uuid(),v,gen_random_uuid())->>'id')::uuid;
  perform public.collab_change_shared_contribution_in_lot(o,s,l,i,'submit',1,null,null,gen_random_uuid());ids:=array_append(ids,i);
 end loop;
 perform set_config('zscore_test.ids',ids::text,true);
end$author$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $reviewer$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;i uuid;f jsonb;begin
 f:=public.collab_service_notification_page(o,s,(now() at time zone 'UTC')::date,2,null,null,null);
 if f->>'pending_contributions'<>'3' or f->>'unread_count'<>'0' then raise exception 'review counters';end if;
 foreach i in array current_setting('zscore_test.ids')::uuid[] loop
  perform public.collab_change_shared_contribution_in_lot(o,s,l,i,'validate',2,null,'Synthetic',gen_random_uuid());
 end loop;
 i:=(current_setting('zscore_test.ids')::uuid[])[1];
 begin perform public.collab_set_service_notification_read(o,s,'contribution_validated',i,3,true);raise exception 'foreign read mark accepted';exception when insufficient_privilege then null;end;
end$reviewer$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $page$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;d date:=(now() at time zone 'UTC')::date;f jsonb;g jsonb;first_item jsonb;last_item jsonb;begin
 f:=public.collab_service_notification_page(o,s,d,2,null,null,null);
 if f->>'unread_count'<>'3' or f->>'only_unread'<>'false' or f->>'truncated'<>'true' or jsonb_array_length(f->'items')<>2 then raise exception 'first page';end if;
 first_item:=f->'items'->0;last_item:=f->'items'->1;
 g:=public.collab_service_notification_page(o,s,d,2,last_item->>'kind',(last_item->>'object_id')::uuid,(last_item->>'revision')::bigint);
 if jsonb_array_length(g->'items')<>1 or g->>'truncated'<>'false' or g->'items'->0->>'object_id' in (first_item->>'object_id',last_item->>'object_id') then raise exception 'cursor duplicate or gap';end if;
 perform public.collab_set_service_notification_read(o,s,first_item->>'kind',(first_item->>'object_id')::uuid,3,true);
 perform public.collab_set_service_notification_read(o,s,first_item->>'kind',(first_item->>'object_id')::uuid,3,true);
 f:=public.collab_service_notification_page(o,s,d,50,null,null,null);
 if f->>'unread_count'<>'2' or (f->'items'->0->>'read')<>'true' or jsonb_array_length(f->'items')<>3 then raise exception 'idempotent read';end if;
 perform public.collab_set_service_notification_preference(o,s,true);
 g:=public.collab_service_notification_page(o,s,d,50,null,null,null);
 if g->>'only_unread'<>'true' or jsonb_array_length(g->'items')<>2 or g->>'unread_count'<>'2' then raise exception 'unread preference';end if;
 perform public.collab_set_service_notification_read(o,s,first_item->>'kind',(first_item->>'object_id')::uuid,3,false);
 g:=public.collab_service_notification_page(o,s,d,50,null,null,null);
 if g->>'unread_count'<>'3' or jsonb_array_length(g->'items')<>3 then raise exception 'mark unread';end if;
 begin perform public.collab_service_notification_page(o,s,d,2,'contribution_validated',gen_random_uuid(),3);raise exception 'invalid cursor accepted';exception when invalid_parameter_value then null;end;
 begin perform public.collab_set_service_notification_preference(o,current_setting('zscore_test.other_service')::uuid,true);raise exception 'foreign preference';exception when insufficient_privilege then null;end;
 if (public.collab_service_notification_range(o,s,d,d,50,null,null,null)->>'unread_count')<>'3' then raise exception 'date range parity';end if;
 begin perform public.collab_service_notification_range(o,s,d,d-1,50,null,null,null);raise exception 'invalid range accepted';exception when invalid_parameter_value then null;end;
 begin perform public.collab_service_notification_range(o,s,d-366,d,50,null,null,null);raise exception 'oversize range accepted';exception when invalid_parameter_value then null;end;
end$page$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $private$declare f jsonb;begin
 f:=public.collab_service_notification_page(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,(now() at time zone 'UTC')::date,50,null,null,null);
 if f->>'only_unread'<>'false' or f->>'unread_count'<>'0' then raise exception 'other account preference leaked';end if;
end$private$;
-- Backdate only synthetic rows created inside this rolled-back local fixture.
reset role;
update zscore_private.shared_contribution_events
 set created_at=((now() at time zone 'UTC')::date-45)::timestamp at time zone 'UTC'
 where organization_id=current_setting('zscore_test.org')::uuid
 and service_id=current_setting('zscore_test.service')::uuid
 and contribution_id=any((current_setting('zscore_test.ids')::uuid[])[1:2])
 and action='validate';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $historical$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;d date:=(now() at time zone 'UTC')::date;f jsonb;g jsonb;i jsonb;begin
 perform public.collab_set_service_notification_preference(o,s,false);
 f:=public.collab_service_notification_range(o,s,d-45,d-45,1,null,null,null);
 if jsonb_array_length(f->'items')<>1 or f->>'truncated'<>'true' or f->>'unread_count'<>'0' or f->'items'->0->'read' is distinct from 'null'::jsonb then raise exception 'historical first page or unknown read status';end if;
 i:=f->'items'->0;
 g:=public.collab_service_notification_range(o,s,d-45,d-45,1,i->>'kind',(i->>'object_id')::uuid,(i->>'revision')::bigint);
 if jsonb_array_length(g->'items')<>1 or g->>'truncated'<>'false' or g->'items'->0->>'object_id'=i->>'object_id' or g->'items'->0->'read' is distinct from 'null'::jsonb then raise exception 'historical cursor duplicate/gap';end if;
 g:=public.collab_service_notification_range(o,s,d-45,d,50,null,null,null);
 if jsonb_array_length(g->'items')<>3 or g->>'unread_count'<>'1' then raise exception 'mixed historical and recent events';end if;
 perform public.collab_set_service_notification_preference(o,s,true);
 g:=public.collab_service_notification_range(o,s,d-45,d,50,null,null,null);
 if jsonb_array_length(g->'items')<>1 or g->'items'->0->'read' is distinct from 'false'::jsonb then raise exception 'unknown state classified as unread';end if;
 begin perform public.collab_set_service_notification_read(o,s,i->>'kind',(i->>'object_id')::uuid,(i->>'revision')::bigint,true);raise exception 'obsolete read-state write accepted';exception when insufficient_privilege then null;end;
 begin perform public.collab_service_notification_range(o,current_setting('zscore_test.other_service')::uuid,d-45,d,50,null,null,null);raise exception 'foreign service historical read accepted';exception when insufficient_privilege then null;end;
end$historical$;
select 'PASS: historical events at 45 days, exact date, pagination, unknown read state and scoped access' as outcome;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $history_private$declare f jsonb;begin
 f:=public.collab_service_notification_range(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,current_date-60,current_date,50,null,null,null);
 if jsonb_array_length(f->'items')<>0 then raise exception 'historical events leaked to another authorized reviewer';end if;
end$history_private$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000004","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000004","aal":"aal2"}',true);
do $outsider$begin
 begin perform public.collab_service_notification_page(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,current_date,50,null,null,null);raise exception 'outsider page';exception when insufficient_privilege then null;end;
 begin perform public.collab_service_notification_range(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,current_date-60,current_date-31,50,null,null,null);raise exception 'outsider range';exception when insufficient_privilege then null;end;
end$outsider$;
reset role;
do $grants$begin
 if has_table_privilege('authenticated','zscore_private.service_notification_reads','select') or has_table_privilege('authenticated','zscore_private.service_notification_preferences','update') or has_function_privilege('authenticated','zscore_private.own_notification_events(uuid,uuid,uuid,date,date)','execute') or has_function_privilege('anon','public.collab_my_pending_invitation_count()','execute') then raise exception 'unsafe notification grants';end if;
end$grants$;
rollback;
select 'PASS: notification state, preference, keyset page and verified identity invitation count' as outcome;
