-- Synthetic isolated database only. Roll back all fixtures.
begin;
insert into auth.users(id,email,email_confirmed_at) values
('11000000-0000-4000-8000-000000000001','optional-a@example.invalid',now()),
('11000000-0000-4000-8000-000000000002','optional-b@example.invalid',now()),
('11000000-0000-4000-8000-000000000003','optional-c@example.invalid',null);
insert into auth.sessions(id,user_id,aal) values
('12000000-0000-4000-8000-000000000001','11000000-0000-4000-8000-000000000001','aal1'),
('12000000-0000-4000-8000-000000000002','11000000-0000-4000-8000-000000000002','aal1'),
('12000000-0000-4000-8000-000000000003','11000000-0000-4000-8000-000000000003','aal1'),
('12000000-0000-4000-8000-000000000004','11000000-0000-4000-8000-000000000002','aal2');
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values
('13000000-0000-4000-8000-000000000001','11000000-0000-4000-8000-000000000002','totp','verified',now(),now());
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"11000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"12000000-0000-4000-8000-000000000001","aal":"aal1"}',true);
do $$ declare org uuid; begin
 if not zscore_private.session_ok(true) then raise exception 'optional MFA denied';end if;
 org:=public.collab_create_organization('Optional MFA A','Agent A','14000000-0000-4000-8000-000000000001');
 perform public.collab_create_service(org,'Service A','14000000-0000-4000-8000-000000000002');
 perform set_config('zscore_test.optional_org',org::text,true);
end $$;
select set_config('request.jwt.claims','{"sub":"11000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"12000000-0000-4000-8000-000000000002","aal":"aal1"}',true);
do $$ begin
 if zscore_private.session_ok(true) then raise exception 'enrolled factor bypass';end if;
 begin perform public.collab_create_organization('Forbidden','Agent B','14000000-0000-4000-8000-000000000003');raise exception 'enrolled factor accepted';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims','{"sub":"11000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"12000000-0000-4000-8000-000000000004","aal":"aal2"}',true);
do $$ begin
 if not zscore_private.session_ok(true) then raise exception 'valid aal2 denied';end if;
 begin perform public.collab_create_service(current_setting('zscore_test.optional_org')::uuid,'Foreign','14000000-0000-4000-8000-000000000004');raise exception 'cross tenant write';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims','{"sub":"11000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"12000000-0000-4000-8000-000000000003","aal":"aal1"}',true);
do $$ begin if zscore_private.session_ok(true) then raise exception 'unconfirmed account allowed';end if;end $$;
select set_config('request.jwt.claims','{"sub":"11000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"12000000-0000-4000-8000-000000000004","aal":"aal2"}',true);
do $$ begin if zscore_private.session_ok(true) then raise exception 'foreign session allowed';end if;end $$;
reset role;
delete from auth.sessions where id='12000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"11000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"12000000-0000-4000-8000-000000000001","aal":"aal1"}',true);
do $$ begin if zscore_private.session_ok(true) then raise exception 'revoked session allowed';end if;end $$;
reset role;
set local role anon;
do $$ begin begin perform public.collab_create_organization('Anon','Anon','14000000-0000-4000-8000-000000000005');raise exception 'anonymous allowed';exception when insufficient_privilege then null;end;end $$;
reset role;
rollback;
select 'PASS: optional MFA, enrolled factor, tenant isolation, confirmation, session identity, revocation, anon denial' as outcome;
