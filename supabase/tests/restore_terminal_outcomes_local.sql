-- LOCAL isolated PostgreSQL only, after applying the candidate and all migrations.
-- Run with psql -v ON_ERROR_STOP=1 -v zscore_local_fixture=true.
\if :{?zscore_local_fixture}
\else
\echo 'Refusing: isolated synthetic local fixture required.'
\quit
\endif
begin;
insert into auth.users(id,email,email_confirmed_at) values('83000000-0000-4000-8000-000000000001','restore-publication@example.invalid',now());
insert into auth.sessions(id,user_id,aal) values('84000000-0000-4000-8000-000000000001','83000000-0000-4000-8000-000000000001','aal2');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"83000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"84000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
select set_config('zscore_pub.org',public.collab_create_organization('Synthetic publication','Owner',gen_random_uuid())::text,true);
select set_config('zscore_pub.service',public.collab_create_service(current_setting('zscore_pub.org')::uuid,'Synthetic service',gen_random_uuid())::text,true);
do $$declare o uuid:=current_setting('zscore_pub.org')::uuid;s uuid:=current_setting('zscore_pub.service')::uuid;u uuid:=auth.uid();ctx jsonb;begin
 perform public.collab_change_service_member(o,s,u,'manager','active',0,'Synthetic publication',gen_random_uuid());
 ctx:=public.collab_clinical_authorization_context(o,s,u);
 perform public.collab_set_clinical_authorization_checked(o,s,u,'{"read_own":true,"read_all":true,"contribute":true,"review":true,"export":true,"restore":true}',(ctx->>'authorization_revision')::bigint,(ctx->>'org_revision')::bigint,(ctx->>'service_revision')::bigint,'Synthetic publication',gen_random_uuid());
 begin perform public.collab_segmented_restore_publication_available(o,s);raise exception 'closed capability accepted';exception when insufficient_privilege then null;end;
 begin perform public.collab_publish_segmented_restore(o,s,gen_random_uuid(),gen_random_uuid(),repeat('a',64),gen_random_uuid(),gen_random_uuid(),repeat('a',64),gen_random_uuid());raise exception 'closed gate accepted';exception when insufficient_privilege then null;end;
end$$;
reset role;
update zscore_private.clinical_gate set synthetic_enabled=true where singleton;
-- Functions in pg_temp are local test helpers; no permanent grant or secret.
create function pg_temp.capture(o uuid,s uuid) returns jsonb language plpgsql as $$
declare h jsonb;f jsonb;a jsonb;i bigint:=1;begin
 h:=public.collab_begin_segmented_service_export(o,s,gen_random_uuid());f:=h;a:=jsonb_build_array(h);
 loop
  f:=public.collab_next_segmented_service_export(o,s,(h->>'backup_id')::uuid,i,f->>'digest');
  a:=a||jsonb_build_array(f);
  exit when f->>'kind'='manifest';i:=i+1;if i>100 then raise exception 'fixture capture';end if;
 end loop;return a;
end$$;
create function pg_temp.stage_plan(o uuid,s uuid,a jsonb) returns jsonb language plpgsql as $$
declare stage jsonb;f jsonb;plan jsonb;sid uuid;pid uuid;begin
 stage:=public.collab_begin_segmented_service_restore(o,s,gen_random_uuid(),a->0);sid:=(stage->>'session_id')::uuid;
 for f in select value from jsonb_array_elements(a) offset 1 loop
  stage:=public.collab_append_segmented_service_restore(o,s,sid,f);
 end loop;
 stage:=public.collab_confirm_segmented_service_restore(o,s,sid,stage->>'manifest_digest');
 plan:=public.collab_begin_segmented_restore_plan(o,s,sid,gen_random_uuid());pid:=(plan->>'plan_id')::uuid;
 while plan->>'phase'<>'done' loop
  plan:=public.collab_next_segmented_restore_plan(o,s,sid,pid,(plan->>'next_step')::bigint,plan->>'digest');
  if (plan->>'next_step')::bigint>100 then raise exception 'fixture plan';end if;
 end loop;return plan;
