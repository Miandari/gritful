'use server';

import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { format } from 'date-fns';
import { scoreDailyEntry, getDailyMetrics, isMetricActiveOn } from '@/lib/utils/scoring';
import { streakBefore, shiftDate } from '@/lib/utils/streaks';
import {
  getLocalDateFromISO,
  getLocalDateFromISOWithTimezone,
  getTodayDateStringWithTimezone,
} from '@/lib/utils/dates';
import { getChallengeState } from '@/lib/utils/challengeState';
import { refreshParticipantStats } from '@/lib/utils/participantStats';
import { checkAndAwardAchievements } from '@/lib/achievements/checkAchievements';
import { notifyUser, wasNotified } from '@/lib/notifications/notify';
import type { EarnedAchievement } from '@/lib/achievements/types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_NOTES_LENGTH = 2000;
const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100];

export interface SaveEntrySocial {
  rank: number;
  totalParticipants: number;
  totalPoints: number;
  pointsToNext: number | null;
  nextUsername: string | null;
  friendsCompletedToday: string[];
  friendsCompletedCount: number;
}

interface SaveEntryData {
  participantId: string;
  /** The whole day. Anything left out is cleared. */
  metricData?: Record<string, any>;
  /**
   * Or only what changed: a value per task, null to clear it. The rest of the
   * day stays as stored, so two quick taps or two devices can't undo each other.
   */
  changes?: Record<string, any>;
  /**
   * @deprecated Completion is derived on the server from the metric data.
   * The value sent by the client is ignored.
   */
  isCompleted?: boolean;
  /** Private to the person who wrote it. Leave out to keep the stored note. */
  notes?: string;
  /** YYYY-MM-DD in the user's timezone. Defaults to today. */
  targetDate?: string;
  /** IANA timezone of the user (e.g. "America/New_York"). Strongly recommended. */
  timezone?: string;
}

/**
 * Resolve "today" for date validation.
 *
 * With a valid timezone we know the user's calendar date exactly. Without one
 * the server only knows the UTC date, so we allow one extra day to cover users
 * ahead of UTC rather than rejecting a legitimate "today" in Auckland.
 */
function resolveToday(timezone?: string): { today: string; latestAllowed: string; tz?: string } {
  if (timezone) {
    try {
      const today = getTodayDateStringWithTimezone(timezone);
      return { today, latestAllowed: today, tz: timezone };
    } catch {
      // Invalid IANA name from a tampered client: fall through to the lenient path.
    }
  }
  const today = getLocalDateFromISO(new Date().toISOString());
  return { today, latestAllowed: shiftDate(today, 1) };
}

function toDateString(value: string, tz?: string): string {
  return tz ? getLocalDateFromISOWithTimezone(value, tz) : getLocalDateFromISO(value);
}

