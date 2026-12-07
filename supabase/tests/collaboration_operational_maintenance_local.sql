-- LOCAL isolated synthetic qualification only. Run with psql -v ON_ERROR_STOP=1 -v zscore_local_fixture=true.
\if :{?zscore_local_fixture}
\else
\echo 'Refusing: isolated synthetic local fixture required.'
\quit
\endif
-- Synthetic-only fixtures; entire transaction rolled back.
begin;
insert into auth.users(id,email,email_confirmed_at) values
('81000000-0000-4000-8000-000000000001','workflow-owner@example.invalid',now()),
('81000000-0000-4000-8000-000000000002','workflow-author@example.invalid',now()),
('81000000-0000-4000-8000-000000000003','workflow-reviewer@example.invalid',now()),
('81000000-0000-4000-8000-000000000004','workflow-outsider@example.invalid',now());
insert into auth.sessions(id,user_id,aal) select ('82000000-0000-4000-8000-'||right(id::text,12))::uuid,id,'aal2' from auth.users where id in ('81000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000002','81000000-0000-4000-8000-000000000003','81000000-0000-4000-8000-000000000004');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
select set_config('zscore_test.org',public.collab_create_organization('Synthetic workflow','Owner',gen_random_uuid())::text,true);
select set_config('zscore_test.service',public.collab_create_service(current_setting('zscore_test.org')::uuid,'Synthetic service',gen_random_uuid())::text,true);
select set_config('zscore_test.other_service',public.collab_create_service(current_setting('zscore_test.org')::uuid,'Other service',gen_random_uuid())::text,true);
reset role;
-- Direct synthetic inserts for maintenance qualification, not a clinical workflow.
do $setup$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;other uuid:=current_setting('zscore_test.other_service')::uuid;a uuid:='81000000-0000-4000-8000-000000000001';b uuid:='81000000-0000-4000-8000-000000000002';
 expired uuid:='83000000-0000-4000-8000-000000000001';cancelled uuid:='83000000-0000-4000-8000-000000000002';active uuid:='83000000-0000-4000-8000-000000000003';p uuid;q uuid;cutoff timestamptz:=(((now() at time zone 'UTC')::date-29)::timestamp at time zone 'UTC');
begin
 if exists(select 1 from zscore_private.segmented_restore_rows) or exists(select 1 from zscore_private.service_notification_reads) then raise exception 'isolated empty maintenance fixture required';end if;
 insert into zscore_private.segmented_restore_sessions(session_id,organization_id,service_id,actor_id,request_key,backup_id,source_revision,source_created_at,expires_at,state,last_digest)
 values(expired,o,s,a,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),now()-interval '2 days',now()-interval '1 day','staged',repeat('a',64)),
 (cancelled,o,other,b,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),now(),now()+interval '1 day','cancelled',repeat('b',64)),
 (active,o,s,a,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),now(),now()+interval '1 day','receiving',repeat('c',64));
 insert into zscore_private.segmented_restore_rows(session_id,dataset,row_key,row_subkey,body) select expired,1,gen_random_uuid(),0,'{}'::jsonb from generate_series(1,300);
 insert into zscore_private.segmented_restore_frames(session_id,sequence,digest,cipher_digest) select expired,i,repeat('a',64),repeat('b',64) from generate_series(0,299) i;
 insert into zscore_private.segmented_restore_rows(session_id,dataset,row_key,row_subkey,body) values(cancelled,1,gen_random_uuid(),0,'{}'),(active,1,gen_random_uuid(),0,'{}');
 insert into zscore_private.segmented_restore_frames(session_id,sequence,digest,cipher_digest) values(cancelled,0,repeat('b',64),repeat('b',64)),(active,0,repeat('c',64),repeat('c',64));
 insert into zscore_private.segmented_restore_plans(session_id,request_key,target_revision,manifest_digest,digest) values(expired,gen_random_uuid(),gen_random_uuid(),repeat('a',64),repeat('a',64)) returning plan_id into p;
 insert into zscore_private.segmented_restore_plans(session_id,request_key,target_revision,manifest_digest,digest) values(active,gen_random_uuid(),gen_random_uuid(),repeat('b',64),repeat('b',64)) returning plan_id into q;
 -- Synthetic sentinel receipt used only to assert that maintenance leaves it intact.
 insert into zscore_private.segmented_restore_publications(organization_id,service_id,actor_id,request_id,source_session,plan_id,safety_session,safety_plan_id,plan_digest,safety_plan_digest,receipt)
 values(o,s,a,gen_random_uuid(),expired,p,active,q,repeat('a',64),repeat('b',64),'{"sentinel":"preserve"}');
 insert into zscore_private.service_notification_reads(account_id,organization_id,service_id,kind,object_id,revision,event_at)
 select case when i%2=0 then a else b end,o,case when i%2=0 then s else other end,'contribution_validated',gen_random_uuid(),1,cutoff-interval '1 second' from generate_series(1,260) i;
 insert into zscore_private.service_notification_reads(account_id,organization_id,service_id,kind,object_id,revision,event_at)
 values(a,o,s,'contribution_validated',gen_random_uuid(),1,cutoff),(b,o,other,'contribution_validated',gen_random_uuid(),1,cutoff+interval '1 second');
 insert into zscore_private.service_notification_preferences(account_id,organization_id,service_id,only_unread) values(a,o,s,true),(b,o,other,false);