end$$;
-- Only these two temporary, invoker-security fixture helpers need EXECUTE.
-- Grants disappear with the rollback; no production privilege changes.
grant execute on function pg_temp.capture(uuid,uuid),pg_temp.stage_plan(uuid,uuid,jsonb) to authenticated;
set local role authenticated;
select set_config('zscore_pub.missing_lot',public.collab_create_shared_lot(current_setting('zscore_pub.org')::uuid,current_setting('zscore_pub.service')::uuid,'Archived synthetic lot',gen_random_uuid())::text,true);
select set_config('zscore_pub.archive',pg_temp.capture(current_setting('zscore_pub.org')::uuid,current_setting('zscore_pub.service')::uuid)::text,true);
reset role;
-- Deliberate loss of an empty synthetic lot in this rollback-only fixture.
delete from zscore_private.shared_lots where id=current_setting('zscore_pub.missing_lot')::uuid;
set local role authenticated;
select set_config('zscore_pub.additional',public.collab_create_shared_lot(current_setting('zscore_pub.org')::uuid,current_setting('zscore_pub.service')::uuid,'Keep this additional lot',gen_random_uuid())::text,true);
do $test$declare o uuid:=current_setting('zscore_pub.org')::uuid;s uuid:=current_setting('zscore_pub.service')::uuid;
 p jsonb;safe jsonb;r jsonb;ab jsonb;k uuid:=gen_random_uuid();k2 uuid:=gen_random_uuid();k3 uuid:=gen_random_uuid();sid uuid;pid uuid;ssid uuid;spid uuid;arc jsonb;oldplan jsonb;oldreceipt jsonb;begin
 p:=pg_temp.stage_plan(o,s,current_setting('zscore_pub.archive')::jsonb);safe:=pg_temp.stage_plan(o,s,pg_temp.capture(o,s));
 sid:=(p->>'session_id')::uuid;pid:=(p->>'plan_id')::uuid;ssid:=(safe->>'session_id')::uuid;spid:=(safe->>'plan_id')::uuid;
 if public.collab_segmented_restore_terminal(o,s,sid,pid,p->>'digest',ssid,spid,safe->>'digest',k,false) is not null then raise exception 'unknown is not null';end if;
 begin perform public.collab_segmented_restore_terminal(o,s,sid,pid,repeat('f',64),ssid,spid,safe->>'digest',k,true);raise exception 'wrong refs accepted';exception when insufficient_privilege then null;end;
 ab:=public.collab_segmented_restore_terminal(o,s,sid,pid,p->>'digest',ssid,spid,safe->>'digest',k,true);
 if ab->>'format'<>'zscore-service-restore-abandoned' or ab->>'account_id'<>auth.uid()::text or ab->'refs'->>'request_key'<>k::text then raise exception 'wrong terminal result';end if;
 if ab is distinct from public.collab_segmented_restore_terminal(o,s,sid,pid,p->>'digest',ssid,spid,safe->>'digest',k,false) or ab is distinct from public.collab_segmented_restore_terminal(o,s,sid,pid,p->>'digest',ssid,spid,safe->>'digest',k,true) then raise exception 'abandon replay changed';end if;
 begin perform public.collab_publish_segmented_restore(o,s,sid,pid,p->>'digest',ssid,spid,safe->>'digest',k);raise exception 'abandoned v2 published';exception when unique_violation then null;end;
 begin perform public.collab_restore_service_backup(o,s,'AAAA',repeat('a',64),repeat('a',64),gen_random_uuid(),k);raise exception 'abandoned UUID accepted by v1';exception when unique_violation then null;end;
 begin perform zscore_private.publish_segmented_restore_unfenced(o,s,sid,pid,p->>'digest',ssid,spid,safe->>'digest',k);raise exception 'unfenced v2 callable';exception when insufficient_privilege then null;end;
 begin perform zscore_private.restore_service_backup_unfenced(o,s,'AAAA',repeat('a',64),repeat('a',64),gen_random_uuid(),k);raise exception 'unfenced v1 callable';exception when insufficient_privilege then null;end;
 begin perform public.collab_segmented_restore_terminal(o,s,sid,pid,repeat('f',64),ssid,spid,safe->>'digest',k,false);raise exception 'changed terminal refs accepted';exception when unique_violation then null;end;
 if public.collab_segmented_restore_publication_receipt(o,s,k) is not null then raise exception 'abandon created publication';end if;
 -- A separate explicitly confirmed new request can publish the preserved stage.
 r:=public.collab_publish_segmented_restore(o,s,sid,pid,p->>'digest',ssid,spid,safe->>'digest',k2);
 if r->>'inserted'<>'1' or r is distinct from public.collab_segmented_restore_terminal(o,s,sid,pid,p->>'digest',ssid,spid,safe->>'digest',k2,true)
 or r is distinct from public.collab_publish_segmented_restore(o,s,sid,pid,p->>'digest',ssid,spid,safe->>'digest',k2) then raise exception 'published outcome changed';end if;
 begin perform public.collab_restore_service_backup(o,s,'AAAA',repeat('a',64),repeat('a',64),gen_random_uuid(),k2);raise exception 'v2 UUID accepted by v1';exception when unique_violation then null;end;
 arc:=public.collab_create_service_backup(o,s);
 oldplan:=public.collab_inspect_service_backup(o,s,arc->>'ciphertext',arc->>'mac');
 oldreceipt:=public.collab_restore_service_backup(o,s,arc->>'ciphertext',arc->>'mac',oldplan->>'plan_digest',(arc->>'backup_id')::uuid,k3);
 if oldreceipt->>'inserted'<>'0' or oldreceipt is distinct from public.collab_restore_service_backup(o,s,arc->>'ciphertext',arc->>'mac',oldplan->>'plan_digest',(arc->>'backup_id')::uuid,k3) then raise exception 'legacy replay changed';end if;
 begin perform public.collab_segmented_restore_terminal(o,s,sid,pid,p->>'digest',ssid,spid,safe->>'digest',k3,true);raise exception 'v1 UUID abandoned by v2';exception when unique_violation then null;end;
 perform set_config('zscore_pub.abandon_key',k::text,true);perform set_config('zscore_pub.terminal_refs',(ab->'refs')::text,true);
