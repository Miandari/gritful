-- =============================================================================
-- RECORD OF PRODUCTION RLS STATE (drift capture)
-- Captured: 2026-08-24 from project nwkwjcsezizdakpzmhlx via pg_policies
-- =============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- Migrations in this repo are applied through the Supabase Dashboard, not the
-- CLI. Over time, policies were created/replaced directly in the SQL Editor and
-- never written back to a migration file. The result: the migration history in
-- this folder describes a DIFFERENT security posture than the live database.
--
-- This file records what production ACTUALLY contains, so the repo stops lying.
-- Every statement below is already true in production -- running it changes
-- nothing there. It exists so that a fresh environment built from these
-- migrations matches production, and so the follow-up lockdown migration can be
-- reviewed as a real diff.
--
-- !! THREE OF THE POLICIES RECORDED HERE ARE INSECURE. !!
-- They are marked "INSECURE" inline. They are recorded, not endorsed. See the
-- follow-up lockdown migration, which drops them.
--
-- Note: PostgreSQL combines multiple PERMISSIVE policies for the same command
-- with OR. Every policy on these tables is PERMISSIVE, so the most permissive
-- policy wins -- a later "tight" policy does not constrain an earlier loose one.
-- =============================================================================


-- =============================================================================
-- ACCESS-MAINTENANCE FUNCTION AND TRIGGERS
-- -----------------------------------------------------------------------------
-- 20250127000002 defines maintain_challenge_access() with triggers named
-- maintain_access_on_challenge_insert / maintain_access_on_participant_insert /
-- maintain_access_on_participant_delete.
--
-- NONE of those exist in production. Production instead uses
-- refresh_user_challenge_access() behind two triggers, recorded below.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.refresh_user_challenge_access()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
BEGIN
    IF TG_TABLE_NAME = 'challenges' THEN
        DELETE FROM public.user_challenge_access WHERE challenge_id = COALESCE(NEW.id, OLD.id);

        IF TG_OP != 'DELETE' AND NEW IS NOT NULL THEN
            INSERT INTO public.user_challenge_access (user_id, challenge_id, can_view, can_edit, access_reason)
            VALUES (NEW.creator_id, NEW.id, true, true, 'creator')
            ON CONFLICT (user_id, challenge_id) DO UPDATE
            SET can_view = true, can_edit = true, access_reason = 'creator';

            IF NEW.is_public THEN
                NULL;
            END IF;
        END IF;
    ELSIF TG_TABLE_NAME = 'challenge_participants' THEN
        IF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
            INSERT INTO public.user_challenge_access (user_id, challenge_id, can_view, can_edit, access_reason)
            VALUES (NEW.user_id, NEW.challenge_id, true, false, 'participant')
            ON CONFLICT (user_id, challenge_id) DO UPDATE
            SET can_view = true, access_reason = CASE
                WHEN public.user_challenge_access.access_reason = 'creator' THEN 'creator'
                ELSE 'participant'
            END;
        ELSIF TG_OP = 'DELETE' THEN
            DELETE FROM public.user_challenge_access
            WHERE user_id = OLD.user_id
            AND challenge_id = OLD.challenge_id
            AND access_reason = 'participant';
        END IF;
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$function$;

DROP TRIGGER IF EXISTS maintain_challenge_access ON public.challenges;
CREATE TRIGGER maintain_challenge_access
    AFTER INSERT OR DELETE OR UPDATE ON public.challenges
    FOR EACH ROW EXECUTE FUNCTION public.refresh_user_challenge_access();

DROP TRIGGER IF EXISTS maintain_participant_access ON public.challenge_participants;
CREATE TRIGGER maintain_participant_access
    AFTER INSERT OR DELETE OR UPDATE ON public.challenge_participants
    FOR EACH ROW EXECUTE FUNCTION public.refresh_user_challenge_access();

-- Superseded trigger/function names from 20250127000002, absent in production:
DROP TRIGGER IF EXISTS maintain_access_on_challenge_insert ON public.challenges;
DROP TRIGGER IF EXISTS maintain_access_on_participant_insert ON public.challenge_participants;
DROP TRIGGER IF EXISTS maintain_access_on_participant_delete ON public.challenge_participants;


-- =============================================================================
-- CHALLENGES
-- -----------------------------------------------------------------------------
-- The four named policies from 20250127000002 were replaced by "_v2" policies.
-- =============================================================================

DROP POLICY IF EXISTS "Users can view accessible challenges" ON public.challenges;
DROP POLICY IF EXISTS "Authenticated users can create challenges" ON public.challenges;
DROP POLICY IF EXISTS "Creators can update their challenges" ON public.challenges;
DROP POLICY IF EXISTS "Creators can delete their challenges" ON public.challenges;

DROP POLICY IF EXISTS "challenges_select_v2" ON public.challenges;
CREATE POLICY "challenges_select_v2"
ON public.challenges FOR SELECT
TO authenticated
USING (
    is_public = true
    OR creator_id = auth.uid()
    OR EXISTS (
        SELECT 1 FROM public.user_challenge_access uca
        WHERE uca.challenge_id = challenges.id
          AND uca.user_id = auth.uid()
          AND uca.can_view = true
    )
);

DROP POLICY IF EXISTS "challenges_insert_v2" ON public.challenges;
CREATE POLICY "challenges_insert_v2"
ON public.challenges FOR INSERT
TO authenticated
WITH CHECK (creator_id = auth.uid());

DROP POLICY IF EXISTS "challenges_update_v2" ON public.challenges;
CREATE POLICY "challenges_update_v2"
ON public.challenges FOR UPDATE
TO authenticated
USING (creator_id = auth.uid())
WITH CHECK (creator_id = auth.uid());

