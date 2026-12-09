-- Synthetic membership regression; rollback all fixtures.
begin;
insert into auth.users(id,email,email_confirmed_at) values
('41000000-0000-4000-8000-000000000001','member-owner@example.invalid',now()),
('41000000-0000-4000-8000-000000000002','member-admin@example.invalid',now()),
('41000000-0000-4000-8000-000000000003','member-person@example.invalid',now()),
('41000000-0000-4000-8000-000000000004','member-outsider@example.invalid',now());
insert into auth.sessions(id,user_id,aal) select ('42000000-0000-4000-8000-'||right(id::text,12))::uuid,id,'aal2' from auth.users where email like 'member-%@example.invalid';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"41000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"42000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$declare o uuid;s uuid;begin
 o:=public.collab_create_organization('Membership test','Owner',gen_random_uuid());
 s:=public.collab_create_service(o,'Synthetic service',gen_random_uuid());
 perform set_config('zscore_test.org',o::text,true);perform set_config('zscore_test.service',s::text,true);
end$$;
reset role;
insert into public.collab_org_memberships(organization_id,user_id,role) values(current_setting('zscore_test.org')::uuid,'41000000-0000-4000-8000-000000000002','admin'),(current_setting('zscore_test.org')::uuid,'41000000-0000-4000-8000-000000000003','member');
set local role authenticated;
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;u uuid:='41000000-0000-4000-8000-000000000003';k uuid:='43000000-0000-4000-8000-000000000001';v bigint;begin
 if (select count(*) from public.collab_list_members(o,null,null,2))<>2 then raise exception 'page size';end if;
 if (select count(*) from public.collab_list_members(o,null,'41000000-0000-4000-8000-000000000002',100))<>1 then raise exception 'cursor';end if;
 begin perform public.collab_list_members(o,null,null,101);raise exception 'oversized page';exception when invalid_parameter_value then null;end;
 v:=public.collab_change_service_member(o,s,u,'contributor','active',0,'synthetic assignment',k);
 if v<>1 or v<>public.collab_change_service_member(o,s,u,'contributor','active',0,'synthetic assignment',k) then raise exception 'idempotence';end if;
 begin perform public.collab_change_service_member(o,s,u,'reader','active',0,'synthetic assignment',k);raise exception 'payload collision';exception when unique_violation then null;end;
 begin perform public.collab_change_service_member(o,s,u,'reader','active',0,'stale',gen_random_uuid());raise exception 'stale revision';exception when serialization_failure then null;end;
 begin perform public.collab_change_service_member(o,gen_random_uuid(),u,'reader','active',0,'foreign',gen_random_uuid());raise exception 'foreign service';exception when insufficient_privilege then null;end;
 begin perform public.collab_change_org_member(o,'41000000-0000-4000-8000-000000000001','member','revoked',1,'owner protection',gen_random_uuid());raise exception 'owner removal';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"41000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"42000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;u uuid:='41000000-0000-4000-8000-000000000003';begin
 begin perform public.collab_change_org_member(o,u,'admin','active',1,'escalation',gen_random_uuid());raise exception 'admin escalation';exception when insufficient_privilege then null;end;
 begin perform public.collab_change_service_member(o,s,'41000000-0000-4000-8000-000000000002','manager','active',0,'self assignment',gen_random_uuid());raise exception 'self assignment';exception when insufficient_privilege then null;end;
 if public.collab_change_org_member(o,u,'member','suspended',1,'suspend','43000000-0000-4000-8000-000000000002')<>2 then raise exception 'suspension';end if;
end$$;
select set_config('request.jwt.claims','{"sub":"41000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"42000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $$begin
 if (select count(*) from public.collab_organizations)<>0 or (select count(*) from public.collab_services)<>0 then raise exception 'suspended access';end if;
 begin perform public.collab_list_members(current_setting('zscore_test.org')::uuid,null,null,10);raise exception 'directory leak';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"41000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"42000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;u uuid:='41000000-0000-4000-8000-000000000003';begin
 if public.collab_change_org_member(o,u,'member','active',2,'restore org',gen_random_uuid())<>3 then raise exception 'restore';end if;
 if (select status from public.collab_list_members(o,s,null,10) where user_id=u)<>'suspended' then raise exception 'silent service reactivation';end if;
 if public.collab_change_service_member(o,s,u,'contributor','active',2,'restore service',gen_random_uuid())<>3 then raise exception 'restore service';end if;
 if public.collab_change_org_member(o,u,'member','revoked',3,'revoke',gen_random_uuid())<>4 then raise exception 'revocation';end if;
 begin perform public.collab_change_org_member(o,u,'member','active',4,'unauthorized reenrollment',gen_random_uuid());raise exception 'revoked reactivated';exception when insufficient_privilege then null;end;
 if not exists(select 1 from jsonb_array_elements(public.collab_member_management_page(o,1,'member-person@example.invalid',null,'revoked',null)->'rows') x where x->>'email'='member-person@example.invalid' and x->>'status'='revoked') then raise exception 'revoked email';end if;
 begin perform public.collab_restore_org_member(o,u,'admin','active',4,'escalation',gen_random_uuid());raise exception 'recovery escalation';exception when insufficient_privilege then null;end;
 if public.collab_restore_org_member(o,u,'member','active',4,'explicit restoration',gen_random_uuid())<>5 then raise exception 'org recovery';end if;
 if (select status from public.collab_list_members(o,s,null,10) where user_id=u)<>'revoked' then raise exception 'implicit service restoration';end if;
 if (public.collab_change_service_members_management_batch(o,u,jsonb_build_array(jsonb_build_object('service_id',s,'role','reader','status','active','expected_revision',4)),'explicit service restoration',gen_random_uuid())->0->>'revision')::bigint<>5 then raise exception 'service recovery';end if;
end$$;
reset role;
do $$begin if (select count(*) from zscore_private.membership_changes)<>7 then raise exception 'audit count';end if;if (select count(*) from public.collab_org_memberships where role='owner' and status='active')<>1 then raise exception 'owner lost';end if;end$$;
select 'PASS: membership paging, role bounds, stale revisions, replay, suspension, explicit restore, revocation, owner protection' as outcome;
rollback;
