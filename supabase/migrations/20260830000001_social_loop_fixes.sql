-- =============================================================================
-- SOCIAL LOOP FIXES
-- =============================================================================
--
-- Fixes the broken plumbing behind the feed, unread badges and notifications
-- found in the 2026-08-24 review:
--
--   1. Unread badges counted the user's OWN actions: logging your entry lit
--      the Feed badge, posting an update lit your own Updates badge. All four
--      unread functions now exclude the acting user.
--
--   2. The entry->feed trigger snapshotted challenge_participants.current_streak
--      BEFORE the save path refreshed it, so feed cards announced yesterday's
--      streak. The trigger now derives the streak from daily_entries itself.
--
--   3. Feed rows outlived their entries (delete an entry, the "completed their
--      daily entry" card stayed) and re-completing a day created duplicates.
--      Orphans and duplicates are cleaned up, a partial unique index prevents
--      new duplicates, an AFTER DELETE trigger removes the card with the
--      entry, and un-completing a day (possible since partial submissions
--      became honest) removes its card too.
--
--   4. New notification types for reactions and comments, so friends'
--      encouragement can finally reach the entry owner.
--
--   5. The notifications INSERT policy was WITH CHECK (true) for authenticated
--      -- any user could insert arbitrary notifications for any user. Both
--      notification triggers are SECURITY DEFINER and app-side producers use
--      the service role, so the client-role policy is dropped (same discovery
--      pattern as the email lockdown; drift-proof, service_role untouched).
-- =============================================================================


-- =============================================================================
-- 1. Unread counts exclude the acting user
-- =============================================================================

CREATE OR REPLACE FUNCTION get_unread_activity_count(p_challenge_id UUID, p_user_id UUID)
RETURNS INTEGER AS $$
  SELECT COUNT(*)::INTEGER
  FROM challenge_activity_feed af
  JOIN challenge_participants cp ON cp.challenge_id = af.challenge_id
  WHERE af.challenge_id = p_challenge_id
    AND cp.user_id = p_user_id
    AND af.user_id <> p_user_id
    AND af.created_at > COALESCE(cp.last_activity_read_at, '1970-01-01'::TIMESTAMP);
$$ LANGUAGE SQL STABLE;

CREATE OR REPLACE FUNCTION get_total_unread_activities(p_user_id UUID)
RETURNS INTEGER AS $$
  SELECT COUNT(*)::INTEGER
  FROM challenge_activity_feed af
  JOIN challenge_participants cp ON cp.challenge_id = af.challenge_id
  WHERE cp.user_id = p_user_id
    AND af.user_id <> p_user_id
    AND af.created_at > COALESCE(cp.last_activity_read_at, '1970-01-01'::TIMESTAMP);
$$ LANGUAGE SQL STABLE;

CREATE OR REPLACE FUNCTION get_unread_message_count(p_challenge_id UUID, p_user_id UUID)
RETURNS INTEGER AS $$
DECLARE
  last_read TIMESTAMP WITH TIME ZONE;
  unread_count INTEGER;
BEGIN
  SELECT last_message_read_at INTO last_read
  FROM challenge_participants
  WHERE challenge_id = p_challenge_id
    AND user_id = p_user_id;

  IF last_read IS NULL THEN
    RETURN 0;
  END IF;

  SELECT COUNT(*) INTO unread_count
  FROM challenge_messages
  WHERE challenge_id = p_challenge_id
    AND sender_id <> p_user_id
    AND created_at > last_read;

  RETURN unread_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION get_total_unread_updates(p_user_id UUID)
RETURNS INTEGER AS $$
DECLARE
  total_unread INTEGER := 0;
  participant_record RECORD;
BEGIN
  FOR participant_record IN
    SELECT challenge_id, last_message_read_at
    FROM challenge_participants
    WHERE user_id = p_user_id
      AND status = 'active'
  LOOP
    SELECT total_unread + COUNT(*) INTO total_unread
    FROM challenge_messages
    WHERE challenge_id = participant_record.challenge_id
      AND sender_id <> p_user_id
      AND created_at > participant_record.last_message_read_at;
  END LOOP;

  RETURN total_unread;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- =============================================================================
-- 2 + 3. Feed hygiene: clean up, then keep it clean
-- =============================================================================

-- Orphaned entry cards (their daily_entries row is gone)
DELETE FROM challenge_activity_feed af
WHERE af.reference_type = 'daily_entry'
  AND af.reference_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM daily_entries de WHERE de.id = af.reference_id);

-- Cards for entries that are no longer completed (partial-submission honesty)
DELETE FROM challenge_activity_feed af
USING daily_entries de
WHERE af.reference_type = 'daily_entry'
  AND af.reference_id = de.id
  AND de.is_completed = false;

-- Duplicate cards for the same entry: keep the oldest
DELETE FROM challenge_activity_feed af
USING challenge_activity_feed dup
WHERE af.reference_type = 'daily_entry'
  AND dup.reference_type = 'daily_entry'
  AND af.reference_id = dup.reference_id
  AND af.reference_id IS NOT NULL
  AND af.id <> dup.id
  AND (af.created_at > dup.created_at
       OR (af.created_at = dup.created_at AND af.id > dup.id));