export async function saveDailyEntry(data: SaveEntryData) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  try {
    // Verify the participation belongs to the user
    const { data: participation, error: participationError } = await supabase
      .from('challenge_participants')
      .select('id, challenge_id, user_id, status, total_points, current_streak')
      .eq('id', data.participantId)
      .eq('user_id', user.id)
      .single() as any;

    if (participationError || !participation) {
      console.error('Error fetching participation:', participationError);
      return { success: false, error: 'Participation not found' };
    }

    if (participation.status !== 'active') {
      return { success: false, error: 'You are no longer an active participant in this challenge' };
    }

    const { data: challenge } = await supabase
      .from('challenges')
      .select(
        'name, lock_entries_after_day, metrics, starts_at, ends_at, ended_at, grace_period_days, enable_streak_bonus, streak_bonus_points, enable_perfect_day_bonus, perfect_day_bonus_points, creator_settings'
      )
      .eq('id', participation.challenge_id)
      .single() as any;

    if (!challenge) {
      return { success: false, error: 'Challenge not found' };
    }

    // ---- Date validation -------------------------------------------------
    const { today, latestAllowed, tz } = resolveToday(data.timezone);
    const targetDate = data.targetDate || today;

    if (!DATE_RE.test(targetDate)) {
      return { success: false, error: 'Invalid entry date' };
    }

    if (targetDate > latestAllowed) {
      return { success: false, error: 'You cannot log entries for future days' };
    }

    if (challenge.starts_at && targetDate < toDateString(challenge.starts_at, tz)) {
      return { success: false, error: 'Challenge has not started yet' };
    }

    const endBound = challenge.ended_at || challenge.ends_at;
    if (endBound && targetDate > toDateString(endBound, tz)) {
      return { success: false, error: 'That date is after the challenge ended' };
    }

    // Grace period: entries may be edited for grace_period_days after the end,
    // never after that.
    const state = getChallengeState(challenge, new Date(), tz);
    if (!state.isEntryAllowed) {
      return {
        success: false,
        error:
          state.state === 'upcoming'
            ? 'Challenge has not started yet'
            : 'This challenge has ended and entries can no longer be changed',
      };
    }

    // lock_entries_after_day means "once the day is over, it is final". Enforce
    // it by date rather than by a flag set at first save, so a partial entry
    // can still be completed later the same day.
    const locksPastDays = Boolean(challenge.lock_entries_after_day);
    if (locksPastDays && targetDate < today) {
      return { success: false, error: 'Entries for past days are locked in this challenge' };
    }

    // ---- Scoring -----------------------------------------------------------
    const dailyMetrics = getDailyMetrics((challenge.metrics || []) as any[]).filter((m) =>
      isMetricActiveOn(m, targetDate, tz)
    );
    const dailyMetricIds = new Set(dailyMetrics.map((m) => m.id));

    // Keep only values for this challenge's daily metrics; the client cannot
    // persist arbitrary keys or other task types through this path.
    const metricData: Record<string, any> = {};
    let stored: { metric_data: Record<string, any> | null; is_completed: boolean } | null = null;
    if (data.changes) {
      const { data: row, error: readError } = await supabase
        .from('daily_entries')
        .select('metric_data, is_completed')
        .eq('participant_id', participation.id)
        .eq('entry_date', targetDate)
        .maybeSingle();
      // Without the stored day a merge would erase it, so stop here instead.
      if (readError) throw readError;
      stored = row as typeof stored;
    }
    for (const [key, value] of Object.entries({ ...stored?.metric_data, ...(data.changes || data.metricData) })) {
      if (dailyMetricIds.has(key) && value !== null && value !== undefined) {
        metricData[key] = value;
      }
    }
    // A private note on its own says nothing about when the day was done.
    const noteOnly = Boolean(stored && data.changes && Object.keys(data.changes).length === 0);

    // Leave a stored note alone unless this save carries one. The challenge page
    // has no note field, and saving from there must not erase what was written.
    const notes =
      data.notes === undefined ? undefined : data.notes.trim().slice(0, MAX_NOTES_LENGTH) || null;

    // The streak coming into this date, from the entries that precede it.
    const { data: priorCompleted } = await supabase
      .from('daily_entries')
      .select('entry_date')
      .eq('participant_id', participation.id)
      .eq('is_completed', true)
      .lt('entry_date', targetDate);

    const completedDates = new Set<string>((priorCompleted || []).map((e: any) => e.entry_date));
    const score = scoreDailyEntry(dailyMetrics, metricData, challenge, streakBefore(completedDates, targetDate));

    // ---- Write -------------------------------------------------------------
    // The participant is verified above; the write itself uses the service
    // role so that a stale is_locked flag on the row can never block it and so
    // no RLS policy can silently turn this into a no-op.
    const admin = createServiceRoleClient();

    const nowIso = new Date().toISOString();
    const { error: upsertError } = await admin.from('daily_entries').upsert(
      {
        participant_id: participation.id,
        entry_date: targetDate,
        metric_data: metricData,
        is_completed: score.isCompleted,
        ...(notes === undefined ? {} : { notes }),
        is_locked: false,
        ...(noteOnly
          ? {}
          : { points_earned: score.basePoints, bonus_points: score.bonusPoints, submitted_at: nowIso }),
        updated_at: nowIso,
      } as any,
      { onConflict: 'participant_id,entry_date' }
    );

    if (upsertError) {
      console.error('Entry upsert error:', upsertError);
      throw upsertError;
    }

    const savedEntry = {
      date: targetDate,
      metricData,
      notes,
      isCompleted: score.isCompleted,
      pointsEarned: score.basePoints,
      bonusPoints: score.bonusPoints,
      updatedAt: nowIso,
    };

    if (noteOnly) {
      revalidatePath('/dashboard/today');
      revalidatePath(`/challenges/${participation.challenge_id}/entries`);
      return { success: true, entry: savedEntry, stats: null, social: null, newAchievements: [] };
    }

    // Lazily finalize past days for lock challenges (there is no cron for it).
    if (locksPastDays) {
      const { error: lockError } = await admin
        .from('daily_entries')
        // @ts-ignore -- generated types are stale for this table (see ignoreBuildErrors)
        .update({ is_locked: true } as any)
        .eq('participant_id', participation.id)
        .eq('is_locked', false)
        .lt('entry_date', today);
      if (lockError) {
        console.error('Error locking past entries:', lockError);
      }
    }

    const { stats, error: statsError } = await refreshParticipantStats(admin, participation.id, today);
    if (statsError) {
      return {
        success: false,
        error: 'Your entry was saved, but your points and streak could not be updated. Please save again.',
        canRetry: true,
      };
    }

    // Check and award achievements (reads the freshly refreshed stats)
    let newAchievements: EarnedAchievement[] = [];
    try {
      newAchievements = await checkAndAwardAchievements(participation.id, participation.challenge_id);
    } catch (achievementError) {
      console.error('Error checking achievements:', achievementError);
    }

    // ---- The social moment: where do I stand now, and who else showed up? --
    // Also produces leaderboard-overtake and streak-milestone notifications.
    // Never allowed to fail the save.
    let social: SaveEntrySocial | null = null;
    try {
      const myNewTotal = stats?.total_points ?? participation.total_points ?? 0;
      const myOldTotal = participation.total_points ?? 0;

      const { data: allParticipants } = (await admin
        .from('challenge_participants')
        .select('id, user_id, total_points')
        .eq('challenge_id', participation.challenge_id)
        .eq('status', 'active')) as {
        data: { id: string; user_id: string; total_points: number | null }[] | null;
      };

      const others = (allParticipants || []).filter((p: any) => p.id !== participation.id);
      const rank = 1 + others.filter((p: any) => (p.total_points || 0) > myNewTotal).length;
      const nextAhead = others
        .filter((p: any) => (p.total_points || 0) > myNewTotal)
        .sort((a: any, b: any) => (a.total_points || 0) - (b.total_points || 0))[0];

      // Which other participants completed the same day
      const participantUserById = new Map<string, string>(others.map((p: any) => [p.id, p.user_id]));
      let friendUserIds: string[] = [];
      if (others.length > 0) {
        const { data: doneToday } = (await admin
          .from('daily_entries')
          .select('participant_id')
          .eq('entry_date', targetDate)
          .eq('is_completed', true)
          .in('participant_id', others.map((p: any) => p.id))) as {
          data: { participant_id: string }[] | null;
        };
        friendUserIds = (doneToday || [])
          .map((d: any) => participantUserById.get(d.participant_id))
          .filter(Boolean) as string[];
      }

      // Usernames for the next-ahead participant and the friends who finished
      const profileIds = Array.from(new Set([
        ...(nextAhead ? [nextAhead.user_id] : []),
        ...friendUserIds,
        user.id,
      ]));
      const { data: profiles } = (await admin
        .from('profiles')
        .select('id, username')
        .in('id', profileIds)) as { data: { id: string; username: string | null }[] | null };
      const usernameById = new Map<string, string>(
        (profiles || []).map((p: any) => [p.id, p.username || 'Someone'])
      );

      social = {
        rank,
        totalParticipants: others.length + 1,
        totalPoints: myNewTotal,
        pointsToNext: nextAhead ? (nextAhead.total_points || 0) - myNewTotal : null,
        nextUsername: nextAhead ? usernameById.get(nextAhead.user_id) || null : null,
        friendsCompletedToday: friendUserIds
          .slice(0, 3)
          .map((id) => usernameById.get(id) || 'Someone'),
        friendsCompletedCount: friendUserIds.length,
      };

      // Leaderboard overtakes: anyone who was ahead of (or tied with) my old
      // total and is now strictly behind my new one.
      if (myNewTotal > myOldTotal) {
        const myName = usernameById.get(user.id) || 'Someone';
        const overtaken = others.filter(
          (p: any) =>
            p.user_id !== user.id &&
            (p.total_points || 0) >= myOldTotal &&
            (p.total_points || 0) < myNewTotal
        );
        for (const p of overtaken.slice(0, 10)) {
          // Marking a task, undoing it and marking it again passes them twice.
          const data = { challenge_id: participation.challenge_id, by: user.id, date: today };
          if (await wasNotified(p.user_id, 'leaderboard_overtake', data)) continue;
          await notifyUser({
            userId: p.user_id,
            type: 'leaderboard_overtake',
            category: 'leaderboard',
            title: 'You have been passed',
            message: `${myName} just passed you in "${challenge.name}"`,
            data,
            push: {
              category: 'leaderboard',
              url: `/challenges/${participation.challenge_id}/progress`,
            },
          });
        }
      }

      // Streak milestones for the saver
      const prevStreak = participation.current_streak || 0;
      const newStreak = stats?.current_streak ?? 0;
      const milestone = { challenge_id: participation.challenge_id, streak: newStreak, date: today };
      if (
        score.isCompleted &&
        newStreak > prevStreak &&
        STREAK_MILESTONES.includes(newStreak) &&
        !(await wasNotified(user.id, 'streak_milestone', milestone))
      ) {
        await notifyUser({
          userId: user.id,
          type: 'streak_milestone',
          category: 'personal',
          title: `${newStreak}-day streak`,
          message: `You reached a ${newStreak}-day streak in "${challenge.name}"`,
          data: milestone,
          push: {
            category: 'milestones',
            url: `/challenges/${participation.challenge_id}`,
          },
        });
      }
    } catch (socialError) {
      console.error('Post-save social effects failed:', socialError);
    }

    revalidatePath('/dashboard/today');
    revalidatePath('/dashboard');
    revalidatePath(`/challenges/${participation.challenge_id}`);
    revalidatePath(`/challenges/${participation.challenge_id}/progress`);
    revalidatePath(`/challenges/${participation.challenge_id}/entries`);
    revalidatePath(`/challenges/${participation.challenge_id}/achievements`);

    return {
      success: true,
      newAchievements,
      entry: savedEntry,
      stats,
      social,
    };
  } catch (error) {
    console.error('Error saving daily entry:', error);
    if (error instanceof Error) {
      return { success: false, error: error.message, canRetry: true };
    }
    return { success: false, error: 'Failed to save entry', canRetry: true };
  }
}

