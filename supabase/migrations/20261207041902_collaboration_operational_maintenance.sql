-- H27 operational maintenance candidate for isolated synthetic qualification.
-- Requires H23 publication and H26 state candidates. No scheduling or hosted execution.
-- Only postgres can call these invoker functions; no public facade.
-- Staging payload and out-of-window read markers ONLY. Never delete sessions,
-- plans, receipts, preferences, events, contributions or clinical evidence.
begin;
create index notification_reads_global_retention_idx on zscore_private.service_notification_reads(event_at,account_id,organization_id,service_id,kind,object_id,revision);
create function zscore_private.collaboration_maintenance_status() returns jsonb
language plpgsql stable security invoker set search_path='' set timezone='UTC' as $status$
declare cutoff timestamptz:=(((now() at time zone 'UTC')::date-29)::timestamp at time zone 'UTC');answer jsonb;
begin
 if current_user<>'postgres' then raise exception 'forbidden' using errcode='42501';end if;
 select jsonb_build_object('cutoff_utc',cutoff,
 'eligible_stage_sessions',(select count(*) from zscore_private.segmented_restore_sessions s where (s.state in ('cancelled','expired') or s.expires_at<=now()) and (exists(select 1 from zscore_private.segmented_restore_rows r where r.session_id=s.session_id) or exists(select 1 from zscore_private.segmented_restore_frames f where f.session_id=s.session_id))),
 'old_read_markers',(select count(*) from zscore_private.service_notification_reads where event_at<cutoff),
 'staging_relation_bytes',pg_total_relation_size('zscore_private.segmented_restore_rows'::regclass)+pg_total_relation_size('zscore_private.segmented_restore_frames'::regclass),
 'publication_receipts',(select count(*) from zscore_private.segmented_restore_publications))
 into answer;
 return answer;
end$status$;
create function zscore_private.purge_collaboration_metadata_batch() returns jsonb
language plpgsql volatile security invoker set search_path='' set timezone='UTC' as $purge$
declare cutoff timestamptz:=(((now() at time zone 'UTC')::date-29)::timestamp at time zone 'UTC');
 s zscore_private.segmented_restore_sessions%rowtype;stage_result jsonb;removed_rows integer:=0;removed_frames integer:=0;removed_marks integer:=0;
begin
 if current_user<>'postgres' then raise exception 'forbidden' using errcode='42501';end if;
 -- Serialize maintenance calls only. Stage locks remain compatible with publication,
 -- which locks both stages; do not take the organization lock after a stage lock.
 if not pg_try_advisory_xact_lock(hashtextextended('zscore-maintenance-batch-v1',0)) then raise exception 'maintenance_busy' using errcode='55P03';end if;
 select * into s from zscore_private.segmented_restore_sessions x
 where (x.state in ('cancelled','expired') or x.expires_at<=clock_timestamp())
 and (exists(select 1 from zscore_private.segmented_restore_rows r where r.session_id=x.session_id) or exists(select 1 from zscore_private.segmented_restore_frames f where f.session_id=x.session_id))
 order by x.expires_at,x.session_id limit 1 for update skip locked;
 if found then
  -- Preserve an explicit cancellation. Expired stages cannot be published.
  if s.state not in ('cancelled','expired') then update zscore_private.segmented_restore_sessions set state='expired' where session_id=s.session_id;end if;
  stage_result:=zscore_private.purge_segmented_restore_stage(s.session_id);
  removed_rows:=(stage_result->>'removed_rows')::integer;removed_frames:=(stage_result->>'removed_frames')::integer;
 end if;
 -- Same UTC cutoff as H26. Lock selected marker rows, then delete by ctid.
 -- A locked marker is skipped, never interpreted as absence of backlog.
 delete from zscore_private.service_notification_reads m using (
  select old.ctid as row_tid from zscore_private.service_notification_reads old
  where old.event_at<cutoff order by old.event_at,old.account_id,old.organization_id,old.service_id,old.kind,old.object_id,old.revision
  limit 128 for update skip locked
 ) q where m.ctid=q.row_tid and m.event_at<cutoff;
 get diagnostics removed_marks=row_count;
 return jsonb_build_object('cutoff_utc',cutoff,'removed_stage_rows',removed_rows,'removed_stage_frames',removed_frames,'removed_read_markers',removed_marks,
 'stage_work_remaining',exists(select 1 from zscore_private.segmented_restore_sessions x where (x.state in ('cancelled','expired') or x.expires_at<=clock_timestamp()) and (exists(select 1 from zscore_private.segmented_restore_rows r where r.session_id=x.session_id) or exists(select 1 from zscore_private.segmented_restore_frames f where f.session_id=x.session_id))),
 'read_marker_work_remaining',exists(select 1 from zscore_private.service_notification_reads where event_at<cutoff));
end$purge$;
revoke execute on function zscore_private.collaboration_maintenance_status(),zscore_private.purge_collaboration_metadata_batch() from public,anon,authenticated,service_role;
commit;