DROP POLICY IF EXISTS "challenges_delete_v2" ON public.challenges;
CREATE POLICY "challenges_delete_v2"
ON public.challenges FOR DELETE
TO authenticated
USING (creator_id = auth.uid());

-- INSECURE (recorded, not endorsed).
-- Every challenge row is created with a non-empty invite_code, so this grants
-- every authenticated user SELECT on EVERY challenge -- including all private
-- ones, and including their invite_code column. It is OR'd with
-- challenges_select_v2 above, so it fully overrides that policy's restrictions.
-- Currently load-bearing: joinChallengeWithCode (app/actions/challenges.ts)
-- looks a challenge up by invite_code using the RLS-scoped user client, and
-- depends on this policy to do so.
DROP POLICY IF EXISTS "Users can view challenges by invite code" ON public.challenges;
CREATE POLICY "Users can view challenges by invite code"
ON public.challenges FOR SELECT
TO authenticated
USING (
    invite_code IS NOT NULL
    AND invite_code <> ''
);


-- =============================================================================
-- CHALLENGE PARTICIPANTS
-- =============================================================================

DROP POLICY IF EXISTS "Users can update own participation" ON public.challenge_participants;
DROP POLICY IF EXISTS "Users can leave challenges" ON public.challenge_participants;
-- Created by 20250128000007, never applied to production:
DROP POLICY IF EXISTS "Users can view participants of accessible challenges" ON public.challenge_participants;

DROP POLICY IF EXISTS "Users can view participants of public or accessible challenges" ON public.challenge_participants;
CREATE POLICY "Users can view participants of public or accessible challenges"
ON public.challenge_participants FOR SELECT
TO authenticated
USING (
    challenge_id IN (SELECT id FROM public.challenges WHERE is_public = true)
    OR challenge_id IN (
        SELECT challenge_id FROM public.user_challenge_access
        WHERE user_id = auth.uid() AND can_view = true
    )
);

DROP POLICY IF EXISTS "participants_select_v2" ON public.challenge_participants;
CREATE POLICY "participants_select_v2"
ON public.challenge_participants FOR SELECT
TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "participants_update_v2" ON public.challenge_participants;
CREATE POLICY "participants_update_v2"
ON public.challenge_participants FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "participants_delete_v2" ON public.challenge_participants;
CREATE POLICY "participants_delete_v2"
ON public.challenge_participants FOR DELETE
TO authenticated
USING (user_id = auth.uid());

-- Production version carries an extra branch not present in 20250127000002:
-- a creator may insert a participant whose join request is already 'approved'.
DROP POLICY IF EXISTS "Users can join accessible challenges" ON public.challenge_participants;
CREATE POLICY "Users can join accessible challenges"
ON public.challenge_participants FOR INSERT
TO authenticated
WITH CHECK (
    (
        user_id = auth.uid()
        AND (
            challenge_id IN (SELECT id FROM public.challenges WHERE is_public = true)
            OR challenge_id IN (
                SELECT challenge_id FROM public.user_challenge_access
                WHERE user_id = auth.uid() AND can_view = true
            )
        )
    )
    OR (
        challenge_id IN (SELECT id FROM public.challenges WHERE creator_id = auth.uid())
        AND user_id IN (
            SELECT user_id FROM public.challenge_join_requests
            WHERE challenge_id = challenge_participants.challenge_id
              AND status = 'approved'
        )
    )
);

-- INSECURE (recorded, not endorsed).
-- There is NO challenge predicate here. Because it is PERMISSIVE it is OR'd
-- with "Users can join accessible challenges" above, which it therefore fully
-- overrides: any authenticated user may insert themselves into ANY challenge,
-- public or private, invited or not. The maintain_participant_access trigger
-- then writes user_challenge_access.can_view = true for them, which unlocks the
-- challenge row, its participant list, and every participant's daily_entries.
DROP POLICY IF EXISTS "participants_insert_v2" ON public.challenge_participants;
CREATE POLICY "participants_insert_v2"
ON public.challenge_participants FOR INSERT
TO authenticated
WITH CHECK (user_id = auth.uid());


-- =============================================================================
-- CHALLENGE INVITE LINKS
-- =============================================================================

-- INSECURE (recorded, not endorsed).
-- 20250201000001 declares this policy as TO authenticated. Production has it as
-- TO anon, authenticated. Supabase grants SELECT on this table to anon by
-- default, so with only the public anon key -- which is baked into the client
-- bundle -- an unauthenticated caller can list EVERY active invite token in the
-- system. There is no token predicate, so this is bulk enumeration, not a
-- token-guarded lookup.
DROP POLICY IF EXISTS "Anyone can view active invite links by token" ON public.challenge_invite_links;
CREATE POLICY "Anyone can view active invite links by token"
ON public.challenge_invite_links FOR SELECT
TO anon, authenticated
USING (is_active = true);


-- =============================================================================
-- ALSO OBSERVED (non-security drift, recorded for completeness, not replayed)
-- -----------------------------------------------------------------------------
-- daily_entries policy names in production differ from 20250127000002:
--   file "Users can create their own entries"        -> prod "Users can insert their own entries"
--   file "Users can update own unlocked entries"     -> prod "Users can update their own unlocked entries"
--   file "Users can delete own unlocked entries"     -> prod "Users can delete their own unlocked entries"
-- Production additionally has "Users can view their own entries"
--   (SELECT, authenticated, USING participant_id IN own participations).
-- Predicates are otherwise equivalent to the migration files.
-- =============================================================================
