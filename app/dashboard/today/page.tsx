import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { EarlyTaps } from '@/components/today/EarlyTaps';
import { TodayLine, type TodayChallenge } from '@/components/today/TodayLine';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/server';
import { KEEP_FOR } from '@/lib/today/kept';
import type { Task } from '@/lib/today/tasks';
import { getChallengeState } from '@/lib/utils/challengeState';
import {
  getLocalDateFromISO,
  getLocalDateFromISOWithTimezone,
  getTodayDateString,
  getTodayDateStringWithTimezone,
} from '@/lib/utils/dates';

// A week to look back on, and enough before it to offer the last value again.
const ENTRIES = 15;

export default async function TodayPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [{ data: preferences }, { data: participations }] = await Promise.all([
    supabase.from('user_preferences').select('reminder_timezone').eq('user_id', user.id).maybeSingle() as any,
    supabase
      .from('challenge_participants')
      .select('id, challenge_id, status, current_streak, joined_at, challenges (*)')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .order('joined_at', { ascending: true }) as any,
  ]);

  // The database starts everyone on UTC, which says nothing about where they are.
  const timezone: string | undefined =
    preferences?.reminder_timezone && preferences.reminder_timezone !== 'UTC' ? preferences.reminder_timezone : undefined;
  const dayOf = (iso: string) => (timezone ? getLocalDateFromISOWithTimezone(iso, timezone) : getLocalDateFromISO(iso));

  const now = timezone ? getTodayDateStringWithTimezone(timezone) : getTodayDateString();
  // The phone asks for a copy to open on, for today or for tomorrow morning.
  const keepFor = (await headers()).get(KEEP_FOR);
  const daysAhead = keepFor && /^\d{4}-\d{2}-\d{2}$/.test(keepFor) ? Math.round((Date.parse(keepFor) - Date.parse(now)) / 86400000) : NaN;
  const keptFor = Math.abs(daysAhead) <= 2 ? keepFor : null;
  const reference = new Date();
  if (keptFor) reference.setDate(reference.getDate() + daysAhead);

  const mine = ((participations || []) as any[])
    .filter((p) => p.challenges)
    .map((p) => ({ ...p, challenge: p.challenges, state: getChallengeState(p.challenges, reference, timezone) }));

  const challenges: TodayChallenge[] = await Promise.all(
    mine
      .filter((p) => p.state.isEntryAllowed)
      .map(async ({ id, challenge, state, current_streak, joined_at }) => {
        const [entries, periodic, onetime] = (await Promise.all([
          supabase
            .from('daily_entries')
            .select('entry_date, metric_data, is_completed, notes, updated_at')
            .eq('participant_id', id)
            .order('entry_date', { ascending: false })
            .limit(ENTRIES),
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
      })
  );
  // What can still be done today comes first.
  challenges.sort((a, b) => Number(Boolean(a.ended)) - Number(Boolean(b.ended)));

  const upcoming = mine
    .filter((p) => p.state.state === 'upcoming')
    .map((p) => ({ id: p.challenge.id, name: p.challenge.name, startDay: dayOf(p.challenge.starts_at) }))
    .sort((a, b) => a.startDay.localeCompare(b.startDay) || a.name.localeCompare(b.name));

  return (
    <main data-kept-for={keptFor ?? undefined} className="mx-auto max-w-xl px-5 pt-7 pb-16 sm:pt-10">
      {challenges.length > 0 || upcoming.length > 0 ? (
        <EarlyTaps>
          <TodayLine
            challenges={challenges}
            upcoming={upcoming}
            today={keptFor ?? now}
            isKept={keptFor !== null}
            timezone={timezone}
          />
        </EarlyTaps>
      ) : (
        <>
          <h1 className="text-4xl">Nothing to do yet</h1>
          <p className="mt-3 text-muted-foreground">Start a challenge of your own, or join one that is already running.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/challenges/create">Start a challenge</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/challenges/browse">Find one</Link>
            </Button>
          </div>
        </>
      )}
    </main>
  );
}
