-- Run only on the isolated synthetic development database as postgres.
-- No user data, passwords, or privileged keys. All fixtures are rolled back.
begin;
insert into auth.users(id,email,email_confirmed_at) values
('11000000-0000-4000-8000-000000000001','zscore-fixture-a@example.invalid',now()),
('11000000-0000-4000-8000-000000000002','zscore-fixture-b@example.invalid',now()),
('11000000-0000-4000-8000-000000000003','zscore-fixture-c@example.invalid',now());
insert into auth.sessions(id,user_id,aal) values
('12000000-0000-4000-8000-000000000001','11000000-0000-4000-8000-000000000001','aal2'),
('12000000-0000-4000-8000-000000000002','11000000-0000-4000-8000-000000000002','aal2'),
('12000000-0000-4000-8000-000000000003','11000000-0000-4000-8000-000000000003','aal1');
-- Existing factor: this AAL1 session must still be refused for protected RPCs.
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values
('13000000-0000-4000-8000-000000000099','11000000-0000-4000-8000-000000000003','totp','verified',now(),now());
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"11000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"12000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$
declare a uuid;b uuid;s uuid;
begin
 a:=public.collab_create_organization('Synthetic A','Agent A','13000000-0000-4000-8000-000000000001');
 b:=public.collab_create_organization('Synthetic A','Agent A','13000000-0000-4000-8000-000000000001');
 if a is distinct from b then raise exception 'idempotence org failed';end if;
 perform set_config('zscore_test.org_a',a::text,true);
 s:=public.collab_create_service(a,'Synthetic Service A','13000000-0000-4000-8000-000000000002');
 if s is distinct from public.collab_create_service(a,'Synthetic Service A','13000000-0000-4000-8000-000000000002') then raise exception 'idempotence service failed';end if;
 perform set_config('zscore_test.service_a',s::text,true);
 if (select count(*) from public.collab_organizations)<>1 then raise exception 'owner read failed';end if;
 if (select count(*) from public.collab_org_memberships where organization_id=a and role='owner')<>1 then raise exception 'atomic ownership failed';end if;
 if (select count(*) from public.collab_services)<>1 then raise exception 'service read failed';end if;
 begin
 perform public.collab_create_organization('Different name','Agent A','13000000-0000-4000-8000-000000000001');
 raise exception 'changed request incorrectly accepted';
 exception when unique_violation then null;end;
 begin
 update public.collab_org_memberships set role='admin' where organization_id=a;
 raise exception 'direct membership mutation incorrectly accepted';
 exception when insufficient_privilege then null;end;
 begin
 perform count(*) from zscore_private.audit_events;
 raise exception 'audit leak';
 exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"11000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"12000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$
declare b uuid;
begin
 if (select count(*) from public.collab_organizations)<>0 or (select count(*) from public.collab_services)<>0 or (select count(*) from public.collab_profiles)<>0 then raise exception 'cross tenant leak';end if;
 begin
 perform public.collab_create_service(current_setting('zscore_test.org_a')::uuid,'Forbidden','13000000-0000-4000-8000-000000000003');
 raise exception 'foreign service creation accepted';
 exception when insufficient_privilege then null;end;
 b:=public.collab_create_organization('Synthetic B','Agent B','13000000-0000-4000-8000-000000000004');
 if (select count(*) from public.collab_organizations)<>1 then raise exception 'B scope failed';end if;
 if exists(select 1 from public.collab_organizations where id=current_setting('zscore_test.org_a')::uuid) then raise exception 'tenant A exposed';end if;
end$$;
select set_config('request.jwt.claims','{"sub":"11000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"12000000-0000-4000-8000-000000000003","aal":"aal1"}',true);
do $$begin
 begin
 perform public.collab_create_organization('MFA forbidden','Agent C','13000000-0000-4000-8000-000000000005');
 raise exception 'aal1 bootstrap incorrectly allowed';
 exception when insufficient_privilege then null;end;
end$$;
reset role;
insert into public.collab_org_memberships(organization_id,user_id,role) values(current_setting('zscore_test.org_a')::uuid,'11000000-0000-4000-8000-000000000003','member');
insert into public.collab_service_memberships(organization_id,service_id,user_id,role) values(current_setting('zscore_test.org_a')::uuid,current_setting('zscore_test.service_a')::uuid,'11000000-0000-4000-8000-000000000003','reader');
set local role authenticated;
do $$begin
 if (select count(*) from public.collab_organizations)<>1 or (select count(*) from public.collab_services)<>1 then raise exception 'reader access failed';end if;
 if (select count(*) from public.collab_service_memberships)<>1 then raise exception 'reader membership failed';end if;
 begin
 perform public.collab_create_service(current_setting('zscore_test.org_a')::uuid,'Forbidden','13000000-0000-4000-8000-000000000006');
 raise exception 'reader create service accepted';
 exception when insufficient_privilege then null;end;
end$$;
reset role;
update public.collab_org_memberships set status='revoked' where user_id='11000000-0000-4000-8000-000000000003';
set local role authenticated;
do $$begin
 if (select count(*) from public.collab_organizations)<>0 or (select count(*) from public.collab_services)<>0 or (select count(*) from public.collab_service_memberships)<>0 then raise exception 'revocation failed';end if;
end$$;
reset role;
set local role anon;
do $$begin
 begin perform count(*) from public.collab_organizations;raise exception 'anon read accepted';exception when insufficient_privilege then null;end;
 begin perform public.collab_create_organization('Anon','Anon','13000000-0000-4000-8000-000000000007');raise exception 'anon RPC accepted';exception when insufficient_privilege then null;end;
end$$;
reset role;
select 'PASS: owner, idempotence, collision, tenant isolation, direct DML denial, audit denial, MFA, reader, revocation, anonymous denial' as outcome;
rollback;
