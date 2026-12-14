-- Candidate only. Install through a versioned CLI migration after qualification.
CREATE OR REPLACE FUNCTION zscore_private.session_ok(require_mfa boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
 select exists(
  select 1 from auth.users u join auth.sessions s on s.user_id=u.id
  where u.id=(select auth.uid()) and s.id::text=(select auth.jwt()->>'session_id')
    and u.email_confirmed_at is not null and not u.is_anonymous and u.deleted_at is null
    and (u.banned_until is null or u.banned_until<=now())
    and (s.not_after is null or s.not_after>now())
    and (not require_mfa
      or ((select auth.jwt()->>'aal')='aal2' and s.aal::text='aal2')
      or ((select auth.jwt()->>'aal')='aal1' and s.aal::text='aal1'
        and not exists(select 1 from auth.mfa_factors f where f.user_id=u.id and f.status::text='verified')))
 );
$function$;
