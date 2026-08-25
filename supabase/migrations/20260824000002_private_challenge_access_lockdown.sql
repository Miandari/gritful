-- =============================================================================
-- PRIVATE CHALLENGE ACCESS LOCKDOWN
-- =============================================================================
--
-- Closes three live access-control holes recorded in
-- 20260824000001_record_production_rls_drift.sql, and replaces the RLS-scoped
-- join paths that depended on them with SECURITY DEFINER RPCs.
--
-- The holes, in the order they chain together:
--
--   1. challenge_invite_links SELECT was granted to the `anon` role with no
--      token predicate, so anyone holding the public anon key could list every
--      active invite token in the system.
--   2. "Users can view challenges by invite code" granted every authenticated
--      user SELECT on every challenge carrying a non-empty invite_code -- which
--      is every private challenge -- including the invite_code column itself.
--   3. participants_insert_v2 had WITH CHECK (user_id = auth.uid()) and no
--      challenge predicate. Being PERMISSIVE, it was OR'd with (and therefore
--      overrode) "Users can join accessible challenges", letting any
--      authenticated user insert themselves into any challenge. The
--      maintain_participant_access trigger then granted them
--      user_challenge_access.can_view, unlocking the challenge, its participant
--      list and every participant's daily_entries.
--
--   3b. participants_update_v2 is the same hole by another route: its
--      WITH CHECK constrained only user_id, so a participant could repoint
--      their own row's challenge_id at any challenge and let the trigger grant
--      access. Closing the INSERT without closing this would accomplish nothing.
--
-- 2 and 3 are load-bearing for the existing join flows, so they cannot simply
-- be dropped -- the join paths move onto RPCs in the same migration.
--
-- Ordering note: policies are dropped AFTER the RPCs are created, so there is
-- no window in which a join path has neither a policy nor a function.
--
-- Timezone note: the "challenge has ended" guard compares against CURRENT_DATE,
-- which on Supabase is the UTC date. A challenge is joinable through its final
-- day inclusive.
-- =============================================================================


-- =============================================================================
-- RPC: join_via_invite_link(token)
-- -----------------------------------------------------------------------------
-- Replaces the client-side sequence in app/actions/inviteLinks.ts, which read
-- the link, inserted the participant, wrote the audit row and incremented the
-- use count as four separate best-effort calls. All of it is now one
-- transaction. Never takes a user id -- it always acts as auth.uid().
-- =============================================================================

CREATE OR REPLACE FUNCTION public.join_via_invite_link(p_token TEXT)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid            UUID := auth.uid();
    v_link           public.challenge_invite_links%ROWTYPE;
    v_challenge      public.challenges%ROWTYPE;
    v_request_status TEXT;
    v_participant_id UUID;
