-- Isolated synthetic DB; all fixtures rolled back.
begin;
insert into auth.users(id,email,email_confirmed_at) values('21000000-0000-4000-8000-000000000001','quota-a@example.invalid',now()),('21000000-0000-4000-8000-000000000002','quota-b@example.invalid',now());
insert into auth.sessions(id,user_id,aal) values('22000000-0000-4000-8000-000000000001','21000000-0000-4000-8000-000000000001','aal2'),('22000000-0000-4000-8000-000000000002','21000000-0000-4000-8000-000000000002','aal2');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"21000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"22000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$
declare a uuid; i int; s uuid; k uuid;
begin
 a:=public.collab_create_organization('Quota A','Agent A','23000000-0000-4000-8000-000000000001');
 perform set_config('zscore_test.quota_org',a::text,true);
 for i in 1..7 loop
  k:=('24000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid;
  s:=public.collab_create_service(a,'Service '||i,k);
  if s is distinct from public.collab_create_service(a,'Service '||i,k) then raise exception 'retry failed';end if;
 end loop;
 if (select count(*) from public.collab_services)<>7 then raise exception 'seven services expected';end if;
 begin perform public.collab_create_organization('Quota excess','Agent A',gen_random_uuid());raise exception 'second org accepted';exception when program_limit_exceeded then null;end;
 begin perform public.collab_create_service(a,'Service excess',gen_random_uuid());raise exception 'eighth service accepted';exception when program_limit_exceeded then null;end;
 begin perform zscore_private.set_account_quota('21000000-0000-4000-8000-000000000001',5,10,0,'forbidden',gen_random_uuid());raise exception 'self override allowed';exception when insufficient_privilege then null;end;
 begin perform count(*) from zscore_private.account_quota_overrides;raise exception 'private quota read allowed';exception when insufficient_privilege then null;end;
end$$;
reset role;
do $$declare v bigint;begin
 v:=zscore_private.set_account_quota('21000000-0000-4000-8000-000000000001',2,8,0,'synthetic approval','25000000-0000-4000-8000-000000000001');
 if v<>1 or v<>zscore_private.set_account_quota('21000000-0000-4000-8000-000000000001',2,8,0,'synthetic approval','25000000-0000-4000-8000-000000000001') then raise exception 'admin retry failed';end if;
 begin perform zscore_private.set_account_quota('21000000-0000-4000-8000-000000000001',3,8,0,'changed','25000000-0000-4000-8000-000000000001');raise exception 'changed retry allowed';exception when unique_violation then null;end;
 begin perform zscore_private.set_account_quota('21000000-0000-4000-8000-000000000001',3,8,0,'stale',gen_random_uuid());raise exception 'stale revision accepted';exception when serialization_failure then null;end;
end$$;
set local role authenticated;
do $$declare a uuid:=current_setting('zscore_test.quota_org')::uuid;begin
 perform public.collab_create_organization('Second A','Agent A',gen_random_uuid());
 perform public.collab_create_service(a,'Eighth',gen_random_uuid());
 begin perform public.collab_create_service(a,'Ninth',gen_random_uuid());raise exception 'ninth accepted';exception when program_limit_exceeded then null;end;
 begin perform public.collab_create_organization('Third','Agent A',gen_random_uuid());raise exception 'third accepted';exception when program_limit_exceeded then null;end;
end$$;
reset role;
do $$begin
 perform zscore_private.set_account_quota('21000000-0000-4000-8000-000000000001',null,null,1,'restore defaults','25000000-0000-4000-8000-000000000002');
 if (select count(*) from zscore_private.quota_change_log)<>2 then raise exception 'audit dedup failed';end if;
 if (select count(*) from public.collab_services)<>8 or (select count(*) from public.collab_organizations)<>2 then raise exception 'lowering destroyed data';end if;
end$$;
set local role authenticated;
do $$begin
 begin perform public.collab_create_service(current_setting('zscore_test.quota_org')::uuid,'Blocked after restore',gen_random_uuid());raise exception 'limit restore failed';exception when program_limit_exceeded then null;end;
end$$;
reset role;
select 'PASS: 1/7 defaults, admin override, request replay, stale revision, private access, restoration without deletion' as outcome;
rollback;
