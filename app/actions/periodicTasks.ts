'use server';

import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { calculateMetricPoints } from '@/lib/utils/scoring';
import { getPeriodForDate, formatPeriodKey, formatPeriodEnd } from '@/lib/utils/periods';
import { getLocalDateFromISO, getLocalDateFromISOWithTimezone, getTodayDateStringWithTimezone, parseLocalDate } from '@/lib/utils/dates';
import type { PeriodicTaskCompletion } from '@/lib/validations/challenge';
import { refreshParticipantStats } from '@/lib/utils/participantStats';

interface SavePeriodicTaskData {
  participantId: string;
  taskId: string;
  frequency: 'weekly' | 'monthly';
  value: any;
  /** Change the value if the task is already done, instead of refusing. */
  replace?: boolean;
  timezone?: string;
}

/**
 * Save a periodic (weekly/monthly) task completion
 */
export async function savePeriodicTaskCompletion(data: SavePeriodicTaskData) {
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
      .select('id, challenge_id, user_id')
      .eq('id', data.participantId)
      .eq('user_id', user.id)
      .single();

    if (participationError || !participation) {
      console.error('Error fetching participation:', participationError);
      return { success: false, error: 'Participation not found' };
    }

    // Get challenge with metrics to calculate points
    const { data: challenge } = await supabase
      .from('challenges')
      .select('metrics, starts_at, ends_at')
      .eq('id', participation.challenge_id)
      .single();

    if (!challenge) {
      return { success: false, error: 'Challenge not found' };
    }

    // Check if challenge has started (timezone-aware)
    if (challenge.starts_at) {
      const todayStr = data.timezone
        ? getTodayDateStringWithTimezone(data.timezone)
        : getLocalDateFromISO(new Date().toISOString());
      const challengeStartStr = data.timezone
        ? getLocalDateFromISOWithTimezone(challenge.starts_at, data.timezone)
        : getLocalDateFromISO(challenge.starts_at);

      if (todayStr < challengeStartStr) {
        return { success: false, error: 'Challenge has not started yet' };
      }
    }

    // Check if challenge has ended (timezone-aware)
    if (challenge.ends_at) {
      const todayStr = data.timezone
        ? getTodayDateStringWithTimezone(data.timezone)
        : getLocalDateFromISO(new Date().toISOString());
      const challengeEndStr = data.timezone
        ? getLocalDateFromISOWithTimezone(challenge.ends_at, data.timezone)
        : getLocalDateFromISO(challenge.ends_at);

      if (todayStr > challengeEndStr) {
        return { success: false, error: 'Challenge has ended' };
      }
    }

    // Find the task in the challenge metrics
    const metrics = challenge.metrics as any[];
    const task = metrics?.find((m: any) => m.id === data.taskId);

    if (!task) {
      return { success: false, error: 'Task not found in challenge' };
    }

    if (task.frequency !== data.frequency) {
      return { success: false, error: `Task is not a ${data.frequency} task` };
    }

    // Get current period in user's timezone
    const userTodayStr = data.timezone
      ? getTodayDateStringWithTimezone(data.timezone)
      : getLocalDateFromISO(new Date().toISOString());
    const currentPeriod = getPeriodForDate(data.frequency, parseLocalDate(userTodayStr));
    const periodStart = formatPeriodKey(currentPeriod);
    const periodEnd = formatPeriodEnd(currentPeriod);

    // Check if already completed for this period
    const { data: existingCompletion } = await supabase
      .from('periodic_task_completions')
      .select('id')
      .eq('participant_id', data.participantId)
      .eq('task_id', data.taskId)
      .eq('period_start', periodStart)
      .single();

    if (existingCompletion && !data.replace) {
      return { success: false, error: `Task already completed for this ${data.frequency === 'weekly' ? 'week' : 'month'}` };
    }

    // Calculate points for this task
    const pointsEarned = calculateMetricPoints(task, data.value);

    // Write the completion. Changing one goes through the service role because
    // the row was just verified to be this person's own.
    const { error: insertError } = existingCompletion
      ? await createServiceRoleClient()
          .from('periodic_task_completions')
          // @ts-ignore -- generated types are stale for this table (see ignoreBuildErrors)
          .update({ value: data.value, points_earned: pointsEarned, updated_at: new Date().toISOString() } as any)
          .eq('id', (existingCompletion as { id: string }).id)
          .eq('participant_id', participation.id)
      : await supabase
          .from('periodic_task_completions')
          .insert({
            participant_id: data.participantId,
            task_id: data.taskId,
            frequency: data.frequency,
            period_start: periodStart,
            period_end: periodEnd,
            value: data.value,
            points_earned: pointsEarned,
            completed_at: new Date().toISOString(),
          });

    if (insertError) {
      console.error('Insert error:', insertError);
      throw insertError;
    }

    // Update participant's totals (single source of truth)
    const { error: statsError } = await refreshParticipantStats(supabase, participation.id, userTodayStr);
    if (statsError) {
      return {
        success: false,
        error: 'The task was saved, but your points could not be updated. Please refresh and try again.',
        canRetry: true,
      };
    }

    // Revalidate paths
    revalidatePath('/dashboard/today');
    revalidatePath('/dashboard');
    revalidatePath(`/challenges/${participation.challenge_id}`);
    revalidatePath(`/challenges/${participation.challenge_id}/progress`);
    revalidatePath(`/challenges/${participation.challenge_id}/entries`);

    return { success: true, points: pointsEarned };
  } catch (error) {
    console.error('Error saving periodic task completion:', error);
    if (error instanceof Error) {
      return { success: false, error: error.message, canRetry: true };
    }
    return { success: false, error: 'Failed to save task completion', canRetry: true };
  }
}

