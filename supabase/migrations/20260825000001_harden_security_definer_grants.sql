-- =============================================================================
-- HARDEN SECURITY DEFINER FUNCTIONS: NULL auth.uid() AND anon EXECUTE GRANTS
-- =============================================================================
--
-- Follow-up to 20260824000002_private_challenge_access_lockdown.sql. Two gaps
-- surfaced when verifying that migration against production.
--
-- GAP 1 -- authorization bypass in add_approved_participant (pre-existing).
--
--   The creator check read:
--
--       IF v_creator_id != auth.uid() THEN
--           RETURN ... 'Only the creator can add participants';
--       END IF;
--
--   For an unauthenticated caller auth.uid() is NULL, and `uuid != NULL` is
--   NULL, not true. The IF is therefore NOT taken and the check is skipped
--   entirely -- execution falls straight through to the participant INSERT.
--   The function is granted to PUBLIC and to anon, so it is reachable with the
--   public anon key that ships in the client bundle.
--
--   Exploit, post-lockdown: obtain an invite link with auto_admit = false, call
--   join_via_invite_link to create a legitimate pending join request, then call
--   add_approved_participant(challenge_id, own_user_id) with the anon key. The
--   creator check is bypassed and the caller is admitted to a challenge whose
--   creator never approved them, defeating the approval gate.
--
--   Fixed below with an explicit NULL guard and IS DISTINCT FROM, so a NULL
--   auth.uid() can never satisfy an equality test. search_path is pinned too.
--
-- GAP 2 -- the anon EXECUTE grant that 20260824000002 believed it had removed.
--
--   That migration ran REVOKE ALL ... FROM PUBLIC before granting to
--   authenticated. But Supabase ships
--       ALTER DEFAULT PRIVILEGES ... GRANT EXECUTE ON FUNCTIONS
--       TO anon, authenticated, service_role;
--   so every new function is created with an EXPLICIT anon grant. Revoking
--   PUBLIC does not touch an explicit grant, and the three join RPCs ended up
--   with anon=X in their ACLs.
--
--   Not exploitable -- each RPC returns early when auth.uid() IS NULL -- but it
--   contradicts the stated intent, and it is exactly the standing grant that
--   turned GAP 1 from a latent logic bug into a reachable one. Revoked below.
-- =============================================================================


-- =============================================================================
-- GAP 1: add_approved_participant
-- -----------------------------------------------------------------------------
-- Body is otherwise unchanged from 20250128000008_fix_access_table_and_backfill.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.add_approved_participant(
    p_challenge_id UUID,
    p_user_id UUID
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid                 UUID := auth.uid();
    v_creator_id          UUID;
    v_join_request_status TEXT;
    v_participant_id      UUID;
BEGIN
    -- Never let an unauthenticated caller reach the creator comparison below.
    IF v_uid IS NULL THEN
        RETURN json_build_object('success', false, 'error', 'Not authenticated');
    END IF;

    SELECT creator_id INTO v_creator_id
    FROM public.challenges
    WHERE id = p_challenge_id;

    IF v_creator_id IS NULL THEN
        RETURN json_build_object('success', false, 'error', 'Challenge not found');
    END IF;

    -- IS DISTINCT FROM, not !=: a NULL on either side must fail closed.
    IF v_creator_id IS DISTINCT FROM v_uid THEN
        RETURN json_build_object('success', false, 'error', 'Only the creator can add participants');
    END IF;

    SELECT status INTO v_join_request_status
    FROM public.challenge_join_requests
    WHERE challenge_id = p_challenge_id
      AND user_id = p_user_id;

    IF v_join_request_status IS NULL THEN
        RETURN json_build_object('success', false, 'error', 'No join request found');
    END IF;

    IF v_join_request_status != 'pending' THEN
        RETURN json_build_object('success', false, 'error', 'Join request must be pending to approve');
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.challenge_participants
        WHERE challenge_id = p_challenge_id AND user_id = p_user_id
    ) THEN
        RETURN json_build_object('success', false, 'error', 'User is already a participant');
    END IF;

    INSERT INTO public.challenge_participants (challenge_id, user_id, status)
    VALUES (p_challenge_id, p_user_id, 'active')
    ON CONFLICT (challenge_id, user_id) DO NOTHING
    RETURNING id INTO v_participant_id;

    IF v_participant_id IS NULL THEN
        RETURN json_build_object('success', false, 'error', 'User is already a participant');
    END IF;

    INSERT INTO public.user_challenge_access (user_id, challenge_id, can_view, can_edit, access_reason)
    VALUES (p_user_id, p_challenge_id, true, false, 'participant')
    ON CONFLICT (user_id, challenge_id)
    DO UPDATE SET can_view = true;

    RETURN json_build_object('success', true, 'participant_id', v_participant_id);
END;
$$;


-- =============================================================================
-- GAP 2: strip the anon (and PUBLIC) EXECUTE grants
-- -----------------------------------------------------------------------------
-- CREATE OR REPLACE preserves existing ACLs, so the revokes must be explicit
-- and must name anon directly. service_role is left as-is.
-- Sole caller of add_approved_participant is approveJoinRequest in
-- app/actions/joinRequests.ts, which uses the authenticated user client.
-- =============================================================================

REVOKE ALL ON FUNCTION public.add_approved_participant(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.add_approved_participant(UUID, UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.add_approved_participant(UUID, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.join_via_invite_link(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.join_via_invite_link(TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.join_via_invite_link(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.join_challenge_with_code(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.join_challenge_with_code(TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.join_challenge_with_code(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.join_public_challenge(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.join_public_challenge(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.join_public_challenge(UUID) TO authenticated;
