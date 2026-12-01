-- Synthetic ownership test. Rollback.
begin;
insert into auth.users(id,email,email_confirmed_at) values('51000000-0000-4000-8000-000000000001','transfer-owner@example.invalid',now()),('51000000-0000-4000-8000-000000000002','transfer-admin@example.invalid',now()),('51000000-0000-4000-8000-000000000003','transfer-outsider@example.invalid',now());
insert into auth.sessions(id,user_id,aal) values('52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001','aal2'),('52000000-0000-4000-8000-000000000002','51000000-0000-4000-8000-000000000002','aal2'),('52000000-0000-4000-8000-000000000003','51000000-0000-4000-8000-000000000003','aal2');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"51000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"52000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
select set_config('zscore_test.org',public.collab_create_organization('Ownership test','Owner',gen_random_uuid())::text,true);
reset role;
insert into public.collab_org_memberships(organization_id,user_id,role) values(current_setting('zscore_test.org')::uuid,'51000000-0000-4000-8000-000000000002','admin');
set local role authenticated;
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;t uuid:='51000000-0000-4000-8000-000000000002';k uuid:='53000000-0000-4000-8000-000000000001';f uuid;begin
 if public.collab_ownership_offer_context(o,t)<>jsonb_build_object('owner_revision',1,'target_revision',1) then raise exception 'wrong revision context';end if;
 begin perform public.collab_ownership_offer_context(o,'51000000-0000-4000-8000-000000000003');raise exception 'outsider candidate';exception when insufficient_privilege then null;end;
 begin perform public.collab_ownership_offer_context(o,'51000000-0000-4000-8000-000000000001');raise exception 'self candidate';exception when invalid_parameter_value then null;end;
 f:=public.collab_offer_ownership(o,t,1,1,k);
 if f is distinct from public.collab_offer_ownership(o,t,1,1,k) then raise exception 'offer replay';end if;
 if (select count(*) from public.collab_list_ownership_offers(o,10))<>1 then raise exception 'offer list';end if;
 begin perform public.collab_resolve_ownership(f,'accept');raise exception 'self accept';exception when insufficient_privilege then null;end;
 perform public.collab_resolve_ownership(f,'cancel');
 f:=public.collab_offer_ownership(o,t,1,1,gen_random_uuid());
 perform set_config('zscore_test.offer',f::text,true);
end$$;
select set_config('request.jwt.claims','{"sub":"51000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"52000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $$begin
 begin perform public.collab_resolve_ownership(current_setting('zscore_test.offer')::uuid,'accept');raise exception 'outsider accepted';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"51000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"52000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;f uuid:=current_setting('zscore_test.offer')::uuid;begin
 if (select count(*) from public.collab_list_ownership_offers(o,10))<>1 then raise exception 'recipient offer invisible';end if;
 begin perform public.collab_ownership_offer_context(o,'51000000-0000-4000-8000-000000000001');raise exception 'admin context allowed';exception when insufficient_privilege then null;end;
 if public.collab_resolve_ownership(f,'accept') is distinct from o or public.collab_resolve_ownership(f,'accept') is distinct from o then raise exception 'transfer retry';end if;
 if zscore_private.org_role(o)<>'owner' then raise exception 'new owner missing';end if;
 if public.collab_ownership_offer_context(o,'51000000-0000-4000-8000-000000000001')<>jsonb_build_object('owner_revision',2,'target_revision',2) then raise exception 'new revision context';end if;
end$$;
reset role;
do $$begin
 if (select count(*) from public.collab_org_memberships where role='owner' and status='active')<>1 then raise exception 'owner invariant';end if;
 if (select role from public.collab_org_memberships where user_id='51000000-0000-4000-8000-000000000001')<>'admin' then raise exception 'old owner not demoted';end if;
 if (select count(*) from zscore_private.ownership_offers where accepted_at is not null)<>1 then raise exception 'duplicate transfer';end if;
end$$;
do $$begin
 if has_function_privilege('anon','public.collab_ownership_offer_context(uuid,uuid)','EXECUTE') or has_function_privilege('service_role','public.collab_ownership_offer_context(uuid,uuid)','EXECUTE') then raise exception 'unexpected grant';end if;
end$$;
select 'PASS: ownership context, consent, role ceiling, fresh revisions and grants' as outcome;
rollback;
