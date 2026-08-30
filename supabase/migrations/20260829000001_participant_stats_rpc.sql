-- =============================================================================
-- SINGLE SOURCE OF TRUTH FOR PARTICIPANT STATS
-- =============================================================================
--
-- Before this migration, challenge_participants.total_points was written by
-- four different code paths that disagreed about what counts:
--
--   app/actions/entries.ts          daily + one-time            (no periodic)
--   app/actions/onetimeTasks.ts     daily + one-time + periodic
--   app/actions/periodicTasks.ts    daily + one-time + periodic
--   app/actions/recalculatePoints.ts daily only
--
-- So saving any daily entry silently wiped a participant's weekly/monthly task
-- points from the leaderboard, and "Recalculate points" wiped one-time points
-- too. current_streak / longest_streak were maintained by a separate ad-hoc
-- routine that used the SAVED ENTRY's date as "today" -- deleting an old entry
-- reset a live streak to 0.
--
-- All of those writers were also RLS-bound user-client updates, so when the
-- challenge creator recalculated points, every participant's row except the
-- creator's own matched zero rows and the action reported success anyway.
--
-- refresh_participant_stats() replaces all of them. It recomputes, from the
-- stored rows, the three derived columns on challenge_participants:
--
--   total_points    = SUM(daily points_earned + bonus_points)
--                   + SUM(one-time completions points_earned)
--                   + SUM(periodic completions points_earned)
--   longest_streak  = length of the longest run of consecutive completed days
--   current_streak  = length of the run that ends on p_today or p_today - 1
--                     (a streak stays alive until a full day is missed)
--
-- Callable by the participant themself, by the challenge creator, by the
-- service role, and from the Dashboard SQL editor (session_user = postgres).
-- p_today should be the caller's calendar date in THEIR timezone; it defaults
-- to CURRENT_DATE (UTC on Supabase) when omitted.
--
-- The per-entry points/bonus/is_completed values themselves are still
-- computed in TypeScript (lib/utils/scoring.ts) because they depend on the
-- challenge's metric configuration JSON; this function only aggregates them.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.refresh_participant_stats(
    p_participant_id UUID,
    p_today          DATE DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid          UUID := auth.uid();
    v_role         TEXT := current_setting('request.jwt.claims', true)::json ->> 'role';
    v_today        DATE := COALESCE(p_today, CURRENT_DATE);
    v_user_id      UUID;
    v_challenge_id UUID;
    v_creator_id   UUID;
    v_total        INTEGER;
    v_current      INTEGER;
    v_longest      INTEGER;
