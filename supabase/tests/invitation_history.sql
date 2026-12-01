-- Synthetic invitation regression, isolated development only.
begin;
insert into auth.users(id,email,email_confirmed_at) values
('31000000-0000-4000-8000-000000000001','invite-owner@example.invalid',now()),
('31000000-0000-4000-8000-000000000002','invite-member@example.invalid',now()),
('31000000-0000-4000-8000-000000000003','invite-outsider@example.invalid',now()),
('31000000-0000-4000-8000-000000000004','invite-admin@example.invalid',now());
insert into auth.sessions(id,user_id,aal) values
('32000000-0000-4000-8000-000000000001','31000000-0000-4000-8000-000000000001','aal2'),
('32000000-0000-4000-8000-000000000002','31000000-0000-4000-8000-000000000002','aal2'),
('32000000-0000-4000-8000-000000000003','31000000-0000-4000-8000-000000000003','aal2'),
('32000000-0000-4000-8000-000000000004','31000000-0000-4000-8000-000000000004','aal2');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"31000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"32000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$declare o uuid;s uuid;i uuid;r uuid;a uuid;h text;begin
 o:=public.collab_create_organization('Invitation test','Owner',gen_random_uuid());
 s:=public.collab_create_service(o,'Synthetic service',gen_random_uuid());
 h:=encode(sha256(decode(repeat('a1',32),'hex')),'hex');
 i:=public.collab_create_invitation(o,s,' Invite-Member@example.invalid ','member','contributor',h,'33000000-0000-4000-8000-000000000001');
 if i is distinct from public.collab_create_invitation(o,s,'invite-member@example.invalid','member','contributor',h,'33000000-0000-4000-8000-000000000001') then raise exception 'creation replay failed';end if;
 begin perform public.collab_create_invitation(o,s,'invite-member@example.invalid','member','reader',h,'33000000-0000-4000-8000-000000000001');raise exception 'changed replay accepted';exception when unique_violation then null;end;
 begin perform public.collab_create_invitation(o,s,'invite-member@example.invalid','member','reader',encode(sha256(decode(repeat('b1',32),'hex')),'hex'),gen_random_uuid());raise exception 'duplicate pending allowed';exception when unique_violation then null;end;
 begin perform public.collab_create_invitation(o,s,'invalid','member','reader',h,gen_random_uuid());raise exception 'invalid email allowed';exception when invalid_parameter_value then null;end;
 begin perform public.collab_create_invitation(o,gen_random_uuid(),'invite-member@example.invalid','member','reader',h,gen_random_uuid());raise exception 'foreign service allowed';exception when invalid_parameter_value then null;end;
 begin perform public.collab_create_invitation(o,null,'invite-member@example.invalid','owner',null,h,gen_random_uuid());raise exception 'owner invitation allowed';exception when invalid_parameter_value then null;end;
 r:=public.collab_create_invitation(o,null,'invite-member@example.invalid','member',null,encode(sha256(decode(repeat('c1',32),'hex')),'hex'),gen_random_uuid());
 if not public.collab_revoke_invitation(o,r) or not public.collab_revoke_invitation(o,r) then raise exception 'revocation failed';end if;
 a:=public.collab_create_invitation(o,null,'invite-admin@example.invalid','admin',null,encode(sha256(decode(repeat('d1',32),'hex')),'hex'),gen_random_uuid());
 perform set_config('zscore_test.org',o::text,true);
 perform set_config('zscore_test.service',s::text,true);
 perform set_config('zscore_test.invite',i::text,true);
 perform set_config('zscore_test.revoked',r::text,true);
 perform set_config('zscore_test.admin',a::text,true);
 if (select count(*) from public.collab_list_invitations(o,null,100))<>3 then raise exception 'owner history';end if;
 if (select count(*) from public.collab_list_invitations(o,null,1))<>1 then raise exception 'history limit';end if;
 if (select count(*) from public.collab_list_invitations(o,(select min(id::text)::uuid from public.collab_list_invitations(o,null,100)),100))<>2 then raise exception 'history cursor';end if;
 if not exists(select 1 from public.collab_list_invitations(o,null,100) x where x.id=r and x.status='revoked') then raise exception 'history revoked';end if;
 begin perform public.collab_list_invitations(o,null,101);raise exception 'oversized history';exception when invalid_parameter_value then null;end;
 begin perform count(*) from zscore_private.invitations;raise exception 'private read allowed';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"31000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"32000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $$begin
 begin perform public.collab_list_invitations(current_setting('zscore_test.org')::uuid,null,10);raise exception 'foreign history';exception when insufficient_privilege then null;end;
 begin perform public.collab_accept_invitation(current_setting('zscore_test.invite')::uuid,repeat('a1',32),'Outsider');raise exception 'wrong email accepted';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"31000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"32000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$declare i uuid:=current_setting('zscore_test.invite')::uuid;o uuid:=current_setting('zscore_test.org')::uuid;begin
 begin perform public.collab_accept_invitation(i,repeat('e1',32),'Member');raise exception 'wrong token accepted';exception when insufficient_privilege then null;end;
 begin perform public.collab_accept_invitation(current_setting('zscore_test.revoked')::uuid,repeat('c1',32),'Member');raise exception 'revoked invitation accepted';exception when insufficient_privilege then null;end;
 if public.collab_accept_invitation(i,repeat('a1',32),'Member') is distinct from o then raise exception 'accept failed';end if;
 if public.collab_accept_invitation(i,repeat('a1',32),'Member') is distinct from o then raise exception 'accept replay failed';end if;
 if (select count(*) from public.collab_org_memberships where role='member')<>1 or (select count(*) from public.collab_service_memberships where role='contributor')<>1 then raise exception 'membership failed';end if;
 begin perform public.collab_create_invitation(o,null,'other@example.invalid','member',null,repeat('11',32),gen_random_uuid());raise exception 'contributor invite allowed';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"31000000-0000-4000-8000-000000000004","role":"authenticated","session_id":"32000000-0000-4000-8000-000000000004","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;begin
 perform public.collab_accept_invitation(current_setting('zscore_test.admin')::uuid,repeat('d1',32),'Admin');
 if (select count(*) from public.collab_list_invitations(o,null,100))<>2 then raise exception 'admin history scope';end if;
 if exists(select 1 from public.collab_list_invitations(o,null,100) where org_role='admin') then raise exception 'admin invite leak';end if;
 if not exists(select 1 from public.collab_list_invitations(o,null,100) where status='accepted') then raise exception 'accepted not reflected';end if;
 begin perform public.collab_create_invitation(o,null,'other@example.invalid','admin',null,repeat('11',32),gen_random_uuid());raise exception 'admin escalation allowed';exception when insufficient_privilege then null;end;
end$$;
reset role;
do $$begin
 if (select count(*) from zscore_private.invitation_events)<>6 then raise exception 'unexpected event count';end if;
 if (select count(*) from zscore_private.invitations where accepted_at is not null)<>2 then raise exception 'duplicate acceptance';end if;
end$$;
do $$begin
 if has_function_privilege('anon','public.collab_list_invitations(uuid,uuid,integer)','EXECUTE') or has_function_privilege('service_role','public.collab_list_invitations(uuid,uuid,integer)','EXECUTE') or has_function_privilege('anon','zscore_private.list_invitations(uuid,uuid,integer)','EXECUTE') then raise exception 'unexpected grant';end if;
end$$;
select 'PASS: invitation history, pagination, scope, status, grants, lifecycle' as outcome;
rollback;
