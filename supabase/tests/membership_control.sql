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
-- Atomic editor: rollback of both parts on a stale assignment, then suspension, restore and replay.
set local role authenticated;
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;u uuid:='41000000-0000-4000-8000-000000000003';k uuid:=gen_random_uuid();r jsonb;d jsonb;begin
 if (public.collab_member_edit_assignment_page(o,u,1)->>'total')::int<>1 then raise exception 'assignment page';end if;
 begin
  perform public.collab_apply_member_edit(o,u,5,jsonb_build_object('role','admin','status','active','reason','atomic stale test'),jsonb_build_array(jsonb_build_object('service_id',s,'role','manager','status','active','expected_revision',4)),'stale service',gen_random_uuid());
  raise exception 'stale batch accepted';exception when serialization_failure then null;end;
 if (select revision from public.collab_list_members(o,null,null,10) where user_id=u)<>5 then raise exception 'partial org write';end if;
 r:=public.collab_apply_member_edit(o,u,5,jsonb_build_object('role','member','status','suspended','reason','suspend org'),jsonb_build_array(jsonb_build_object('service_id',s,'role','contributor','status','suspended','expected_revision',5)),'suspend service',k);
 if (r->>'org_revision')::bigint<>6 or (r->'assignments'->0->>'revision')::bigint<>6 then raise exception 'combined suspension';end if;
 if r<>public.collab_apply_member_edit(o,u,5,jsonb_build_object('role','member','status','suspended','reason','suspend org'),jsonb_build_array(jsonb_build_object('service_id',s,'role','contributor','status','suspended','expected_revision',5)),'suspend service',k) then raise exception 'combined replay';end if;
 if (public.collab_member_edit_assignment_page(o,u,1)->'rows'->0->>'status')<>'suspended' then raise exception 'inactive matrix';end if;
 r:=public.collab_apply_member_edit(o,u,6,jsonb_build_object('role','member','status','active','reason','restore org'),jsonb_build_array(jsonb_build_object('service_id',s,'role','manager','status','active','expected_revision',6)),'restore service',gen_random_uuid());
 if (r->>'org_revision')::bigint<>7 or (r->'assignments'->0->>'revision')::bigint<>7 then raise exception 'combined restore';end if;
 r:=public.collab_apply_member_edit(o,u,7,jsonb_build_object('role','member','status','revoked','reason','revoke org'),'[]'::jsonb,null,gen_random_uuid());
 if (r->>'org_revision')::bigint<>8 then raise exception 'atomic revocation';end if;
 r:=public.collab_apply_member_edit(o,u,8,jsonb_build_object('role','member','status','active','reason','restore revoked org'),jsonb_build_array(jsonb_build_object('service_id',s,'role','reader','status','active','expected_revision',8)),'restore revoked service',gen_random_uuid());
 if (r->>'org_revision')::bigint<>9 or (r->'assignments'->0->>'revision')::bigint<>9 then raise exception 'combined revoked recovery';end if;
 d:=public.collab_organization_history_page(o,'members',1);
 if (d->>'total')::int<>8 or jsonb_array_length(d->'rows')<>5 then raise exception 'member history';end if;
 d:=public.collab_organization_history_page(o,'assignments',2);
 if (d->>'total')::int<>6 or jsonb_array_length(d->'rows')<>1 then raise exception 'assignment history';end if;
 begin perform public.collab_organization_history_page(gen_random_uuid(),'members',1);raise exception 'foreign history';exception when insufficient_privilege then null;end;
