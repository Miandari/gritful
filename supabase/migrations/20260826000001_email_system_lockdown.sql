-- =============================================================================
-- EMAIL SYSTEM LOCKDOWN
-- =============================================================================
--
-- Closes the three email-side holes from the 2026-08-24 review that the
-- private-challenge lockdown (20260824000002) did not touch, plus one adjacent
-- hole found while writing this migration.
--
--   1. get_user_emails_for_challenge_update() is SECURITY DEFINER, reads
--      auth.users.email, and was granted to `authenticated` with NO check on
--      the caller. p_challenge_id was accepted and then never referenced. Since
--      profiles are readable by every authenticated user, anyone could pass the
--      full list of profile ids and receive the real email address of every
--      confirmed, opted-in user. Fixed: the caller must be the challenge's
--      creator and only that challenge's active participants are returned.
--
--   2. email_queue had an INSERT policy for `authenticated` with
--      WITH CHECK (true). Any logged-in user could enqueue an email to any
--      address with any subject/body, and the processor would send it from the
--      verified gritful.app domain -- an open relay. Fixed: the policy is
--      dropped; the only legitimate writer from app code
--      (app/actions/sendChallengeUpdate.ts) now inserts with the service-role
--      client after its creator check, and the other writers already run with
--      elevated privileges (email-processor / process-email-queue edge
--      functions use the service role; notify_creator_of_join_request is a
--      SECURITY DEFINER trigger function, so it runs as the table owner and is
--      not subject to this policy).
--
--   3. email_unsubscribe_tokens had SELECT for `anon, authenticated` with
--      USING (true): every token, user_id, email_type and challenge_id in the
--      table was readable by anyone holding the public anon key, enabling
--      mass-unsubscribe and user/challenge correlation. The only reader that
--      needs the table is process_unsubscribe(), which is SECURITY DEFINER.
--      Fixed: the policy is dropped; no client role can read the table.
--
--   4. (Adjacent) generate_unsubscribe_token(p_user_id, ...) is SECURITY
--      DEFINER and inherited Supabase's default EXECUTE grant to anon and
--      authenticated. That let any caller mint a valid unsubscribe token for
--      ANY user id and then redeem it through process_unsubscribe -- the same
--      mass-unsubscribe outcome as hole 3 by a different route. Its only
--      legitimate caller is the email-processor edge function (service role).
--      Fixed: EXECUTE revoked from PUBLIC/anon/authenticated. cleanup_email_system()
--      gets the same treatment; it is a cron-only maintenance function.
--
-- DRIFT NOTE: production policies have been edited directly in the Dashboard
-- before (see 20260824000001_record_production_rls_drift.sql), so this
-- migration does not trust policy NAMES. It discovers and drops every
-- client-role policy for the relevant commands from pg_policies, which makes it
-- safe to run whether or not production matches the repo. Service-role
-- policies are never touched.
--
-- GRANT NOTE: Supabase's ALTER DEFAULT PRIVILEGES gives every new function an
-- explicit EXECUTE grant to anon/authenticated/service_role. REVOKE FROM PUBLIC
-- does not remove an explicit grant, so anon and authenticated are revoked by
-- name where they must not have access.
-- =============================================================================


