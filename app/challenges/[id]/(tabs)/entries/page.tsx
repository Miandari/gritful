import { createClient } from '@/lib/supabase/server';
import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import EntriesClient from './EntriesClient';
// Note: Date conversion happens on client side for correct user timezone

export const revalidate = 0;

export default async function AllEntriesPage({
  params
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  // Fetch challenge
  const { data: challenge } = await supabase
    .from('challenges')
    .select('*')
    .eq('id', id)
    .single();

  if (!challenge) {
    notFound();
  }

  // Check if user is participant
  const { data: myParticipation } = await supabase
    .from('challenge_participants')
    .select('id')
    .eq('challenge_id', id)
    .eq('user_id', user.id)
    .single();

  if (!myParticipation) {
    notFound();
  }

  // Fetch all entries for this participant
  const { data: entries } = await supabase
    .from('daily_entries')
    .select('*')
    .eq('participant_id', myParticipation.id)
    .order('entry_date', { ascending: false });

  // Fetch one-time task completions
  const { data: onetimeCompletions } = await supabase
    .from('onetime_task_completions')
    .select('*')
    .eq('participant_id', myParticipation.id);

  // Fetch periodic task completions (weekly/monthly)
  const { data: periodicCompletions } = await supabase
    .from('periodic_task_completions')
    .select('*')
    .eq('participant_id', myParticipation.id);

  // Serialize the challenge data for client component
  const serializedChallenge = {
    id: challenge.id,
    name: challenge.name,
    description: challenge.description,
    creator_id: challenge.creator_id,
    starts_at: challenge.starts_at,
    ends_at: challenge.ends_at,
    duration_days: challenge.duration_days,
    is_public: challenge.is_public,
    invite_code: challenge.invite_code,
    failure_mode: challenge.failure_mode,
    lock_entries_after_day: challenge.lock_entries_after_day,
    metrics: challenge.metrics,
    enable_streak_bonus: challenge.enable_streak_bonus,
    streak_bonus_points: challenge.streak_bonus_points,
    enable_perfect_day_bonus: challenge.enable_perfect_day_bonus,
    perfect_day_bonus_points: challenge.perfect_day_bonus_points,
  };

  return (
    <EntriesClient
      challenge={serializedChallenge}
      participantId={myParticipation.id}
      entries={entries || []}
      onetimeCompletions={onetimeCompletions || []}
      periodicCompletions={periodicCompletions || []}
      challengeStartDateISO={challenge.starts_at}
      challengeEndDateISO={challenge.ends_at}
    />
  );
}