end$test$;
reset role;
do $verify$begin
 if (select count(*) from zscore_private.shared_lots where organization_id=current_setting('zscore_pub.org')::uuid)<>2 or
 (select count(*) from zscore_private.restore_terminal_outcomes where organization_id=current_setting('zscore_pub.org')::uuid and outcome='published')<>2 or
 (select count(*) from zscore_private.restore_terminal_outcomes where organization_id=current_setting('zscore_pub.org')::uuid and outcome='abandoned')<>1 or
 (select count(*) from zscore_private.segmented_restore_publications where organization_id=current_setting('zscore_pub.org')::uuid)<>1 then raise exception 'unexpected terminal effects';end if;
 if has_function_privilege('authenticated','zscore_private.restore_service_backup_unfenced(uuid,uuid,text,text,text,uuid,uuid)','EXECUTE') or has_function_privilege('authenticated','zscore_private.publish_segmented_restore_unfenced(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid)','EXECUTE')
 or has_function_privilege('anon','public.collab_segmented_restore_terminal(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid,boolean)','EXECUTE') or has_function_privilege('service_role','public.collab_segmented_restore_terminal(uuid,uuid,uuid,uuid,text,uuid,uuid,text,uuid,boolean)','EXECUTE') then raise exception 'terminal ACL';end if;
end$verify$;
update zscore_private.clinical_gate set synthetic_enabled=false where singleton;
set local role authenticated;
do $closed$declare o uuid:=current_setting('zscore_pub.org')::uuid;s uuid:=current_setting('zscore_pub.service')::uuid;b jsonb:=current_setting('zscore_pub.terminal_refs')::jsonb;begin
 begin perform public.collab_segmented_restore_terminal(o,s,(b->>'target_session')::uuid,(b->>'target_plan')::uuid,b->>'expected_digest',(b->>'target_safety_session')::uuid,(b->>'target_safety_plan')::uuid,b->>'expected_safety_digest',(b->>'request_key')::uuid,false);raise exception 'closed terminal lookup accepted';exception when insufficient_privilege then null;end;
end$closed$;
rollback;
select 'PASS: exact terminal abandonment, v1/v2 fence, preserved receipt and closed gate' as outcome;
