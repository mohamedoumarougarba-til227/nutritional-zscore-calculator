begin;
insert into auth.users(id,email,email_confirmed_at) values('91000000-0000-4000-8000-000000000001','discovery-owner@example.invalid',now()),('91000000-0000-4000-8000-000000000002','discovery-member@example.invalid',now()),('91000000-0000-4000-8000-000000000003','discovery-other@example.invalid',now());
insert into auth.sessions(id,user_id,aal) values('92000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001','aal2'),('92000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000002','aal2'),('92000000-0000-4000-8000-000000000003','91000000-0000-4000-8000-000000000003','aal2');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"91000000-0000-4000-8000-000000000001","session_id":"92000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',true);
select set_config('zscore_test.org',public.collab_create_organization('Discovery synthetic','Owner',gen_random_uuid())::text,true);
select set_config('zscore_test.svc',public.collab_create_service(current_setting('zscore_test.org')::uuid,'Service one',gen_random_uuid())::text,true);
select public.collab_create_service(current_setting('zscore_test.org')::uuid,'Service two',gen_random_uuid());
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;begin
 if (select count(*) from public.collab_list_my_organizations(null,10))<>1 then raise exception 'org discovery';end if;
 if (select count(*) from public.collab_list_my_services(o,null,10))<>2 then raise exception 'owner service discovery';end if;
 if (select count(*) from public.collab_list_my_services(o,null,1))<>1 then raise exception 'bounded page';end if;
 begin perform public.collab_list_my_services(o,null,101);raise exception 'oversized page';exception when invalid_parameter_value then null;end;
end$$;
reset role;
insert into public.collab_org_memberships(organization_id,user_id,role) values(current_setting('zscore_test.org')::uuid,'91000000-0000-4000-8000-000000000002','member');
insert into public.collab_service_memberships(organization_id,service_id,user_id,role) values(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.svc')::uuid,'91000000-0000-4000-8000-000000000002','reader');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"91000000-0000-4000-8000-000000000002","session_id":"92000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}',true);
do $$begin
 if (select count(*) from public.collab_list_my_services(current_setting('zscore_test.org')::uuid,null,10))<>1 then raise exception 'service isolation';end if;
end$$;
select set_config('request.jwt.claims','{"sub":"91000000-0000-4000-8000-000000000003","session_id":"92000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal2"}',true);
do $$begin
 if (select count(*) from public.collab_list_my_organizations(null,10))<>0 then raise exception 'org leak';end if;
 begin perform public.collab_list_my_services(current_setting('zscore_test.org')::uuid,null,10);raise exception 'outsider access';exception when insufficient_privilege then null;end;
end$$;
reset role;
select 'PASS: bounded org and service discovery, owner/member isolation and outsider denial' as outcome;
rollback;
