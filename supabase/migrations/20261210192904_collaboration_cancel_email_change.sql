-- Qualified self-service cancellation of an exact pending email-change request. No account mutation occurs on installation.
CREATE FUNCTION zscore_private.cancel_my_email_change(expected_current text, expected_pending text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE actor uuid := auth.uid(); actual_current text; actual_pending text;
BEGIN
 IF actor IS NULL OR NOT zscore_private.session_ok(true) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF expected_current IS NULL OR expected_pending IS NULL OR length(expected_current) NOT BETWEEN 3 AND 254 OR length(expected_pending) NOT BETWEEN 3 AND 254 OR expected_current=expected_pending THEN RAISE EXCEPTION 'invalid_email_change' USING ERRCODE='22023'; END IF;
 SELECT u.email,coalesce(u.email_change,'') INTO actual_current,actual_pending FROM auth.users u WHERE u.id=actor FOR UPDATE;
 IF NOT FOUND OR actual_current IS DISTINCT FROM expected_current OR actual_pending IS DISTINCT FROM expected_pending THEN RAISE EXCEPTION 'email_change_conflict' USING ERRCODE='40001'; END IF;
 IF NOT zscore_private.session_ok(true) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 UPDATE auth.users SET email_change='',email_change_token_current='',email_change_token_new='',email_change_sent_at=NULL,email_change_confirm_status=0 WHERE id=actor;
 DELETE FROM auth.one_time_tokens WHERE user_id=actor AND token_type IN ('email_change_token_current','email_change_token_new');
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION zscore_private.cancel_my_email_change(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION zscore_private.cancel_my_email_change(text,text) TO authenticated;
CREATE FUNCTION public.collab_cancel_my_email_change(expected_current text,expected_pending text)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path TO ''
AS $$SELECT zscore_private.cancel_my_email_change(expected_current,expected_pending)$$;
REVOKE ALL ON FUNCTION public.collab_cancel_my_email_change(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.collab_cancel_my_email_change(text,text) TO authenticated;
