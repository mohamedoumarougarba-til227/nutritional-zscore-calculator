begin;
insert into auth.users(id,email,email_confirmed_at) values('71000000-0000-4000-8000-000000000001','platform-test@example.invalid',now()),('71000000-0000-4000-8000-000000000002','platform-member@example.invalid',now());
insert into auth.sessions(id,user_id,aal) values('72000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000001','aal2'),('72000000-0000-4000-8000-000000000002','71000000-0000-4000-8000-000000000002','aal2');
insert into zscore_private.platform_admins(user_id) values('71000000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"72000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
select set_config('zscore_test.org',public.collab_create_organization('Platform synthetic','Member',gen_random_uuid())::text,true);
do $$begin
 if public.collab_platform_is_admin() or (public.collab_my_quota_summary()->>'organizations_limit')::int<>1 then raise exception 'baseline';end if;
 begin perform public.collab_platform_list_accounts(null,10);raise exception 'account leak';exception when insufficient_privilege then null;end;
 begin perform public.collab_platform_set_quota(auth.uid(),2,8,0,'forbidden',gen_random_uuid());raise exception 'self override';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"72000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$declare u uuid:='71000000-0000-4000-8000-000000000002'; k uuid:='73000000-0000-4000-8000-000000000001';begin
 if not public.collab_platform_is_admin() or (select count(*) from public.collab_platform_list_accounts(null,10))<>2 then raise exception 'admin denied';end if;
 if (select count(*) from public.collab_organizations)<>0 or zscore_private.clinical_allowed(current_setting('zscore_test.org')::uuid,gen_random_uuid(),'read_all') then raise exception 'platform data bypass';end if;
 if public.collab_platform_set_quota(u,2,9,0,'test override',k)<>1 or public.collab_platform_set_quota(u,2,9,0,'test override',k)<>1 then raise exception 'quota replay';end if;
 begin perform public.collab_platform_set_quota(auth.uid(),3,9,0,'self',gen_random_uuid());raise exception 'admin self override';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"71000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"72000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$begin if (public.collab_my_quota_summary(current_setting('zscore_test.org')::uuid)->>'services_limit')::int<>9 then raise exception 'effective override';end if;end$$;
reset role;
do $$begin if (select count(*) from zscore_private.quota_change_log where platform_actor_id='71000000-0000-4000-8000-000000000001')<>1 then raise exception 'audit actor';end if;end$$;
select 'PASS: platform role, bounded account listing, no tenant bypass, self override denial, quota replay, actor audit' as outcome;
rollback;
