-- Synthetic regression: isolated development database only. Never execute on production.
begin;
insert into auth.users(id,email,email_confirmed_at) values
('a5100000-0000-4000-8000-000000000001','inbox-owner@example.invalid',now()),
('a5100000-0000-4000-8000-000000000002','inbox-member@example.invalid',now()),
('a5100000-0000-4000-8000-000000000003','inbox-admin@example.invalid',now()),
('a5100000-0000-4000-8000-000000000004','inbox-outsider@example.invalid',now());
insert into auth.sessions(id,user_id,aal) values
('a5200000-0000-4000-8000-000000000001','a5100000-0000-4000-8000-000000000001','aal2'),
('a5200000-0000-4000-8000-000000000002','a5100000-0000-4000-8000-000000000002','aal2'),
('a5200000-0000-4000-8000-000000000003','a5100000-0000-4000-8000-000000000003','aal2'),
('a5200000-0000-4000-8000-000000000004','a5100000-0000-4000-8000-000000000004','aal2');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a5100000-0000-4000-8000-000000000001","role":"authenticated","session_id":"a5200000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$
declare o uuid; s uuid; i uuid; a uuid; r uuid;
begin
 o:=public.collab_create_organization('Synthetic inbox organization','Synthetic owner',gen_random_uuid());
 s:=public.collab_create_service(o,'Synthetic service',gen_random_uuid());
 i:=public.collab_create_invitation(o,s,'inbox-member@example.invalid','member','reader',encode(sha256(decode(repeat('a1',32),'hex')),'hex'),gen_random_uuid());
 a:=public.collab_create_invitation(o,null,'inbox-admin@example.invalid','admin',null,encode(sha256(decode(repeat('b1',32),'hex')),'hex'),gen_random_uuid());
 r:=public.collab_create_invitation(o,null,'inbox-outsider@example.invalid','member',null,encode(sha256(decode(repeat('c1',32),'hex')),'hex'),gen_random_uuid());
 if not public.collab_revoke_invitation(o,r) then raise exception 'revoke fixture failed';end if;
 perform set_config('zscore_test.org',o::text,true);perform set_config('zscore_test.svc',s::text,true);perform set_config('zscore_test.inv',i::text,true);perform set_config('zscore_test.admin_inv',a::text,true);
 if (select count(*) from public.collab_my_pending_invitation_details(null,25))<>0 then raise exception 'sender inbox leak';end if;
 if (select count(*) from public.collab_member_directory(o,null,25))<>1 then raise exception 'initial owner directory';end if;
 begin perform public.collab_member_directory(o,null,26);raise exception 'oversized directory accepted';exception when invalid_parameter_value then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"a5100000-0000-4000-8000-000000000004","role":"authenticated","session_id":"a5200000-0000-4000-8000-000000000004","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid; foreign_org uuid;begin
 if (select count(*) from public.collab_my_pending_invitation_details(null,25))<>0 then raise exception 'revoked or foreign invitation exposed';end if;
 begin perform public.collab_member_directory(o,null,25);raise exception 'foreign directory allowed';exception when insufficient_privilege then null;end;
 foreign_org:=public.collab_create_organization('Foreign organization','Synthetic outsider',gen_random_uuid());
 perform set_config('zscore_test.foreign_org',foreign_org::text,true);
end$$;
select set_config('request.jwt.claims','{"sub":"a5100000-0000-4000-8000-000000000002","role":"authenticated","session_id":"a5200000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid; i uuid:=current_setting('zscore_test.inv')::uuid; s uuid:=current_setting('zscore_test.svc')::uuid;begin
 if (select count(*) from public.collab_my_pending_invitation_details(null,25))<>1 then raise exception 'recipient inbox count';end if;
 if not exists(select 1 from public.collab_my_pending_invitation_details(null,25) x where x.id=i and x.organization_id=o and x.service_id=s and x.service_name='Synthetic service' and x.org_role='member' and x.service_role='reader' and x.inviter_name='Synthetic owner') then raise exception 'recipient metadata';end if;
 if (select count(*) from public.collab_my_pending_invitation_details(i,25))<>0 then raise exception 'cursor leak';end if;
 begin perform public.collab_my_pending_invitation_details(null,26);raise exception 'oversized inbox';exception when invalid_parameter_value then null;end;
 if public.collab_accept_invitation(i,repeat('a1',32),'Synthetic member')<>o then raise exception 'accept failed';end if;
 if (select count(*) from public.collab_my_pending_invitation_details(null,25))<>0 then raise exception 'accepted invitation retained';end if;
 begin perform public.collab_member_directory(o,null,25);raise exception 'ordinary member directory allowed';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"a5100000-0000-4000-8000-000000000003","role":"authenticated","session_id":"a5200000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;begin
 if public.collab_accept_invitation(current_setting('zscore_test.admin_inv')::uuid,repeat('b1',32),'Synthetic admin')<>o then raise exception 'admin accept failed';end if;
 if (select count(*) from public.collab_member_directory(o,null,25))<>3 then raise exception 'admin directory';end if;
 begin perform public.collab_find_ownership_candidate(o,'inbox-owner@example.invalid');raise exception 'admin candidate search allowed';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"a5100000-0000-4000-8000-000000000001","role":"authenticated","session_id":"a5200000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid; candidate jsonb;begin
 if not exists(select 1 from public.collab_member_directory(o,null,25) x where x.email='inbox-member@example.invalid' and x.services @> jsonb_build_array(jsonb_build_object('id',current_setting('zscore_test.svc')::uuid,'name','Synthetic service','role','reader'))) then raise exception 'member service directory';end if;
 candidate:=public.collab_find_ownership_candidate(o,'inbox-admin@example.invalid');
 if candidate is null or candidate->>'user_id'<>'a5100000-0000-4000-8000-000000000003' or candidate->>'role'<>'admin' then raise exception 'eligible candidate missing';end if;
 if public.collab_find_ownership_candidate(o,'inbox-member@example.invalid') is not null or public.collab_find_ownership_candidate(o,'inbox-outsider@example.invalid') is not null or public.collab_find_ownership_candidate(o,'inbox-owner@example.invalid') is not null then raise exception 'ineligible candidate disclosed';end if;
 begin perform public.collab_member_directory(current_setting('zscore_test.foreign_org')::uuid,null,25);raise exception 'cross-tenant directory';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{}',true);
do $$begin
 begin perform public.collab_my_pending_invitation_details(null,25);raise exception 'inbox without session';exception when insufficient_privilege then null;end;
end$$;
rollback;
