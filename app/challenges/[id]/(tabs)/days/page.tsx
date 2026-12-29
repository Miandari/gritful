import { redirect } from 'next/navigation';
import { Badges } from '@/components/achievements/Badges';
import { MyDays } from '@/components/challenges/MyDays';
import { createClient } from '@/lib/supabase/server';
import { getTimezone, loadDays } from '@/lib/today/load';
import { getChallengeState } from '@/lib/utils/challengeState';
import { getTodayDateString, getTodayDateStringWithTimezone } from '@/lib/utils/dates';

export default async function MyDaysPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const { id } = await params;
  const { date } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?redirect=/challenges/${id}/days`);

  const { data: me } = (await supabase
    .from('challenge_participants')
    .select('id, status, current_streak, longest_streak, total_points, joined_at, challenges (*)')
    .eq('challenge_id', id)
    .eq('user_id', user.id)
    .maybeSingle()) as any;
  if (!me?.challenges) redirect(`/challenges/${id}`);

  const timezone = await getTimezone(supabase, user.id);
  const state = getChallengeState(me.challenges, new Date(), timezone);
  if (state.state === 'upcoming') redirect(`/challenges/${id}`);

  const days = await loadDays(supabase, { ...me, challenge: me.challenges }, { timezone });

  return (
    <>
      <MyDays
        challenge={days}
        today={timezone ? getTodayDateStringWithTimezone(timezone) : getTodayDateString()}
        timezone={timezone}
        points={me.total_points || 0}
        longestStreak={me.longest_streak || 0}
        canChange={state.isEntryAllowed && me.status === 'active'}
        initialDay={date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined}
      />
      <section id="badges" className="mt-14 scroll-mt-6 border-t pt-8">
        <Badges challengeId={id} participant={me} />
      </section>
    </>
  );
}