/**
 * Get all periodic task completions for a participant
 */
export async function getPeriodicCompletions(
  participantId: string
): Promise<{ success: boolean; data?: PeriodicTaskCompletion[]; error?: string }> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  try {
    const { data: completions, error } = await supabase
      .from('periodic_task_completions')
      .select('*')
      .eq('participant_id', participantId)
      .order('completed_at', { ascending: false });

    if (error) {
      throw error;
    }

    return { success: true, data: completions as PeriodicTaskCompletion[] };
  } catch (error) {
    console.error('Error fetching periodic completions:', error);
    if (error instanceof Error) {
      return { success: false, error: error.message };
    }
    return { success: false, error: 'Failed to fetch completions' };
  }
}

/**
 * Delete a periodic task completion (allow undo)
 */
export async function deletePeriodicTaskCompletion(
  participantId: string,
  taskId: string,
  periodStart: string,
  timezone?: string
): Promise<{ success: boolean; error?: string; canRetry?: boolean }> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  try {
    // Verify ownership
    const { data: participation } = await supabase
      .from('challenge_participants')
      .select('id, challenge_id, user_id')
      .eq('id', participantId)
      .eq('user_id', user.id)
      .single();

    if (!participation) {
      return { success: false, error: 'Participation not found' };
    }

    // Delete the completion
    const { error: deleteError } = await supabase
      .from('periodic_task_completions')
      .delete()
      .eq('participant_id', participantId)
      .eq('task_id', taskId)
      .eq('period_start', periodStart);

    if (deleteError) {
      throw deleteError;
    }

    // Update participant's totals (single source of truth)
    const { error: statsError } = await refreshParticipantStats(
      supabase,
      participantId,
      timezone ? getTodayDateStringWithTimezone(timezone) : undefined
    );
    if (statsError) {
      return {
        success: false,
        error: 'The completion was removed, but your points could not be updated. Please refresh and try again.',
        canRetry: true,
      };
    }

    // Revalidate paths
    revalidatePath('/dashboard/today');
    revalidatePath('/dashboard');
    revalidatePath(`/challenges/${participation.challenge_id}`);
    revalidatePath(`/challenges/${participation.challenge_id}/progress`);
    revalidatePath(`/challenges/${participation.challenge_id}/entries`);

    return { success: true };
  } catch (error) {
    console.error('Error deleting periodic task completion:', error);
    if (error instanceof Error) {
      return { success: false, error: error.message, canRetry: true };
    }
    return { success: false, error: 'Failed to delete completion', canRetry: true };
  }
}