end$$;
reset role;
select 'PASS: membership paging, role bounds, stale revisions, replay, suspension, explicit restore, revocation, owner protection, atomic edits and history' as outcome;
-- Integrated editor: clinical-only, combined assignment and permissions, full rollback and replay.
set local role authenticated;
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;u uuid:='41000000-0000-4000-8000-000000000003';k uuid:=gen_random_uuid();r jsonb;p jsonb:='{"read_own":true,"read_all":true,"contribute":true,"review":true,"export":false,"restore":false}';d jsonb;begin
 d:=public.collab_member_edit_assignment_page_v2(o,u,1);
 if (d->'rows'->0->>'clinical_org_revision')::bigint<>9 or (d->'rows'->0->>'clinical_revision')::bigint<>0 then raise exception 'clinical draft context';end if;
 begin
  perform public.collab_apply_member_edit_v2(o,u,9,null,jsonb_build_array(jsonb_build_object('service_id',s,'role','manager','status','active','expected_revision',9)),'rollback clinical ceiling',jsonb_build_array(jsonb_build_object('service_id',s,'expected_service_revision',9,'expected_revision',0,'permissions',p||'{"export":true}')),gen_random_uuid());
  raise exception 'unauthorized clinical grant';exception when insufficient_privilege then null;end;
 if (public.collab_member_edit_assignment_page_v2(o,u,1)->'rows'->0->>'revision')::bigint<>9 then raise exception 'partial assignment persisted';end if;
 r:=public.collab_apply_member_edit_v2(o,u,9,null,jsonb_build_array(jsonb_build_object('service_id',s,'role','manager','status','active','expected_revision',9)),'explicit assignment and permissions',jsonb_build_array(jsonb_build_object('service_id',s,'expected_service_revision',9,'expected_revision',0,'permissions',p)),k);
 if (r->'assignments'->0->>'revision')::bigint<>10 or (r->'clinical'->0->>'revision')::bigint<>1 then raise exception 'integrated receipt';end if;
 if r<>public.collab_apply_member_edit_v2(o,u,9,null,jsonb_build_array(jsonb_build_object('service_id',s,'role','manager','status','active','expected_revision',9)),'explicit assignment and permissions',jsonb_build_array(jsonb_build_object('service_id',s,'expected_service_revision',9,'expected_revision',0,'permissions',p)),k) then raise exception 'integrated replay';end if;
 begin perform public.collab_apply_member_edit_v2(o,u,9,null,'[]','stale clinical',jsonb_build_array(jsonb_build_object('service_id',s,'expected_service_revision',10,'expected_revision',0,'permissions',p)),gen_random_uuid());raise exception 'stale clinical accepted';exception when serialization_failure then null;end;
 r:=public.collab_apply_member_edit_v2(o,u,9,null,'[]','clinical only',jsonb_build_array(jsonb_build_object('service_id',s,'expected_service_revision',10,'expected_revision',1,'permissions',p||'{"review":false}')),gen_random_uuid());
 if (r->'clinical'->0->>'revision')::bigint<>2 then raise exception 'clinical only';end if;
 if (public.collab_organization_history_page(o,'assignments',1)->>'total')::int<>7 then raise exception 'clinical records polluted assignment history';end if;
 -- Current service manager remains a simple organization member: all administrative paths must deny.
 perform set_config('request.jwt.claims','{"sub":"41000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"42000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
 begin perform public.collab_member_management_page(o,1,'',null,null,null);raise exception 'member directory bypass';exception when insufficient_privilege then null;end;
 begin perform public.collab_organization_history_page(o,'assignments',1);raise exception 'member history bypass';exception when insufficient_privilege then null;end;
 begin perform public.collab_invitation_numbered_page(o,1,false);raise exception 'member invitations bypass';exception when insufficient_privilege then null;end;
 begin perform public.collab_list_ownership_offers(o,25);raise exception 'member transfer list bypass';exception when insufficient_privilege then null;end;
 begin perform public.collab_organization_management_overview(o,current_date,current_date+1,null,5);raise exception 'member admin overview bypass';exception when insufficient_privilege then null;end;
 begin perform public.collab_create_service(o,'Denied synthetic service',gen_random_uuid());raise exception 'member create service bypass';exception when insufficient_privilege then null;end;
 begin perform public.collab_rename_organization(o,'Denied name','Membership test');raise exception 'member rename bypass';exception when insufficient_privilege then null;end;
 begin perform public.collab_set_service_archive(o,s,true,false);raise exception 'member archive bypass';exception when insufficient_privilege then null;end;
 begin perform public.collab_edit_service_metadata(o,s,'Denied','Denied','Synthetic service','');raise exception 'member service edit bypass';exception when insufficient_privilege then null;end;
 perform public.collab_my_pending_invitation_count();
 perform set_config('request.jwt.claims','{"sub":"41000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"42000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
 -- One transaction changes all three scopes, including explicit replacement of stale permissions.
 r:=public.collab_apply_member_edit_v2(o,u,9,jsonb_build_object('role','admin','status','active','reason','synthetic promotion'),jsonb_build_array(jsonb_build_object('service_id',s,'role','reader','status','active','expected_revision',10)),'synthetic assignment and authorization',jsonb_build_array(jsonb_build_object('service_id',s,'expected_service_revision',10,'expected_revision',2,'permissions','{"read_own":true,"read_all":true,"contribute":false,"review":true,"export":true,"restore":false}'::jsonb)),gen_random_uuid());
 if (r->>'org_revision')::bigint<>10 or (r->'assignments'->0->>'revision')::bigint<>11 or (r->'clinical'->0->>'revision')::bigint<>3 then raise exception 'triple transaction';end if;
 if (public.collab_member_edit_assignment_page_v2(o,u,1)->'rows'->0->'clinical_permissions'->>'export')::boolean is distinct from true then raise exception 'explicit post-change grant';end if;
 if (public.collab_member_edit_assignment_page_v2(o,u,1)->'rows'->0->'clinical_permissions'->>'contribute')::boolean is distinct from false then raise exception 'old permission revived';end if;
 begin perform public.collab_member_edit_assignment_page_v2(gen_random_uuid(),u,1);raise exception 'foreign clinical page';exception when insufficient_privilege then null;end;
end$$;
reset role;
do $$begin if (select synthetic_enabled from zscore_private.clinical_gate where singleton) is distinct from false then raise exception 'clinical gate opened';end if;end$$;
select 'PASS: integrated clinical draft, atomic rollback, replay, stale revisions, history isolation' as outcome;

rollback;