BEGIN
    IF v_uid IS NULL THEN
        RETURN json_build_object('success', false,
                                 'error', 'You must be logged in to join a challenge');
    END IF;

    SELECT * INTO v_link
    FROM public.challenge_invite_links
    WHERE token = p_token
      AND is_active = true;

    IF NOT FOUND THEN
        RETURN json_build_object('success', false,
                                 'error', 'Invalid or expired invite link');
    END IF;

    IF v_link.expires_at IS NOT NULL AND v_link.expires_at < now() THEN
        INSERT INTO public.invite_link_uses (invite_link_id, user_id, result)
        VALUES (v_link.id, v_uid, 'expired')
        ON CONFLICT (invite_link_id, user_id)
        DO UPDATE SET result = 'expired', used_at = now();

        RETURN json_build_object('success', false,
                                 'error', 'This invite link has expired');
    END IF;

    IF v_link.max_uses IS NOT NULL AND v_link.use_count >= v_link.max_uses THEN
        INSERT INTO public.invite_link_uses (invite_link_id, user_id, result)
        VALUES (v_link.id, v_uid, 'max_uses_reached')
        ON CONFLICT (invite_link_id, user_id)
        DO UPDATE SET result = 'max_uses_reached', used_at = now();

        RETURN json_build_object('success', false,
                                 'error', 'This invite link has reached its maximum uses');
    END IF;

    SELECT * INTO v_challenge
    FROM public.challenges
    WHERE id = v_link.challenge_id;

    IF NOT FOUND THEN
        RETURN json_build_object('success', false, 'error', 'Challenge not found');
    END IF;

    IF v_challenge.ends_at IS NOT NULL AND v_challenge.ends_at < CURRENT_DATE THEN
        INSERT INTO public.invite_link_uses (invite_link_id, user_id, result)
        VALUES (v_link.id, v_uid, 'challenge_ended')
        ON CONFLICT (invite_link_id, user_id)
        DO UPDATE SET result = 'challenge_ended', used_at = now();

        RETURN json_build_object('success', false,
                                 'error', 'This challenge has already ended',
                                 'challenge_ended', true);
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.challenge_participants
        WHERE challenge_id = v_link.challenge_id AND user_id = v_uid
    ) THEN
        INSERT INTO public.invite_link_uses (invite_link_id, user_id, result)
        VALUES (v_link.id, v_uid, 'already_member')
        ON CONFLICT (invite_link_id, user_id)
        DO UPDATE SET result = 'already_member', used_at = now();

        RETURN json_build_object('success', false,
                                 'error', 'You are already a member of this challenge',
                                 'challenge_id', v_link.challenge_id,
                                 'already_member', true);
    END IF;

    SELECT status INTO v_request_status
    FROM public.challenge_join_requests
    WHERE challenge_id = v_link.challenge_id AND user_id = v_uid;

    IF v_request_status = 'pending' THEN
        RETURN json_build_object('success', false,
                                 'error', 'You already have a pending join request for this challenge',
                                 'has_pending_request', true);
    END IF;

    IF v_link.auto_admit THEN
        -- DO NOTHING rather than raising 23505 if a concurrent call won the
        -- race; a NULL participant id below means they are already in.
        INSERT INTO public.challenge_participants (challenge_id, user_id, status, joined_at)
        VALUES (v_link.challenge_id, v_uid, 'active', now())
        ON CONFLICT (challenge_id, user_id) DO NOTHING
        RETURNING id INTO v_participant_id;

        IF v_participant_id IS NULL THEN
            RETURN json_build_object('success', false,
                                     'error', 'You are already a member of this challenge',
                                     'challenge_id', v_link.challenge_id,
                                     'already_member', true);
        END IF;

        -- Belt and braces: the maintain_participant_access trigger writes this
        -- too, mirroring what add_approved_participant does.
        INSERT INTO public.user_challenge_access (user_id, challenge_id, can_view, can_edit, access_reason)
        VALUES (v_uid, v_link.challenge_id, true, false, 'participant')
        ON CONFLICT (user_id, challenge_id)
        DO UPDATE SET can_view = true;

        INSERT INTO public.invite_link_uses (invite_link_id, user_id, result)
        VALUES (v_link.id, v_uid, 'joined')
        ON CONFLICT (invite_link_id, user_id)
        DO UPDATE SET result = 'joined', used_at = now();

        UPDATE public.challenge_invite_links
        SET use_count = COALESCE(use_count, 0) + 1,
            updated_at = now()
        WHERE id = v_link.id;

        RETURN json_build_object('success', true,
                                 'result', 'joined',
                                 'challenge_id', v_link.challenge_id,
                                 'participant_id', v_participant_id);
    END IF;

    -- Approval required. A non-pending request already exists means the creator
    -- has already ruled on it; do not silently reopen a rejected request.
    IF v_request_status IS NOT NULL THEN
        RETURN json_build_object('success', false,
                                 'error', 'You have already requested to join this challenge');
    END IF;

    INSERT INTO public.challenge_join_requests (challenge_id, user_id, status)
    VALUES (v_link.challenge_id, v_uid, 'pending')
    ON CONFLICT (challenge_id, user_id) DO NOTHING;

    INSERT INTO public.invite_link_uses (invite_link_id, user_id, result)
    VALUES (v_link.id, v_uid, 'request_created')
    ON CONFLICT (invite_link_id, user_id)
    DO UPDATE SET result = 'request_created', used_at = now();

    UPDATE public.challenge_invite_links
    SET use_count = COALESCE(use_count, 0) + 1,
        updated_at = now()
    WHERE id = v_link.id;

    RETURN json_build_object('success', true,
                             'result', 'request_created',
                             'challenge_id', v_link.challenge_id);
END;
$$;


-- =============================================================================
-- RPC: join_challenge_with_code(invite_code)
-- -----------------------------------------------------------------------------
-- Replaces the invite_code lookup that app/actions/challenges.ts performed
-- through the user client, which only worked because of the
-- "Users can view challenges by invite code" leak. Knowledge of the code is now
-- the authorization, instead of a policy that showed every code to everyone.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.join_challenge_with_code(p_invite_code TEXT)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid            UUID := auth.uid();
    v_challenge      public.challenges%ROWTYPE;
    v_participant_id UUID;
