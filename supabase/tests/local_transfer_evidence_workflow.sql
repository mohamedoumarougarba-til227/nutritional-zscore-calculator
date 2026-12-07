-- LOCAL ISOLATED POSTGRES/SUPABASE ONLY. Not a remote migration or remote test.
-- psql -v ON_ERROR_STOP=1 -v zscore_local_fixture=true -f supabase/tests/local_transfer_evidence_workflow.sql
\if :{?zscore_local_fixture}
\else
\echo 'Refusing: use an explicitly isolated local synthetic fixture.'
\quit
\endif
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
insert into public.collab_org_memberships(organization_id,user_id,role) values
(current_setting('zscore_test.org')::uuid,'81000000-0000-4000-8000-000000000002','member'),
(current_setting('zscore_test.org')::uuid,'81000000-0000-4000-8000-000000000003','member');
set local role authenticated;
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;a uuid:='81000000-0000-4000-8000-000000000002';r uuid:='81000000-0000-4000-8000-000000000003';begin
 perform public.collab_change_service_member(o,s,a,'contributor','active',0,'synthetic',gen_random_uuid());
 perform public.collab_change_service_member(o,s,r,'manager','active',0,'synthetic',gen_random_uuid());
 perform public.collab_set_clinical_authorization_checked(o,s,a,'{"read_own":true,"read_all":false,"contribute":true,"review":false,"export":false,"restore":false}',0,1,1,'synthetic',gen_random_uuid());
 perform public.collab_set_clinical_authorization_checked(o,s,r,'{"read_own":true,"read_all":true,"contribute":true,"review":true,"export":false,"restore":false}',0,1,1,'synthetic',gen_random_uuid());
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000002","aal":"aal2"}',true);
do $$begin begin perform public.collab_create_shared_contribution(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'{}',gen_random_uuid());raise exception 'closed write';exception when insufficient_privilege then null;end;end$$;
reset role;
update zscore_private.clinical_gate set synthetic_enabled=true where singleton;
do $$declare v jsonb:='{"schemaVersion":1,"growthProfile":"who","ageMode":"months","measurementDate":"2026-11-01","ageYears":2,"ageMonths":3,"gender":"F","position":"H","oedema":"n","weight":12000,"height":88,"muac":130,"careProtocol":"niger2025","maternalRisk":"n"}';b jsonb;begin
 perform zscore_private.validate_shared_observation(v);
 perform zscore_private.validate_shared_observation('{"schemaVersion":1,"growthProfile":"us","ageMode":"dates","measurementDate":"2026-11-01","birthDate":"2020-11-01","gender":"M","position":"H","oedema":"","weight":20000,"height":115}');
 perform zscore_private.validate_shared_observation('{"schemaVersion":1,"growthProfile":"intergrowth","ageMode":"pma","measurementDate":"2026-11-01","postmenstrualDays":224,"gender":"M","position":"L","oedema":"n","height":41}');
 perform zscore_private.validate_shared_observation('{"schemaVersion":1,"growthProfile":"intergrowth","ageMode":"days","measurementDate":"2026-11-01","ageDays":14,"gestationalAgeWeeks":30,"gestationalAgeDays":0,"gender":"F","position":"L","oedema":"n","weight":1500}');
 foreach b in array array[v||'{"name":"Not allowed"}',v||'{"weight":"12000"}',v||'{"measurementDate":"2026-02-30"}',v||'{"ageDays":30}',v||'{"ageMonths":12}',v||'{"oedemaGrade":"3"}',v||'{"careProtocol":"unknown"}',v||'{"schemaVersion":2}',v||'{"result":{"value":0}}'] loop
  begin perform zscore_private.validate_shared_observation(b);raise exception 'invalid observation accepted';exception when invalid_parameter_value then null;end;
 end loop;
 perform set_config('zscore_test.observation',v::text,true);
end$$;
set local role authenticated;
select set_config('zscore_test.lot',public.collab_create_shared_lot(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,'Synthetic lot',gen_random_uuid())::text,true);
-- Author submits a request, without publishing a contribution.
-- The first request contains two visits for a later partial decision.

