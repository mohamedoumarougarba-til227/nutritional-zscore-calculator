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
-- At this point the owner has administrative but no clinical authorization.
do $closed$declare o uuid:=current_setting('zscore_test.org')::uuid;d date:=current_date;v jsonb;begin
 v:=public.collab_organization_management_overview(o,d,d+1,null,1);
 if v->>'total_services'<>'2' or v->>'accessible_services'<>'0' or v->'metrics'<>'null'::jsonb or v->'eligible_people'<>'null'::jsonb then raise exception 'closed overview leaked clinical count';end if;
 begin perform public.collab_platform_management_overview();raise exception 'non platform owner access';exception when insufficient_privilege then null;end;
end$closed$;
reset role;
insert into zscore_private.platform_admins(user_id) values('81000000-0000-4000-8000-000000000004');
update zscore_private.clinical_gate set synthetic_enabled=true where singleton;
set local role authenticated;
do $rights$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid;u uuid:=auth.uid();a uuid:='81000000-0000-4000-8000-000000000002';ctx jsonb;begin
 foreach s in array array[current_setting('zscore_test.service')::uuid,current_setting('zscore_test.other_service')::uuid] loop
  perform public.collab_change_service_member(o,s,u,'manager','active',0,'Synthetic management',gen_random_uuid());
  ctx:=public.collab_clinical_authorization_context(o,s,u);
  perform public.collab_set_clinical_authorization_checked(o,s,u,'{"read_own":true,"read_all":true,"contribute":true,"review":true,"export":false,"restore":false}',(ctx->>'authorization_revision')::bigint,(ctx->>'org_revision')::bigint,(ctx->>'service_revision')::bigint,'Synthetic management',gen_random_uuid());
  if s=current_setting('zscore_test.other_service')::uuid then
   perform public.collab_change_service_member(o,s,a,'contributor','active',0,'Synthetic management',gen_random_uuid());
   perform public.collab_set_clinical_authorization_checked(o,s,a,'{"read_own":true,"read_all":false,"contribute":true,"review":false,"export":false,"restore":false}',0,1,1,'Synthetic management',gen_random_uuid());
  end if;
 end loop;
end$rights$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $author$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid;l uuid;i uuid;v jsonb:='{"schemaVersion":1,"growthProfile":"who","ageMode":"months","measurementDate":"2026-11-01","ageYears":2,"ageMonths":3,"gender":"F","position":"H","oedema":"n","weight":12000,"height":88,"muac":130,"careProtocol":"niger2025","maternalRisk":"n"}';begin
 foreach s in array array[current_setting('zscore_test.service')::uuid,current_setting('zscore_test.other_service')::uuid] loop
  l:=public.collab_create_shared_lot(o,s,'Synthetic dashboard lot',gen_random_uuid());
  i:=(public.collab_create_shared_contribution(o,s,l,gen_random_uuid(),gen_random_uuid(),v,gen_random_uuid())->>'id')::uuid;
  perform public.collab_change_shared_contribution_in_lot(o,s,l,i,'submit',1,null,null,gen_random_uuid());
  perform public.collab_create_shared_contribution(o,s,l,gen_random_uuid(),gen_random_uuid(),v,gen_random_uuid());
  perform public.collab_submit_personal_transfer(o,s,l,jsonb_build_array(jsonb_build_object('subject_key','81000000-0000-8000-8000-000000000021','visit_key','81000000-0000-8000-8000-000000000022','observation',v)),gen_random_uuid());
 end loop;
 begin perform public.collab_organization_management_overview(o,current_date,current_date+1,null,50);raise exception 'member organization overview';exception when insufficient_privilege then null;end;
end$author$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $org$declare o uuid:=current_setting('zscore_test.org')::uuid;d date:=(now() at time zone 'UTC')::date;v jsonb;w jsonb;cursor_id uuid;ctx jsonb;s uuid:=current_setting('zscore_test.other_service')::uuid;begin
 v:=public.collab_organization_management_overview(o,d,d+1,null,1);
 if v->>'total_services'<>'2' or v->>'accessible_services'<>'2' or v->'metrics'->>'first_submissions'<>'2' or v->'metrics'->>'contributions'<>'2' or v->'metrics'->>'submitted'<>'2' or v->'metrics'->>'pending_transfers'<>'2' or v->>'eligible_people'<>'3' or v->>'zero_people'<>'2' or jsonb_array_length(v->'rows')<>1 then raise exception 'organization totals or distinct professionals: %',v;end if;
 cursor_id:=(v->'rows'->0->>'service')::uuid;
 w:=public.collab_organization_management_overview(o,d,d+1,cursor_id,1);
 if w->'metrics'<>v->'metrics' or w->'rows'->0->>'service'=cursor_id::text then raise exception 'global totals or page cursor';end if;
 ctx:=public.collab_clinical_authorization_context(o,s,auth.uid());
 perform public.collab_set_clinical_authorization_checked(o,s,auth.uid(),'{"read_own":true,"read_all":true,"contribute":true,"review":false,"export":false,"restore":false}',(ctx->>'authorization_revision')::bigint,(ctx->>'org_revision')::bigint,(ctx->>'service_revision')::bigint,'Synthetic remove review',gen_random_uuid());
 v:=public.collab_organization_management_overview(o,d,d+1,null,50);
 if v->>'accessible_services'<>'2' or v->'metrics'->>'contributions'<>'2' or v->'metrics'->>'pending_transfers'<>'1' or not exists(select 1 from jsonb_array_elements(v->'rows') j where j->>'service'=s::text and j->'metrics'->>'pending_transfers'='0') then raise exception 'read-only service leaked foreign transfers';end if;
 ctx:=public.collab_clinical_authorization_context(o,s,auth.uid());
 perform public.collab_set_clinical_authorization_checked(o,s,auth.uid(),'{"read_own":false,"read_all":false,"contribute":false,"review":false,"export":false,"restore":false}',(ctx->>'authorization_revision')::bigint,(ctx->>'org_revision')::bigint,(ctx->>'service_revision')::bigint,'Synthetic revoke',gen_random_uuid());
 v:=public.collab_organization_management_overview(o,d,d+1,null,50);
 if v->>'accessible_services'<>'1' or v->'metrics'->>'contributions'<>'1' or not exists(select 1 from jsonb_array_elements(v->'rows') j where j->>'service'=s::text and j->'metrics'='null'::jsonb) then raise exception 'revoked service still visible';end if;
end$org$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000004","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000004","aal":"aal2"}',true);
do $platform$declare v jsonb;o uuid:=current_setting('zscore_test.org')::uuid;begin
 v:=public.collab_platform_management_overview();
 if v->>'accounts'<>'4' or v->>'organizations'<>'1' or v->>'services'<>'2' or v->>'unverified'<>'1' or (v->>'application_relation_bytes')::bigint<=0 or v ? 'contributions' then raise exception 'platform totals';end if;
 begin perform public.collab_organization_management_overview(o,current_date,current_date+1,null,25);raise exception 'implicit platform clinical access';exception when insufficient_privilege then null;end;
end$platform$;
reset role;
update zscore_private.platform_admins set active=false where user_id='81000000-0000-4000-8000-000000000004';
set local role authenticated;
do $revoked$begin
 begin perform public.collab_platform_management_overview();raise exception 'revoked platform access';exception when insufficient_privilege then null;end;
end$revoked$;
reset role;
rollback;
select 'PASS: organization dashboard full totals, distinct eligible, page and revoked scope; platform no clinical bypass' as outcome;
