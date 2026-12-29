'use server';

import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { scoreDailyEntry, getDailyMetrics, isMetricActiveOn } from '@/lib/utils/scoring';
import { streakBefore } from '@/lib/utils/streaks';
import { getLocalDateFromISO, getTodayDateStringWithTimezone } from '@/lib/utils/dates';
import { refreshParticipantStats } from '@/lib/utils/participantStats';

/**
 * Re-derive every daily entry's points, bonus and completion for a challenge
 * from its current metric/bonus configuration, then refresh every
 * participant's totals and streaks.
 *
 * Creator only. Runs with the service role after the creator check so that
 * other participants' rows are actually updated (a user-client update would
 * match zero rows under RLS and report success).
 *
 * Entries are walked in date order per participant so the streak bonus for
 * each day is computed from the days before it -- the same rule saveDailyEntry
 * uses -- rather than from the participant's streak today.
 */
export async function recalculateAllPoints(challengeId: string, timezone?: string) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  try {
    const { data: challenge } = await supabase
      .from('challenges')
      .select(
        'creator_id, metrics, lock_entries_after_day, enable_streak_bonus, streak_bonus_points, enable_perfect_day_bonus, perfect_day_bonus_points, creator_settings'
      )
      .eq('id', challengeId)
      .single() as any;

    if (!challenge) {
      return { success: false, error: 'Challenge not found' };
    }

    if (challenge.creator_id !== user.id) {
      return { success: false, error: 'Only the challenge creator can recalculate points' };
    }

    let today: string;
    try {
      today = timezone
        ? getTodayDateStringWithTimezone(timezone)
        : getLocalDateFromISO(new Date().toISOString());
    } catch {
      today = getLocalDateFromISO(new Date().toISOString());
    }

    const admin = createServiceRoleClient();
    const dailyMetrics = getDailyMetrics((challenge.metrics || []) as any[]);

    const { data: participants, error: participantsError } = (await admin
      .from('challenge_participants')
      .select('id')
      .eq('challenge_id', challengeId)) as { data: { id: string }[] | null; error: any };

    if (participantsError) {
      throw participantsError;
    }

    if (!participants || participants.length === 0) {
      return { success: true, recalculated: 0, participants: 0 };
    }

    let totalRecalculated = 0;

    for (const participant of participants) {
      const { data: entries, error: entriesError } = (await admin
        .from('daily_entries')
        .select('id, entry_date, metric_data, is_completed, points_earned, bonus_points')
        .eq('participant_id', participant.id)
        .order('entry_date', { ascending: true })) as {
        data:
          | {
              id: string;
              entry_date: string;
              metric_data: Record<string, any> | null;
              is_completed: boolean;
              points_earned: number | null;
              bonus_points: number | null;
            }[]
          | null;
        error: any;
      };

      if (entriesError) {
        throw entriesError;
      }

      const completedDates = new Set<string>();

      for (const entry of entries || []) {
        const score = scoreDailyEntry(
          dailyMetrics.filter((m) => isMetricActiveOn(m, entry.entry_date, timezone)),
          entry.metric_data as Record<string, any>,
          challenge,
          streakBefore(completedDates, entry.entry_date)
        );

        if (score.isCompleted) {
          completedDates.add(entry.entry_date);
        }

        const changed =
          entry.is_completed !== score.isCompleted ||
          (entry.points_earned || 0) !== score.basePoints ||
          (entry.bonus_points || 0) !== score.bonusPoints;

        if (changed) {
          const { error: updateError } = await admin
            .from('daily_entries')
            // @ts-ignore -- generated types are stale for this table (see ignoreBuildErrors)
            .update({
              is_completed: score.isCompleted,
              points_earned: score.basePoints,
              bonus_points: score.bonusPoints,
            } as any)
            .eq('id', entry.id);

          if (updateError) {
            throw updateError;
          }
        }

        totalRecalculated++;
      }

      // Bring lock flags in line with the date rule used by saveDailyEntry.
      if (challenge.lock_entries_after_day) {
        await admin
          .from('daily_entries')
          // @ts-ignore -- generated types are stale for this table (see ignoreBuildErrors)
          .update({ is_locked: true } as any)
          .eq('participant_id', participant.id)
          .eq('is_locked', false)
          .lt('entry_date', today);
        await admin
          .from('daily_entries')
          // @ts-ignore -- generated types are stale for this table (see ignoreBuildErrors)
          .update({ is_locked: false } as any)
          .eq('participant_id', participant.id)
          .eq('is_locked', true)
          .gte('entry_date', today);
      }

      const { error: statsError } = await refreshParticipantStats(admin, participant.id, today);
      if (statsError) {
        throw new Error(`Failed to refresh stats for a participant: ${statsError}`);
      }
    }

    revalidatePath(`/challenges/${challengeId}`);
    revalidatePath(`/challenges/${challengeId}/progress`);
    revalidatePath(`/challenges/${challengeId}/entries`);
    revalidatePath('/dashboard');

    return { success: true, recalculated: totalRecalculated, participants: participants.length };
  } catch (error) {
    console.error('Error recalculating points:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to recalculate points',
    };
  }
}