BEGIN
    SELECT cp.user_id, cp.challenge_id
      INTO v_user_id, v_challenge_id
      FROM public.challenge_participants cp
     WHERE cp.id = p_participant_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Participant not found' USING ERRCODE = 'P0002';
    END IF;

    SELECT c.creator_id INTO v_creator_id
      FROM public.challenges c
     WHERE c.id = v_challenge_id;

    -- Authorization. Elevated callers: the service role (JWT role claim) and a
    -- direct Dashboard/psql session as postgres (session_user, NOT current_user:
    -- inside a SECURITY DEFINER body current_user is always the owner).
    -- Everyone else must be the participant or the challenge creator, and a
    -- NULL auth.uid() must never satisfy either comparison.
    IF v_role IS DISTINCT FROM 'service_role' AND session_user <> 'postgres' THEN
        IF v_uid IS NULL
           OR (v_uid IS DISTINCT FROM v_user_id AND v_uid IS DISTINCT FROM v_creator_id) THEN
            RAISE EXCEPTION 'Not authorized to refresh stats for this participant'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    -- Points: every source, every time.
    SELECT COALESCE(SUM(de.points_earned), 0) + COALESCE(SUM(de.bonus_points), 0)
      INTO v_total
      FROM public.daily_entries de
     WHERE de.participant_id = p_participant_id;

    v_total := v_total
        + (SELECT COALESCE(SUM(o.points_earned), 0)
             FROM public.onetime_task_completions o
            WHERE o.participant_id = p_participant_id)
        + (SELECT COALESCE(SUM(pc.points_earned), 0)
             FROM public.periodic_task_completions pc
            WHERE pc.participant_id = p_participant_id);

    -- Streaks: group consecutive completed dates into runs with the classic
    -- date - row_number() trick, then read the longest run and the live run.
    WITH completed AS (
        SELECT DISTINCT de.entry_date
          FROM public.daily_entries de
         WHERE de.participant_id = p_participant_id
           AND de.is_completed = true
    ),
    grouped AS (
        SELECT entry_date,
               entry_date - (ROW_NUMBER() OVER (ORDER BY entry_date))::INTEGER AS grp
          FROM completed
    ),
    runs AS (
        SELECT MAX(entry_date)  AS run_end,
               COUNT(*)::INTEGER AS len
          FROM grouped
         GROUP BY grp
    )
    SELECT COALESCE(MAX(len), 0),
           COALESCE(MAX(len) FILTER (WHERE run_end >= v_today - 1), 0)
      INTO v_longest, v_current
      FROM runs;

    UPDATE public.challenge_participants
       SET total_points   = v_total,
           current_streak = v_current,
           longest_streak = v_longest
     WHERE id = p_participant_id;

    RETURN json_build_object(
        'success',        true,
        'total_points',   v_total,
        'current_streak', v_current,
        'longest_streak', v_longest
    );
END;
$$;

-- Supabase's default privileges grant EXECUTE to anon on every new function;
-- revoke it by name (REVOKE FROM PUBLIC does not remove an explicit grant).
REVOKE ALL ON FUNCTION public.refresh_participant_stats(UUID, DATE) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.refresh_participant_stats(UUID, DATE) FROM anon;
GRANT EXECUTE ON FUNCTION public.refresh_participant_stats(UUID, DATE) TO authenticated, service_role;

COMMENT ON FUNCTION public.refresh_participant_stats IS
'Recomputes total_points, current_streak and longest_streak for one participant from stored entries and completions. The only sanctioned writer of those columns.';


-- =============================================================================
-- ONE-TIME BACKFILL
-- -----------------------------------------------------------------------------
-- Every participant's total_points is currently whichever writer ran last,
-- so recompute them all once now. This corrects the totals immediately; it
-- does NOT touch per-entry points/bonus/is_completed (that is the creator-
-- triggered "Recalculate points" action, which now also re-derives
-- is_completed and streak bonuses from history).
-- =============================================================================

DO $$
DECLARE
    r        RECORD;
    v_count  INTEGER := 0;
BEGIN
    FOR r IN SELECT id FROM public.challenge_participants LOOP
        PERFORM public.refresh_participant_stats(r.id);
        v_count := v_count + 1;
    END LOOP;
    RAISE NOTICE 'refresh_participant_stats: backfilled % participant row(s)', v_count;
END
$$;


-- =============================================================================
-- VERIFICATION
-- -----------------------------------------------------------------------------
-- -- (a) ACL has no anon:
-- SELECT proname, proacl FROM pg_proc WHERE proname = 'refresh_participant_stats';
--
-- -- (b) Totals now agree with the three sources for every participant:
-- SELECT cp.id, cp.total_points,
--        COALESCE((SELECT SUM(points_earned + bonus_points) FROM daily_entries WHERE participant_id = cp.id), 0)
--      + COALESCE((SELECT SUM(points_earned) FROM onetime_task_completions WHERE participant_id = cp.id), 0)
--      + COALESCE((SELECT SUM(points_earned) FROM periodic_task_completions WHERE participant_id = cp.id), 0) AS expected
--   FROM challenge_participants cp
--  WHERE cp.total_points <> (that expression);   -- expect zero rows
-- =============================================================================