end$setup$;
set local role authenticated;
do $deny$begin
 begin perform zscore_private.collaboration_maintenance_status();raise exception 'status exposed';exception when insufficient_privilege then null;end;
 begin perform zscore_private.purge_collaboration_metadata_batch();raise exception 'purge exposed';exception when insufficient_privilege then null;end;
end$deny$;
reset role;
do $check$declare r jsonb;v jsonb;begin
 v:=zscore_private.collaboration_maintenance_status();
 if v->>'eligible_stage_sessions'<>'2' or v->>'old_read_markers'<>'260' or v->>'publication_receipts'<>'1' then raise exception 'initial maintenance status %',v;end if;
 r:=zscore_private.purge_collaboration_metadata_batch();
 if r->>'removed_stage_rows'<>'256' or r->>'removed_stage_frames'<>'256' or r->>'removed_read_markers'<>'128' or r->>'stage_work_remaining'<>'true' or r->>'read_marker_work_remaining'<>'true' then raise exception 'batch one %',r;end if;
 r:=zscore_private.purge_collaboration_metadata_batch();
 if r->>'removed_stage_rows'<>'44' or r->>'removed_stage_frames'<>'44' or r->>'removed_read_markers'<>'128' or r->>'stage_work_remaining'<>'true' or r->>'read_marker_work_remaining'<>'true' then raise exception 'batch two %',r;end if;
 r:=zscore_private.purge_collaboration_metadata_batch();
 if r->>'removed_stage_rows'<>'1' or r->>'removed_stage_frames'<>'1' or r->>'removed_read_markers'<>'4' or r->>'stage_work_remaining'<>'false' or r->>'read_marker_work_remaining'<>'false' then raise exception 'batch three %',r;end if;
 r:=zscore_private.purge_collaboration_metadata_batch();
 if r->>'removed_stage_rows'<>'0' or r->>'removed_stage_frames'<>'0' or r->>'removed_read_markers'<>'0' then raise exception 'repeat cleanup %',r;end if;
 if (select count(*) from zscore_private.segmented_restore_sessions)<>3 or (select count(*) from zscore_private.segmented_restore_plans)<>2
 or (select count(*) from zscore_private.segmented_restore_rows)<>1 or (select count(*) from zscore_private.segmented_restore_frames)<>1
 or (select count(*) from zscore_private.segmented_restore_publications where receipt='{"sentinel":"preserve"}'::jsonb)<>1
 or (select count(*) from zscore_private.service_notification_reads)<>2 or (select count(*) from zscore_private.service_notification_preferences)<>2
 or (select state from zscore_private.segmented_restore_sessions where session_id='83000000-0000-4000-8000-000000000002')<>'cancelled'
 or (select state from zscore_private.segmented_restore_sessions where session_id='83000000-0000-4000-8000-000000000003')<>'receiving' then raise exception 'protected metadata altered';end if;
 if exists(select 1 from zscore_private.shared_contributions) or exists(select 1 from zscore_private.clinical_gate where synthetic_enabled) then raise exception 'clinical state changed';end if;
 if has_function_privilege('anon','zscore_private.purge_collaboration_metadata_batch()','EXECUTE') or has_function_privilege('service_role','zscore_private.purge_collaboration_metadata_batch()','EXECUTE') or has_function_privilege('authenticated','zscore_private.collaboration_maintenance_status()','EXECUTE') then raise exception 'unexpected client grants';end if;
end$check$;
rollback;
select 'PASS: bounded maintenance, cutoff, all scopes and protected metadata' as outcome;