do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;v jsonb:=current_setting('zscore_test.observation')::jsonb;items jsonb;k uuid:=gen_random_uuid();r jsonb;tid uuid;begin
 items:=jsonb_build_array(jsonb_build_object('subject_key','81000000-0000-8000-8000-000000000011','visit_key','81000000-0000-8000-8000-000000000012','observation',v),jsonb_build_object('subject_key','81000000-0000-8000-8000-000000000011','visit_key','81000000-0000-8000-8000-000000000013','observation',v));
 r:=public.collab_submit_personal_transfer(o,s,l,items,k);tid:=(r->>'id')::uuid;
 if r->>'status'<>'pending' or (r->>'item_count')::int<>2 or r<>public.collab_submit_personal_transfer(o,s,l,items,k) then raise exception 'transfer replay';end if;
 begin perform public.collab_submit_personal_transfer(o,s,l,jsonb_set(items,'{0,observation,weight}','13000'),k);raise exception 'changed replay accepted';exception when unique_violation then null;end;
 begin perform public.collab_submit_personal_transfer(o,s,l,items,gen_random_uuid());raise exception 'duplicate pending visit';exception when unique_violation then null;end;
 if (select count(*) from public.collab_list_personal_transfers(o,s,l,null,25))<>1 or not exists(select 1 from public.collab_list_personal_transfers(o,s,l,null,25) t where t.submitted_by=auth.uid() and t.source_author='unverified') then raise exception 'own transfer list';end if;
 if (select count(*) from public.collab_read_personal_transfer(o,s,l,tid))<>2 then raise exception 'own transfer read';end if;
 begin perform public.collab_create_shared_contribution(o,s,l,'81000000-0000-8000-8000-000000000011','81000000-0000-8000-8000-000000000012',v,gen_random_uuid());raise exception 'reserved visit consumed';exception when unique_violation then null;end;
 begin perform public.collab_review_personal_transfer(o,s,l,tid,array[1],'Self review',gen_random_uuid());raise exception 'self review accepted';exception when insufficient_privilege then null;end;
 if (select count(*) from public.collab_list_shared_contributions(o,s,l,null,25))<>0 then raise exception 'premature materialization';end if;
 perform set_config('zscore_test.transfer',tid::text,true);
end$$;
-- Evidence is recorded together with content, not retroactively.
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;v jsonb:=current_setting('zscore_test.observation')::jsonb;body jsonb;raw text;digest text;k uuid:=gen_random_uuid();subject uuid:=gen_random_uuid();visit uuid:=gen_random_uuid();r jsonb;cid uuid;old_digest text;edit_key uuid:=gen_random_uuid();begin
 body:=jsonb_build_object('schemaVersion',1,'observation',v,'science','{"schemaVersion":4,"percentileVersion":1,"engineVersion":"synthetic-contract-only","referenceFamily":"WHO2006","referenceVersion":"synthetic-not-an-attestation","nutrition":{"reference":"synthetic"}}'::jsonb,'provenance','{"appVersion":"5.15.0","data":{"data/who-manifest.json":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","data/who-official.json":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","data/who-2007-manifest.json":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","data/who-2007.json":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","data/who-additional-manifest.json":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","data/who-additional.json":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","data/cdc-growth-manifest.json":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","data/cdc-growth.json":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"},"scripts":{"js/services/pcima-niger.js":"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","js/services/pcima-niger-2025.js":"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","js/services/nutrition-assessment.js":"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","js/services/supplementary-growth.js":"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","js/services/growth-profile.js":"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","js/services/clinical-engine.js":"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","js/services/reference-2007.js":"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","js/services/reference-cdc.js":"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","js/services/reference-intergrowth.js":"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","js/services/intergrowth-visit.js":"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","js/services/intergrowth-result.js":"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","js/services/growth-engine.js":"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","js/services/collaboration-client.js":"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","js/workspace-app.js":"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","js/workspace-bootstrap.js":"sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="}}'::jsonb);
 raw:=body::text;digest:=encode(sha256(convert_to(raw,'UTF8')),'hex');old_digest:=digest;
 r:=public.collab_write_evidenced_observation(o,s,l,null,subject,visit,v,0,null,raw,digest,k);cid:=(r->>'id')::uuid;
 if r->>'verification'<>'client_unverified' or r->>'evidence_digest'<>digest or r<>public.collab_write_evidenced_observation(o,s,l,null,subject,visit,v,0,null,raw,digest,k) then raise exception 'evidenced replay';end if;
 if public.collab_read_scientific_evidence(o,s,l,cid,1)->>'evidence_digest'<>digest then raise exception 'evidence read';end if;
 body:=jsonb_set(body,'{science,referenceVersion}','"changed"');raw:=body::text;digest:=encode(sha256(convert_to(raw,'UTF8')),'hex');
 begin perform public.collab_write_evidenced_observation(o,s,l,null,subject,visit,v,0,null,raw,digest,k);raise exception 'evidence changed on replay';exception when unique_violation then null;end;
 v:=v||'{"weight":12500}'::jsonb;body:=jsonb_set(body,'{observation}',v);raw:=body::text;digest:=encode(sha256(convert_to(raw,'UTF8')),'hex');
 r:=public.collab_write_evidenced_observation(o,s,l,cid,null,null,v,1,'Synthetic correction',raw,digest,edit_key);
 if (r->>'revision')::int<>2 or r<>public.collab_write_evidenced_observation(o,s,l,cid,null,null,v,1,'Synthetic correction',raw,digest,edit_key) then raise exception 'edit replay';end if;
 if public.collab_read_scientific_evidence(o,s,l,cid,1)->>'evidence_digest'<>old_digest or public.collab_read_scientific_evidence(o,s,l,cid,2)->>'evidence_digest'<>digest then raise exception 'old evidence lost';end if;
 begin perform public.collab_write_evidenced_observation(o,s,gen_random_uuid(),cid,null,null,v,2,'Wrong lot',raw,digest,gen_random_uuid());raise exception 'cross-lot edit';exception when insufficient_privilege then null;end;
 perform set_config('zscore_test.evidenced',cid::text,true);
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000003","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;tid uuid:=current_setting('zscore_test.transfer')::uuid;cid uuid:=current_setting('zscore_test.evidenced')::uuid;begin
 if (select count(*) from public.collab_read_personal_transfer(o,s,l,tid))<>2 then raise exception 'reviewer cannot inspect pending transfer';end if;
 begin perform public.collab_read_scientific_evidence(o,s,l,cid,1);raise exception 'foreign draft evidence';exception when insufficient_privilege then null;end;
 begin perform public.collab_read_personal_transfer(o,s,gen_random_uuid(),tid);raise exception 'wrong lot read';exception when insufficient_privilege then null;end;
