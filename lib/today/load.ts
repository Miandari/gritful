import type { SupabaseClient } from '@supabase/supabase-js';
import type { TodayChallenge } from '@/lib/hooks/useDays';
import type { Task } from '@/lib/today/tasks';
import { getChallengeState } from '@/lib/utils/challengeState';
import { getLocalDateFromISO, getLocalDateFromISOWithTimezone } from '@/lib/utils/dates';

/** The timezone someone chose. The database starts everyone on UTC, which says nothing about where they are. */
export async function getTimezone(supabase: SupabaseClient<any>, userId: string): Promise<string | undefined> {
  const { data } = await supabase.from('user_preferences').select('reminder_timezone').eq('user_id', userId).maybeSingle();
  const timezone = data?.reminder_timezone;
  return timezone && timezone !== 'UTC' ? timezone : undefined;
}

export const dayIn = (timezone?: string) => (iso: string) =>
  timezone ? getLocalDateFromISOWithTimezone(iso, timezone) : getLocalDateFromISO(iso);

interface Participation {
  id: string;
  challenge: any;
  current_streak: number | null;
  joined_at: string | null;
}

/** One person's days in one challenge. Private notes included, so only ever for that person. */
export async function loadDays(
  supabase: SupabaseClient<any>,
  { id, challenge, current_streak, joined_at }: Participation,
  { timezone, limit, at = new Date() }: { timezone?: string; limit?: number; at?: Date }
): Promise<TodayChallenge> {
  const dayOf = dayIn(timezone);
  const state = getChallengeState(challenge, at, timezone);
    const [entries, periodic, onetime] = (await Promise.all([
      supabase
        .from('daily_entries')
        .select('entry_date, metric_data, is_completed, notes, updated_at')
        .eq('participant_id', id)
        .order('entry_date', { ascending: false })
        .limit(limit ?? 1000),
      supabase
        .from('periodic_task_completions')
        .select('task_id, period_start, value, completed_at')
        .eq('participant_id', id)
        .order('period_start', { ascending: false }),
      supabase.from('onetime_task_completions').select('task_id, value, completed_at').eq('participant_id', id),
    ])) as any[];

    // An empty line because reading failed would invite people to mark everything again.
    const failed = entries.error || periodic.error || onetime.error;
    if (failed) throw new Error(failed.message);

    const startDay = dayOf(challenge.starts_at);
    const joinedDay = joined_at ? dayOf(joined_at) : startDay;
    const firstEntry = entries.data.at(-1)?.entry_date;
    const end = challenge.ended_at || challenge.ends_at;
    return {
      id: challenge.id,
      participationId: id,
      name: challenge.name,
      tasks: (challenge.metrics || []) as Task[],
      startDay,
      // Days before someone joined don't count against them, unless they filled them in.
      firstDay: [joinedDay > startDay ? joinedDay : startDay, firstEntry].filter(Boolean).sort()[0],
      lastDay: end ? dayOf(end) : null,
      durationDays: challenge.duration_days,
      locksPastDays: Boolean(challenge.lock_entries_after_day),
      currentStreak: current_streak || 0,
      ended:
        state.state === 'grace_period'
          ? { ends_at: challenge.ends_at, ended_at: challenge.ended_at, state }
          : null,
      entries: entries.data,
      periodic: periodic.data,
      onetime: onetime.data,
    };
}