-- One card per referenced record, enforced
CREATE UNIQUE INDEX IF NOT EXISTS uniq_activity_feed_reference
  ON challenge_activity_feed(reference_type, reference_id)
  WHERE reference_id IS NOT NULL;

-- Rewritten trigger: correct streak, upsert instead of duplicate, and removal
-- when a day stops being completed.
CREATE OR REPLACE FUNCTION log_entry_to_feed()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_streak INTEGER;
BEGIN
  IF NEW.is_completed = true THEN
    -- Streak as of this entry's date, derived from the entries themselves
    -- (the participant row's counter is refreshed AFTER this trigger fires).
    WITH completed AS (
      SELECT DISTINCT entry_date
      FROM daily_entries
      WHERE participant_id = NEW.participant_id
        AND is_completed = true
        AND entry_date <= NEW.entry_date
    ),
    grouped AS (
      SELECT entry_date,
             entry_date - (ROW_NUMBER() OVER (ORDER BY entry_date))::INTEGER AS grp
      FROM completed
    )
    SELECT COUNT(*) INTO v_streak
    FROM grouped
    WHERE grp = (SELECT grp FROM grouped WHERE entry_date = NEW.entry_date);

    INSERT INTO challenge_activity_feed (
      challenge_id, user_id, activity_type, reference_type, reference_id, message, metadata
    )
    SELECT
      cp.challenge_id,
      cp.user_id,
      'entry_log',
      'daily_entry',
      NEW.id,
      'completed their daily entry',
      jsonb_build_object(
        'entry_date', NEW.entry_date,
        'submitted_at', NEW.submitted_at,
        'current_streak', COALESCE(v_streak, 1),
        'bonus_points', COALESCE(NEW.bonus_points, 0),
        'is_perfect_day', COALESCE(NEW.bonus_points, 0) > 0
      )
    FROM challenge_participants cp
    WHERE cp.id = NEW.participant_id
    ON CONFLICT (reference_type, reference_id) WHERE reference_id IS NOT NULL
    DO UPDATE SET metadata = EXCLUDED.metadata, updated_at = NOW();

  ELSIF TG_OP = 'UPDATE' AND OLD.is_completed = true AND NEW.is_completed = false THEN
    DELETE FROM challenge_activity_feed
    WHERE reference_type = 'daily_entry' AND reference_id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Remove the card when the entry itself is deleted
CREATE OR REPLACE FUNCTION remove_entry_from_feed()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM challenge_activity_feed
  WHERE reference_type = 'daily_entry' AND reference_id = OLD.id;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS daily_entry_feed_cleanup_trigger ON daily_entries;
CREATE TRIGGER daily_entry_feed_cleanup_trigger
AFTER DELETE ON daily_entries
FOR EACH ROW
EXECUTE FUNCTION remove_entry_from_feed();


-- =============================================================================
-- 4. Notification types for reactions and comments
-- =============================================================================

ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS valid_notification_type;

ALTER TABLE public.notifications
  ADD CONSTRAINT valid_notification_type CHECK (type IN (
    'join_request', 'join_approved', 'join_rejected',
    'challenge_invite', 'challenge_update',
    'participant_joined',
    'activity_reaction', 'activity_comment',
    'streak_milestone', 'points_milestone',
    'leaderboard_overtake',
    'system'
  ));


-- =============================================================================
-- 5. notifications: no client-role INSERT path
-- -----------------------------------------------------------------------------
-- Both notification triggers (notify_creator_of_join_request,
-- notify_user_of_request_decision) are SECURITY DEFINER and all app-side
-- producers insert with the service role, so no client role needs INSERT.
-- =============================================================================

DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT policyname, cmd, roles
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename  = 'notifications'
          AND cmd IN ('INSERT', 'ALL')
          AND roles && ARRAY['anon', 'authenticated', 'public']::name[]
    LOOP
        EXECUTE format('DROP POLICY %I ON public.notifications', r.policyname);
        RAISE NOTICE 'notifications: dropped % policy "%" (roles %)', r.cmd, r.policyname, r.roles;
    END LOOP;
END
$$;


-- =============================================================================
-- VERIFICATION
-- -----------------------------------------------------------------------------
-- -- (a) Logging your own entry must not light your own Feed badge:
-- SELECT get_unread_activity_count('<challenge_id>', '<your_user_id>');
--
-- -- (b) No duplicate or orphaned entry cards remain:
-- SELECT reference_id, COUNT(*) FROM challenge_activity_feed
--  WHERE reference_type = 'daily_entry' GROUP BY 1 HAVING COUNT(*) > 1;  -- 0 rows
--
-- -- (c) Only trigger/service paths can insert notifications:
-- SELECT policyname, cmd, roles FROM pg_policies WHERE tablename = 'notifications';
-- =============================================================================
