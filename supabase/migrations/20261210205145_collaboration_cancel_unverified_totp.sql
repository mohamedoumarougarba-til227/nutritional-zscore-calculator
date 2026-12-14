-- Qualified self-service cancellation of a never-challenged TOTP factor, not removal of a security method.
-- Direct Auth-schema dependency is deliberately limited. Never delete a challenged or verified factor here.
CREATE TABLE zscore_private.totp_enrollment_cancellations(
 factor_id uuid PRIMARY KEY,
 actor_id uuid NOT NULL,
 session_id uuid NOT NULL,
 cancelled_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE zscore_private.totp_enrollment_cancellations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE zscore_private.totp_enrollment_cancellations FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION zscore_private.cancel_unverified_totp(target_factor uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE actor uuid := auth.uid(); factor_status text; kind text; last_challenge timestamptz;
BEGIN
 IF actor IS NULL OR target_factor IS NULL OR NOT zscore_private.session_ok(true) THEN
   RAISE EXCEPTION 'forbidden' USING ERRCODE='42501';
 END IF;
 SELECT f.status::text,f.factor_type::text,f.last_challenged_at INTO factor_status,kind,last_challenge
 FROM auth.mfa_factors f WHERE f.id=target_factor AND f.user_id=actor FOR UPDATE;
 IF NOT FOUND OR factor_status IS DISTINCT FROM 'unverified' OR kind IS DISTINCT FROM 'totp' THEN
   RAISE EXCEPTION 'forbidden' USING ERRCODE='42501';
 END IF;
 IF NOT zscore_private.session_ok(true) OR EXISTS(SELECT 1 FROM auth.sessions s WHERE s.factor_id=target_factor) THEN
   RAISE EXCEPTION 'forbidden' USING ERRCODE='42501';
 END IF;
 -- A challenge creation must acquire a foreign-key lock on this factor.
 -- Under the factor row lock, reject all previously challenged factors to avoid racing a verification.
 IF last_challenge IS NOT NULL OR EXISTS(SELECT 1 FROM auth.mfa_challenges c WHERE c.factor_id=target_factor) THEN
   RETURN 'challenged';
 END IF;
 IF EXISTS(SELECT 1 FROM auth.mfa_recovery_code_sets c WHERE c.mfa_factor_id=target_factor) THEN
   RAISE EXCEPTION 'forbidden' USING ERRCODE='42501';
 END IF;
 DELETE FROM auth.mfa_factors WHERE id=target_factor AND user_id=actor AND status::text='unverified' AND factor_type::text='totp' AND last_challenged_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 INSERT INTO zscore_private.totp_enrollment_cancellations(factor_id,actor_id,session_id)
 VALUES(target_factor,actor,(auth.jwt()->>'session_id')::uuid);
 RETURN 'cancelled';
END $$;
REVOKE ALL ON FUNCTION zscore_private.cancel_unverified_totp(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION zscore_private.cancel_unverified_totp(uuid) TO authenticated;
CREATE FUNCTION public.collab_cancel_unverified_totp(target_factor uuid)
RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path TO ''
AS $$SELECT zscore_private.cancel_unverified_totp(target_factor)$$;
REVOKE ALL ON FUNCTION public.collab_cancel_unverified_totp(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.collab_cancel_unverified_totp(uuid) TO authenticated;