BEGIN
    IF v_uid IS NULL THEN
        RETURN json_build_object('success', false,
                                 'error', 'You must be logged in to join a challenge');
    END IF;

    IF p_invite_code IS NULL OR btrim(p_invite_code) = '' THEN
        RETURN json_build_object('success', false, 'error', 'Invalid invite code');
    END IF;

    SELECT * INTO v_challenge
    FROM public.challenges
    WHERE invite_code IS NOT NULL
      AND invite_code <> ''
      AND upper(invite_code) = upper(btrim(p_invite_code))
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN json_build_object('success', false, 'error', 'Invalid invite code');
    END IF;

    IF v_challenge.ends_at IS NOT NULL AND v_challenge.ends_at < CURRENT_DATE THEN
        RETURN json_build_object('success', false,
                                 'error', 'This challenge has already ended',
                                 'challenge_ended', true);
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.challenge_participants
        WHERE challenge_id = v_challenge.id AND user_id = v_uid
    ) THEN
        RETURN json_build_object('success', false,
                                 'error', 'You have already joined this challenge',
                                 'challenge_id', v_challenge.id,
                                 'already_member', true);
    END IF;

    INSERT INTO public.challenge_participants (challenge_id, user_id, status, joined_at)
    VALUES (v_challenge.id, v_uid, 'active', now())
    ON CONFLICT (challenge_id, user_id) DO NOTHING
    RETURNING id INTO v_participant_id;

    IF v_participant_id IS NULL THEN
        RETURN json_build_object('success', false,
                                 'error', 'You have already joined this challenge',
                                 'challenge_id', v_challenge.id,
                                 'already_member', true);
    END IF;

    INSERT INTO public.user_challenge_access (user_id, challenge_id, can_view, can_edit, access_reason)
    VALUES (v_uid, v_challenge.id, true, false, 'participant')
    ON CONFLICT (user_id, challenge_id)
    DO UPDATE SET can_view = true;

    -- Preserves the prior behaviour: joining by code settles a pending request.
    UPDATE public.challenge_join_requests
    SET status = 'approved',
        reviewed_at = now()
    WHERE challenge_id = v_challenge.id
      AND user_id = v_uid
      AND status = 'pending';

    RETURN json_build_object('success', true,
                             'challenge_id', v_challenge.id,
                             'participant_id', v_participant_id);
END;
$$;


-- =============================================================================
-- RPC: join_public_challenge(challenge_id)
-- -----------------------------------------------------------------------------
-- The third copy of the same insert, from the discover/browse join button. It
-- reproduces exactly the authorization that "Users can join accessible
-- challenges" expressed -- public, or the caller already holds view access --
-- so that all three join paths share one implementation and one ended-challenge
-- rule. It must never admit a caller to a private challenge they cannot
-- already see; an invite link or invite code is the only way in.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.join_public_challenge(p_challenge_id UUID)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid            UUID := auth.uid();
    v_challenge      public.challenges%ROWTYPE;
    v_participant_id UUID;
BEGIN
    IF v_uid IS NULL THEN
        RETURN json_build_object('success', false,
                                 'error', 'You must be logged in to join a challenge');
    END IF;

    SELECT * INTO v_challenge
    FROM public.challenges
    WHERE id = p_challenge_id;

    IF NOT FOUND THEN
        RETURN json_build_object('success', false, 'error', 'Challenge not found');
    END IF;

    -- COALESCE matters: is_public is nullable. Without it, a NULL is_public
    -- makes `NOT is_public AND ...` evaluate to NULL, the IF is not taken, and
    -- the private-challenge rejection below is skipped entirely. Treat an
    -- unset flag as private, which is also how the RLS policies read it
    -- (`is_public = true` excludes NULL).
    IF COALESCE(v_challenge.is_public, false) = false AND NOT EXISTS (
        SELECT 1 FROM public.user_challenge_access
        WHERE user_id = v_uid
          AND challenge_id = p_challenge_id
          AND can_view = true
    ) THEN
        RETURN json_build_object('success', false,
                                 'error', 'This challenge is private. You need an invite link to join.');
    END IF;

    IF v_challenge.ends_at IS NOT NULL AND v_challenge.ends_at < CURRENT_DATE THEN
        RETURN json_build_object('success', false,
                                 'error', 'This challenge has already ended',
                                 'challenge_ended', true);
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.challenge_participants
        WHERE challenge_id = p_challenge_id AND user_id = v_uid
    ) THEN
        RETURN json_build_object('success', false,
                                 'error', 'You have already joined this challenge',
                                 'challenge_id', p_challenge_id,
                                 'already_member', true);
    END IF;

    INSERT INTO public.challenge_participants (challenge_id, user_id, status, joined_at)
    VALUES (p_challenge_id, v_uid, 'active', now())
    ON CONFLICT (challenge_id, user_id) DO NOTHING
    RETURNING id INTO v_participant_id;

    IF v_participant_id IS NULL THEN
        RETURN json_build_object('success', false,
                                 'error', 'You have already joined this challenge',
                                 'challenge_id', p_challenge_id,
                                 'already_member', true);
    END IF;

    INSERT INTO public.user_challenge_access (user_id, challenge_id, can_view, can_edit, access_reason)
    VALUES (v_uid, p_challenge_id, true, false, 'participant')
    ON CONFLICT (user_id, challenge_id)
    DO UPDATE SET can_view = true;

    RETURN json_build_object('success', true,
                             'challenge_id', p_challenge_id,
                             'participant_id', v_participant_id);
