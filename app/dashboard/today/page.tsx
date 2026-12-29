import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { EarlyTaps } from '@/components/today/EarlyTaps';
import { TodayLine } from '@/components/today/TodayLine';
import type { TodayChallenge } from '@/lib/hooks/useDays';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/server';
import { KEEP_FOR } from '@/lib/today/kept';
import { dayIn, getTimezone, loadDays } from '@/lib/today/load';
import { getChallengeState } from '@/lib/utils/challengeState';
import { getTodayDateString, getTodayDateStringWithTimezone } from '@/lib/utils/dates';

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

  const [timezone, { data: participations }] = await Promise.all([
    getTimezone(supabase, user.id),
    supabase
      .from('challenge_participants')
      .select('id, challenge_id, status, current_streak, joined_at, challenges (*)')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .order('joined_at', { ascending: true }) as any,
  ]);
  const dayOf = dayIn(timezone);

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
      .map((p) => loadDays(supabase, p, { timezone, limit: ENTRIES, at: reference }))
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