end$$;

do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;l uuid:=current_setting('zscore_test.lot')::uuid;tid uuid:=current_setting('zscore_test.transfer')::uuid;k uuid:=gen_random_uuid();r jsonb;receipt jsonb;begin
 r:=public.collab_review_personal_transfer(o,s,l,tid,array[2],'Synthetic partial decision',k);
 if r->>'status'<>'partial' or (r->>'accepted_count')::int<>1 or (r->>'refused_count')::int<>1 or r<>public.collab_review_personal_transfer(o,s,l,tid,array[2],'Synthetic partial decision',k) then raise exception 'review replay';end if;
 receipt:=public.collab_personal_transfer_receipt(o,s,l,tid);
 if receipt->>'reviewer_id'<>auth.uid()::text or receipt->>'source_author'<>'unverified' or receipt->'accepted'->0->>'ordinal'<>'2' then raise exception 'receipt provenance';end if;
 if not exists(select 1 from public.collab_list_personal_transfers(o,s,l,null,25) x where x.id=tid and x.status='partial') then raise exception 'stale transfer status';end if;
 begin perform public.collab_review_personal_transfer(o,s,l,tid,array[1],'Changed selection',k);raise exception 'changed replay';exception when unique_violation then null;end;
 begin perform public.collab_review_personal_transfer(o,s,l,tid,array[2],'Second review',gen_random_uuid());raise exception 'second decision';exception when unique_violation then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000004","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000004","aal":"aal2"}',true);
do $$begin
 begin perform public.collab_read_personal_transfer(current_setting('zscore_test.org')::uuid,current_setting('zscore_test.service')::uuid,current_setting('zscore_test.lot')::uuid,current_setting('zscore_test.transfer')::uuid);raise exception 'outsider transfer';exception when insufficient_privilege then null;end;
end$$;
reset role;
do $$begin
 if (select count(*) from zscore_private.personal_transfer_requests)<>1 or (select count(*) from zscore_private.personal_transfer_items)<>2 or (select count(*) from zscore_private.shared_contributions)<>2 or (select count(*) from zscore_private.shared_scientific_evidence)<>2 or (select count(*) from zscore_private.personal_transfer_decisions)<>1 or (select count(*) from zscore_private.personal_transfer_materializations)<>1 then raise exception 'unexpected fixture rows';end if;
 if not exists(select 1 from zscore_private.personal_transfer_materializations m join zscore_private.shared_contributions c on c.id=m.contribution_id join zscore_private.shared_contribution_events e on e.contribution_id=c.id and e.revision=1 where m.ordinal=2 and c.status='draft' and c.created_by='81000000-0000-4000-8000-000000000002' and e.actor_id='81000000-0000-4000-8000-000000000003') then raise exception 'import custody or actor mismatch';end if;