export async function deleteDailyEntry(entryId: string, challengeId: string, timezone?: string) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  try {
    const { data: entry, error: fetchError } = await supabase
      .from('daily_entries')
      .select('id, participant_id, entry_date')
      .eq('id', entryId)
      .single() as any;

    if (fetchError || !entry) {
      return { success: false, error: 'Entry not found' };
    }

    // Verify the entry belongs to the user's participation in this challenge
    const { data: participation, error: participationError } = await supabase
      .from('challenge_participants')
      .select('id, user_id, challenge_id')
      .eq('id', entry.participant_id)
      .eq('user_id', user.id)
      .eq('challenge_id', challengeId)
      .single() as any;

    if (participationError || !participation) {
      return { success: false, error: 'Unauthorized to delete this entry' };
    }

    const { data: challenge } = await supabase
      .from('challenges')
      .select('lock_entries_after_day, starts_at, ends_at, ended_at, grace_period_days')
      .eq('id', challengeId)
      .single() as any;

    if (!challenge) {
      return { success: false, error: 'Challenge not found' };
    }

    const { today, tz } = resolveToday(timezone);

    if (!getChallengeState(challenge, new Date(), tz).isEntryAllowed) {
      return { success: false, error: 'This challenge has ended and entries can no longer be changed' };
    }

    if (challenge.lock_entries_after_day && entry.entry_date < today) {
      return { success: false, error: 'Entries for past days are locked in this challenge' };
    }

    const admin = createServiceRoleClient();
    const { data: deleted, error: deleteError } = await admin
      .from('daily_entries')
      .delete()
      .eq('id', entryId)
      .select('id');

    if (deleteError) {
      console.error('Delete error:', deleteError);
      throw deleteError;
    }

    if (!deleted || deleted.length === 0) {
      return { success: false, error: 'Entry not found' };
    }

    // Recompute from what remains, using the user's real "today" as the
    // streak reference -- not the deleted entry's date.
    const { error: statsError } = await refreshParticipantStats(admin, participation.id, today);
    if (statsError) {
      return {
        success: false,
        error: 'The entry was deleted, but your points and streak could not be updated. Please refresh and try again.',
      };
    }

    revalidatePath('/dashboard/today');
    revalidatePath('/dashboard');
    revalidatePath(`/challenges/${challengeId}`);
    revalidatePath(`/challenges/${challengeId}/progress`);
    revalidatePath(`/challenges/${challengeId}/entries`);

    return { success: true };
  } catch (error) {
    console.error('Error deleting entry:', error);
    if (error instanceof Error) {
      return { success: false, error: error.message };
    }
    return { success: false, error: 'Failed to delete entry' };
  }
}

// WARNING: The date parameter should always be provided by the client to ensure
// correct timezone handling. The fallback to format(new Date()) uses server time
// which may differ from the user's local date.
export async function getDailyEntries(challengeId: string, date?: string) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Fallback to server date - callers should provide client's date to avoid timezone issues
  const targetDate = date || format(new Date(), 'yyyy-MM-dd');

  try {
    // Get user's participation
    const { data: participation } = await supabase
      .from('challenge_participants')
      .select('id')
      .eq('challenge_id', challengeId)
      .eq('user_id', user.id)
      .single() as any;

    if (!participation) {
      return { success: false, error: 'Not participating in this challenge' };
    }

    // Get entries for the date
    const { data: entries, error } = await supabase
      .from('daily_entries')
      .select('*')
      .eq('participant_id', participation.id)
      .eq('entry_date', targetDate)
      .order('created_at', { ascending: false });

    if (error) throw error;

    return { success: true, entries };
  } catch (error) {
    console.error('Error fetching entries:', error);
    return { success: false, error: 'Failed to fetch entries' };
  }
}