END;
$$;


-- =============================================================================
-- EXECUTE GRANTS
-- -----------------------------------------------------------------------------
-- PostgreSQL grants EXECUTE to PUBLIC by default, which would expose these to
-- the anon role. Each function already refuses a NULL auth.uid(), but revoke
-- anyway and grant only to authenticated.
-- =============================================================================

REVOKE ALL ON FUNCTION public.join_via_invite_link(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.join_challenge_with_code(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.join_public_challenge(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.join_via_invite_link(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_challenge_with_code(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_public_challenge(UUID) TO authenticated;


-- =============================================================================
-- CLOSE HOLE 3: unrestricted self-insert into any challenge
-- -----------------------------------------------------------------------------
-- "Users can join accessible challenges" remains and still covers the two
-- legitimate direct paths: joining a public challenge, and a creator admitting
-- a user whose join request is approved. Everything else goes through the RPCs
-- above, which are SECURITY DEFINER and so are unaffected by this policy.
-- =============================================================================

DROP POLICY IF EXISTS "participants_insert_v2" ON public.challenge_participants;


-- =============================================================================
-- CLOSE HOLE 3b: repointing your own participant row at another challenge
-- -----------------------------------------------------------------------------
-- Adds a challenge_id predicate to the WITH CHECK. A normal update to your own
-- row still passes, because being a participant implies an access row for that
-- challenge. Moving the row to a challenge you cannot see now fails.
-- =============================================================================

DROP POLICY IF EXISTS "participants_update_v2" ON public.challenge_participants;
CREATE POLICY "participants_update_v2"
ON public.challenge_participants FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (
    user_id = auth.uid()
    AND challenge_id IN (
        SELECT challenge_id FROM public.user_challenge_access
        WHERE user_id = auth.uid() AND can_view = true
    )
);


-- =============================================================================
-- CLOSE HOLE 2: every private challenge readable by every authenticated user
-- -----------------------------------------------------------------------------
-- challenges_select_v2 remains and grants exactly the right thing: public
-- challenges, your own, and any you hold access to.
--
-- VISIBLE PRODUCT CHANGE: /challenges/browse and the dashboard Discover widget
-- query challenges with no is_public filter and rely on RLS to decide. They
-- have therefore been listing every private challenge -- name, description and
-- invite_code, via select('*') -- to every logged-in user. After this migration
-- they show public challenges plus the caller's own. That is the intent.
-- =============================================================================

DROP POLICY IF EXISTS "Users can view challenges by invite code" ON public.challenges;


-- =============================================================================
-- CLOSE HOLE 1: bulk enumeration of active invite tokens
-- -----------------------------------------------------------------------------
-- Scoped to people who can already see the challenge, which keeps the two
-- legitimate readers working:
--   getInviteLink  (app/actions/inviteLinks.ts) -- creator reads their own link
--   getShareUrl    (app/actions/challengeShare.ts) -- NON-creator participants
--                  also read the link, so this cannot be creator-only.
-- Lookup by token for the join flow no longer reads this table through the user
-- client at all: getInviteLinkByToken uses the service role, and the join goes
-- through join_via_invite_link above.
-- =============================================================================

DROP POLICY IF EXISTS "Anyone can view active invite links by token" ON public.challenge_invite_links;

CREATE POLICY "Members can view invite links for their challenges"
ON public.challenge_invite_links FOR SELECT
TO authenticated
USING (
    public.user_is_challenge_creator(challenge_id)
    OR EXISTS (
        SELECT 1 FROM public.user_challenge_access uca
        WHERE uca.challenge_id = challenge_invite_links.challenge_id
          AND uca.user_id = auth.uid()
          AND uca.can_view = true
    )
);
