-- Keep private schema inaccessible to service_role; expose only the restricted finalizer.
create or replace function public.collab_finish_invitation_email(claim_id uuid,outcome text,provider_id text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.role() is distinct from 'service_role' then raise exception 'forbidden' using errcode='42501';end if;
 return zscore_private.finish_invitation_email($1,$2,$3);
end $$;
revoke all on function zscore_private.finish_invitation_email(uuid,text,text) from service_role;
revoke all on function public.collab_finish_invitation_email(uuid,text,text) from public,anon,authenticated;
grant execute on function public.collab_finish_invitation_email(uuid,text,text) to service_role;