-- LOCAL isolated PostgreSQL only, after the candidate, with clinical gate closed.
begin;
do $$declare sig text;begin
 foreach sig in array array['public.collab_service_notification_feed(uuid,uuid,date,integer)','zscore_private.service_notification_feed(uuid,uuid,date,integer)'] loop
  if has_function_privilege('anon',sig,'execute') or has_function_privilege('service_role',sig,'execute') or not has_function_privilege('authenticated',sig,'execute') then raise exception 'notification grants';end if;
 end loop;
 begin perform public.collab_service_notification_feed(gen_random_uuid(),gen_random_uuid(),current_date,50);raise exception 'closed feed accepted';exception when insufficient_privilege then null;end;
end$$;
rollback;
select 'PASS: notification candidate closed gate and grants' as outcome;
