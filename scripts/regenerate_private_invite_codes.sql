-- =============================================================================
-- ONE-OFF: regenerate invite codes for existing private challenges
-- =============================================================================
--
-- NOT A MIGRATION. Run manually in the Supabase Dashboard SQL Editor, once,
-- after deciding it is acceptable to invalidate the current codes.
--
-- Why: until commit d3fc1cd, invite codes came from Math.random(), and until
-- 20260824000002 every private challenge's code was readable by any signed-in
-- user. Since that migration the code is the SOLE authorization for
-- join_challenge_with_code(), so pre-existing codes should be treated as
-- compromised and replaced.
--
-- Consequence: any code a creator has already shared stops working. Creators
-- can copy the new code from the challenge page (invite LINKS are unaffected;
-- they use challenge_invite_links.token, not challenges.invite_code).
--
-- Format matches generateInviteCode() in app/actions/challenges.ts: 8 chars
-- from a 32-character alphabet (no 0/O/1/I). 256 % 32 = 0, so a byte modulo
-- is unbiased. gen_random_bytes is provided by pgcrypto, which Supabase
-- enables by default.
-- =============================================================================

BEGIN;

-- Preview first: how many rows will change.
SELECT count(*) AS private_challenges_with_codes
FROM public.challenges
WHERE is_public = false
  AND invite_code IS NOT NULL
  AND invite_code <> '';

UPDATE public.challenges c
SET invite_code = (
    SELECT string_agg(
        substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
               (get_byte(gen_random_bytes(8), i) % 32) + 1, 1),
        '' ORDER BY i)
    FROM generate_series(0, 7) AS i
)
WHERE c.is_public = false
  AND c.invite_code IS NOT NULL
  AND c.invite_code <> '';

-- Sanity check: every private challenge now has a distinct 8-char code.
SELECT
    count(*)                    AS total,
    count(DISTINCT invite_code) AS distinct_codes,
    bool_and(length(invite_code) = 8) AS all_len_8
FROM public.challenges
WHERE is_public = false AND invite_code IS NOT NULL;

-- Replace with ROLLBACK to dry-run.
COMMIT;