-- =============================================================================
-- 1. get_user_emails_for_challenge_update: authorize the caller
-- -----------------------------------------------------------------------------
-- Signature and return shape are unchanged; the sole caller is
-- app/actions/sendChallengeUpdate.ts via the authenticated user client.
-- Fails closed and loud: a non-creator (or anonymous) caller gets an exception
-- rather than an empty set, so misuse is visible in logs.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_user_emails_for_challenge_update(
    p_user_ids     UUID[],
    p_challenge_id UUID
)
RETURNS TABLE (
    user_id   UUID,
    email     TEXT,
    username  TEXT,
    full_name TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid        UUID := auth.uid();
    v_creator_id UUID;
BEGIN
    -- Never let a NULL auth.uid() reach the equality test below.
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;

    SELECT c.creator_id INTO v_creator_id
    FROM public.challenges c
    WHERE c.id = p_challenge_id;

    -- IS DISTINCT FROM, not !=: a NULL on either side must fail closed.
    IF v_creator_id IS NULL OR v_creator_id IS DISTINCT FROM v_uid THEN
        RAISE EXCEPTION 'Only the challenge creator can retrieve participant emails'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        p.id            AS user_id,
        au.email::TEXT  AS email,
        p.username      AS username,
        p.full_name     AS full_name
    FROM public.profiles p
    INNER JOIN auth.users au
        ON au.id = p.id
    -- Only active participants of THIS challenge, regardless of what ids were passed.
    INNER JOIN public.challenge_participants cp
        ON cp.user_id = p.id
       AND cp.challenge_id = p_challenge_id
       AND cp.status = 'active'
    LEFT JOIN public.user_preferences up
        ON up.user_id = p.id
    WHERE
        p.id = ANY(p_user_ids)
        AND au.email IS NOT NULL
        AND au.email_confirmed_at IS NOT NULL
        AND COALESCE(up.email_notifications_enabled, true) = true
        AND COALESCE(up.email_challenge_updates, true) = true;
END;
$$;

REVOKE ALL ON FUNCTION public.get_user_emails_for_challenge_update(UUID[], UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_user_emails_for_challenge_update(UUID[], UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_user_emails_for_challenge_update(UUID[], UUID) TO authenticated;

COMMENT ON FUNCTION public.get_user_emails_for_challenge_update IS
'Returns confirmed, opted-in email addresses for active participants of a challenge. Callable only by that challenge''s creator; raises 42501 otherwise.';


-- =============================================================================
-- 2. email_queue: remove every client-role INSERT path
-- -----------------------------------------------------------------------------
-- Drops any INSERT (or FOR ALL) policy on email_queue whose roles include
-- anon, authenticated, or public -- whatever it happens to be named in
-- production. Policies scoped to service_role are left intact.
-- =============================================================================

DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT policyname, cmd, roles
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename  = 'email_queue'
          AND cmd IN ('INSERT', 'ALL')
          AND roles && ARRAY['anon', 'authenticated', 'public']::name[]
    LOOP
        EXECUTE format('DROP POLICY %I ON public.email_queue', r.policyname);
        RAISE NOTICE 'email_queue: dropped % policy "%" (roles %)', r.cmd, r.policyname, r.roles;
    END LOOP;
END
$$;


-- =============================================================================
-- 3. email_unsubscribe_tokens: remove every client-role SELECT path
-- -----------------------------------------------------------------------------
-- Same discovery pattern. Nothing client-side reads this table:
-- app/unsubscribe/[token]/page.tsx only calls process_unsubscribe(), which is
-- SECURITY DEFINER.
-- =============================================================================

DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT policyname, cmd, roles
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename  = 'email_unsubscribe_tokens'
          AND cmd IN ('SELECT', 'ALL')
          AND roles && ARRAY['anon', 'authenticated', 'public']::name[]
    LOOP
        EXECUTE format('DROP POLICY %I ON public.email_unsubscribe_tokens', r.policyname);
        RAISE NOTICE 'email_unsubscribe_tokens: dropped % policy "%" (roles %)', r.cmd, r.policyname, r.roles;
    END LOOP;
END
$$;


-- =============================================================================
-- 4. Token-minting and maintenance functions: service role only
-- -----------------------------------------------------------------------------
-- generate_unsubscribe_token is called only by the email-processor edge
-- function (service role). cleanup_email_system is called only by cron.
-- process_unsubscribe intentionally stays callable by anon + authenticated:
-- the unsubscribe page is usually opened logged-out, and possession of the
-- (unguessable, single-use, expiring) token is the authorization.
-- =============================================================================

REVOKE ALL ON FUNCTION public.generate_unsubscribe_token(UUID, TEXT, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.generate_unsubscribe_token(UUID, TEXT, UUID) FROM anon;
REVOKE ALL ON FUNCTION public.generate_unsubscribe_token(UUID, TEXT, UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.generate_unsubscribe_token(UUID, TEXT, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.cleanup_email_system() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cleanup_email_system() FROM anon;
REVOKE ALL ON FUNCTION public.cleanup_email_system() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_email_system() TO service_role;


-- =============================================================================
-- VERIFICATION (run after applying; all four should hold)
-- -----------------------------------------------------------------------------
-- -- (a) No client-role INSERT policy remains on email_queue:
-- SELECT policyname, cmd, roles FROM pg_policies
--  WHERE tablename = 'email_queue' AND cmd IN ('INSERT','ALL');
--   -> only service_role rows
--
-- -- (b) No client-role SELECT policy remains on email_unsubscribe_tokens:
-- SELECT policyname, cmd, roles FROM pg_policies
--  WHERE tablename = 'email_unsubscribe_tokens';
--   -> only service_role rows
--
-- -- (c) Function ACLs contain no anon (and no authenticated for the two
-- --     service-only functions):
-- SELECT proname, proacl FROM pg_proc
--  WHERE proname IN ('get_user_emails_for_challenge_update',
--                    'generate_unsubscribe_token', 'cleanup_email_system',
--                    'process_unsubscribe');
--
-- -- (d) The join-request trigger still queues mail without the dropped policy
-- --     (SECURITY DEFINER runs as the table owner, who bypasses RLS):
-- SELECT p.proname, p.prosecdef, pg_get_userbyid(p.proowner) AS owner,
--        c.relname, pg_get_userbyid(c.relowner) AS table_owner
--   FROM pg_proc p, pg_class c
--  WHERE p.proname = 'notify_creator_of_join_request' AND c.relname = 'email_queue';
--   -> prosecdef = true and owner = table_owner
-- =============================================================================