end$$;
select 'PASS: local transfer/evidence positive workflow, partial review, replay, scope and provenance' as outcome;

-- H23 v2: positive export in this same isolated local fixture only.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"82000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
do $$declare o uuid:=current_setting('zscore_test.org')::uuid;s uuid:=current_setting('zscore_test.service')::uuid;other uuid:=current_setting('zscore_test.other_service')::uuid;u uuid:=auth.uid();req uuid:=gen_random_uuid();b uuid;header jsonb;frame jsonb;prior jsonb;meta jsonb;i bigint;ctx jsonb;archive jsonb:='[]'::jsonb;stage jsonb;stage_id uuid;stage_key uuid:=gen_random_uuid();f jsonb;plan jsonb;plan_prev jsonb;plan_id uuid;plan_key uuid:=gen_random_uuid();step bigint;visible_before jsonb;visible_after jsonb;begin
 perform public.collab_change_service_member(o,s,u,'manager','active',0,'Synthetic export',gen_random_uuid());
 ctx:=public.collab_clinical_authorization_context(o,s,u);
 perform public.collab_set_clinical_authorization_checked(o,s,u,'{"read_own":true,"read_all":true,"contribute":true,"review":true,"export":true,"restore":true}',(ctx->>'authorization_revision')::bigint,(ctx->>'org_revision')::bigint,(ctx->>'service_revision')::bigint,'Synthetic export rights',gen_random_uuid());
 header:=public.collab_begin_segmented_service_export(o,s,req);b:=(header->>'backup_id')::uuid;
 if header->>'kind'<>'header' or header<>public.collab_begin_segmented_service_export(o,s,req) then raise exception 'header replay';end if;
 archive:=jsonb_build_array(header);frame:=header;i:=1;
 loop
  prior:=frame;frame:=public.collab_next_segmented_service_export(o,s,b,i,prior->>'digest');
  if frame<>public.collab_next_segmented_service_export(o,s,b,i,prior->>'digest') then raise exception 'lost frame replay';end if;
  meta:=public.collab_inspect_segmented_service_frame(o,s,frame);
  if meta<>(frame-array['ciphertext','mac']) or frame->>'previous_digest'<>prior->>'digest' then raise exception 'frame authentication';end if;
  archive:=archive||jsonb_build_array(frame);
  exit when frame->>'kind'='manifest';
  i:=i+1;if i>100 then raise exception 'fixture export did not finish';end if;
 end loop;
 if frame->'counts' is distinct from '{"lots":1,"contributions":2,"events":3,"evidence":2,"requests":1,"items":2,"decisions":1,"materializations":1}'::jsonb then raise exception 'fixture manifest totals: %',frame->'counts';end if;
 begin perform public.collab_next_segmented_service_export(o,other,b,i,prior->>'digest');raise exception 'foreign scope accepted';exception when insufficient_privilege then null;end;
 -- The service owner cannot read another author's draft via the normal list.
 select coalesce(jsonb_agg(to_jsonb(c) order by c.id),'[]'::jsonb) into visible_before from public.collab_list_shared_contributions(o,s,current_setting('zscore_test.lot')::uuid,null,25) c;
 if jsonb_array_length(visible_before)<>0 then raise exception 'foreign drafts visible before staging';end if;
 -- The same archive can be staged without inserting or changing a live row.
 stage:=public.collab_begin_segmented_service_restore(o,s,stage_key,archive->0);stage_id:=(stage->>'session_id')::uuid;
 if stage->>'state'<>'receiving' then raise exception 'stage begin';end if;
 begin perform public.collab_append_segmented_service_restore(o,s,stage_id,archive->2);raise exception 'out of order stage';exception when unique_violation then null;end;
 begin perform public.collab_confirm_segmented_service_restore(o,s,stage_id,frame->>'digest');raise exception 'premature confirm';exception when insufficient_privilege then null;end;
 for f in select value from jsonb_array_elements(archive) offset 1 loop
  stage:=public.collab_append_segmented_service_restore(o,s,stage_id,f);
  if stage<>public.collab_append_segmented_service_restore(o,s,stage_id,f) then raise exception 'stage replay';end if;
 end loop;
 if stage->>'state'<>'sealed' or stage->'counts'<>frame->'counts' then raise exception 'sealed stage';end if;
 stage:=public.collab_confirm_segmented_service_restore(o,s,stage_id,frame->>'digest');
 if stage->>'state'<>'staged' or stage<>public.collab_begin_segmented_service_restore(o,s,stage_key,archive->0) then raise exception 'stage reopen';end if;
 select coalesce(jsonb_agg(to_jsonb(c) order by c.id),'[]'::jsonb) into visible_after from public.collab_list_shared_contributions(o,s,current_setting('zscore_test.lot')::uuid,null,25) c;
 if visible_after is distinct from visible_before then raise exception 'staging changed visible rows';end if;
 plan:=public.collab_begin_segmented_restore_plan(o,s,stage_id,plan_key);plan_id:=(plan->>'plan_id')::uuid;step:=1;
 if plan<>public.collab_begin_segmented_restore_plan(o,s,stage_id,plan_key) then raise exception 'plan begin replay';end if;
 while plan->>'phase'<>'done' loop
  plan_prev:=plan;plan:=public.collab_next_segmented_restore_plan(o,s,stage_id,plan_id,step,plan_prev->>'digest');
  if plan<>public.collab_next_segmented_restore_plan(o,s,stage_id,plan_id,step,plan_prev->>'digest') then raise exception 'plan step replay';end if;
  step:=step+1;if step>100 then raise exception 'plan did not finish';end if;
 end loop;
 if not (plan->>'eligible')::boolean or (plan->>'matching')::bigint<>13 or (plan->>'missing')::bigint<>0 or (plan->>'additional')::bigint<>0 or (plan->>'conflicts')::bigint<>0 or (plan->>'dependency_errors')::bigint<>0 then raise exception 'matching plan %',plan;end if;
 plan:=public.collab_begin_segmented_restore_plan(o,s,stage_id,gen_random_uuid());plan_id:=(plan->>'plan_id')::uuid;
 perform public.collab_create_shared_lot(o,s,'Invalidate comparison',gen_random_uuid());
 begin perform public.collab_next_segmented_restore_plan(o,s,stage_id,plan_id,1,plan->>'digest');raise exception 'stale plan accepted';exception when serialization_failure then null;end;
 if (public.collab_cancel_segmented_service_restore(o,s,stage_id)->>'remaining')::boolean then raise exception 'small stage purge';end if;
 -- An edit AFTER completion does not invalidate the already authenticated archive.
 perform public.collab_create_shared_lot(o,s,'Snapshot mutation',gen_random_uuid());
 if frame<>public.collab_next_segmented_service_export(o,s,b,i,prior->>'digest') then raise exception 'completed manifest changed';end if;
 header:=public.collab_begin_segmented_service_export(o,s,gen_random_uuid());b:=(header->>'backup_id')::uuid;
 perform public.collab_create_shared_lot(o,s,'Invalidate open snapshot',gen_random_uuid());
 begin perform public.collab_next_segmented_service_export(o,s,b,1,header->>'digest');raise exception 'mixed snapshot accepted';exception when serialization_failure then null;end;
 if not public.collab_cancel_segmented_service_export(o,s,b) then raise exception 'cancel failed';end if;
 begin perform public.collab_next_segmented_service_export(o,s,b,1,header->>'digest');raise exception 'cancelled export accepted';exception when insufficient_privilege then null;end;
end$$;
reset role;
-- Check the authoritative rows as the fixture owner, without weakening draft visibility.
do $live_rows$begin
 if (select count(*) from zscore_private.shared_contributions c where c.organization_id=current_setting('zscore_test.org')::uuid and c.service_id=current_setting('zscore_test.service')::uuid and c.lot_id=current_setting('zscore_test.lot')::uuid and c.status='draft' and c.created_by='81000000-0000-4000-8000-000000000002')<>2 then raise exception 'staging changed authoritative draft rows';end if;
 if (select count(*) from zscore_private.shared_contribution_events e where e.organization_id=current_setting('zscore_test.org')::uuid and e.service_id=current_setting('zscore_test.service')::uuid)<>3 then raise exception 'staging changed authoritative events';end if;
 if (select count(*) from zscore_private.shared_scientific_evidence e where e.organization_id=current_setting('zscore_test.org')::uuid and e.service_id=current_setting('zscore_test.service')::uuid)<>2 then raise exception 'staging changed authoritative evidence';end if;
end$live_rows$;
select 'PASS: local H23 segmented export replay, authenticated manifest, invalidation and cancellation' as outcome;

rollback;
