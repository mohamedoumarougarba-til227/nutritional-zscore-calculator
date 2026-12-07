-- Synthetic regression only; roll back all identities and records.
begin;
insert into auth.users(id,email,email_confirmed_at) values
('51000000-0000-4000-8000-000000000001','roster-owner@example.invalid',now()),
('51000000-0000-4000-8000-000000000002','roster-member@example.invalid',now()),
('51000000-0000-4000-8000-000000000003','roster-admin@example.invalid',now()),
('51000000-0000-4000-8000-000000000004','roster-other@example.invalid',now());
insert into auth.sessions(id,user_id,aal) select ('52000000-0000-4000-8000-'||right(id::text,12))::uuid,id,'aal2' from auth.users where id in ('51000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000002','51000000-0000-4000-8000-000000000003','51000000-0000-4000-8000-000000000004');
do $$begin
 if has_function_privilege('anon','public.collab_list_service_roster(uuid,uuid,uuid,integer)','EXECUTE') or has_function_privilege('anon','zscore_private.list_service_roster(uuid,uuid,uuid,integer)','EXECUTE') or has_function_privilege('service_role','public.collab_list_service_roster(uuid,uuid,uuid,integer)','EXECUTE') then raise exception 'unexpected grant';end if;
end$$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"51000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"52000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$declare o uuid;s uuid;begin
 o:=public.collab_create_organization('Roster synthetic','Owner',gen_random_uuid());
 s:=public.collab_create_service(o,'Roster service',gen_random_uuid());
 perform set_config('zscore_test.roster_org',o::text,true);perform set_config('zscore_test.roster_service',s::text,true);
end$$;
reset role;
insert into public.collab_org_memberships(organization_id,user_id,role) values(current_setting('zscore_test.roster_org')::uuid,'51000000-0000-4000-8000-000000000002','member'),(current_setting('zscore_test.roster_org')::uuid,'51000000-0000-4000-8000-000000000003','admin');
set local role authenticated;
do $$declare o uuid:=current_setting('zscore_test.roster_org')::uuid;s uuid:=current_setting('zscore_test.roster_service')::uuid;u uuid:='51000000-0000-4000-8000-000000000002';begin
 if (select count(*) from public.collab_list_service_roster(o,s,null,2))<>2 then raise exception 'page size';end if;
 if (select count(*) from public.collab_list_service_roster(o,s,u,100))<>1 then raise exception 'cursor';end if;
 if not exists(select 1 from public.collab_list_service_roster(o,s,null,100) where user_id=u and org_role='member' and org_status='active' and service_role is null and service_status is null and service_revision=0) then raise exception 'unassigned member missing';end if;
 if exists(select 1 from public.collab_list_service_roster(o,s,null,100) where user_id='51000000-0000-4000-8000-000000000004') then raise exception 'outside member leaked';end if;
 begin perform public.collab_list_service_roster(o,s,null,101);raise exception 'oversized page';exception when invalid_parameter_value then null;end;
 begin perform public.collab_list_service_roster(o,gen_random_uuid(),null,10);raise exception 'foreign service';exception when insufficient_privilege then null;end;
 perform public.collab_change_service_member(o,s,u,'contributor','active',0,'synthetic assignment',gen_random_uuid());
 if not exists(select 1 from public.collab_list_service_roster(o,s,null,100) where user_id=u and service_role='contributor' and service_status='active' and service_revision=1) then raise exception 'assignment not reflected';end if;
 perform public.collab_change_org_member(o,u,'member','suspended',1,'synthetic suspension',gen_random_uuid());
 if not exists(select 1 from public.collab_list_service_roster(o,s,null,100) where user_id=u and org_status='suspended' and service_status='suspended' and service_revision=2) then raise exception 'suspension not reflected';end if;
end$$;
select set_config('request.jwt.claims','{"sub":"51000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"52000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $$begin if (select count(*) from public.collab_list_service_roster(current_setting('zscore_test.roster_org')::uuid,current_setting('zscore_test.roster_service')::uuid,null,100))<>3 then raise exception 'admin roster';end if;end$$;
select set_config('request.jwt.claims','{"sub":"51000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"52000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$begin begin perform public.collab_list_service_roster(current_setting('zscore_test.roster_org')::uuid,current_setting('zscore_test.roster_service')::uuid,null,10);raise exception 'suspended access';exception when insufficient_privilege then null;end;end$$;
select set_config('request.jwt.claims','{"sub":"51000000-0000-4000-8000-000000000004","role":"authenticated","session_id":"52000000-0000-4000-8000-000000000004","aal":"aal2"}',true);
do $$begin begin perform public.collab_list_service_roster(current_setting('zscore_test.roster_org')::uuid,current_setting('zscore_test.roster_service')::uuid,null,10);raise exception 'foreign org access';exception when insufficient_privilege then null;end;end$$;
select set_config('request.jwt.claims','{"sub":"51000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"52000000-0000-4000-8000-000000000001","aal":"aal1"}',true);
do $$begin begin perform public.collab_list_service_roster(current_setting('zscore_test.roster_org')::uuid,current_setting('zscore_test.roster_service')::uuid,null,10);raise exception 'aal1 access';exception when insufficient_privilege then null;end;end$$;
reset role;
select 'PASS: service roster, assignment, suspension, cursor, scope, grants, MFA' as outcome;
rollback;
