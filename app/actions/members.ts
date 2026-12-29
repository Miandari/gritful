'use server';

import { createClient } from '@/lib/supabase/server';

export interface MemberDays {
  streak: number;
  longestStreak: number;
  startsAt: string;
  endsAt: string | null;
  metrics: any[];
  /** Null when the creator keeps what each member logged to themselves. */
  entries: { entry_date: string; is_completed: boolean; metric_data: Record<string, any> | null }[];
}

/**
 * One member's days, for the window that opens from the group. Notes are
 * private and never part of this. Row level security decides whose days the
 * visitor may read at all.
 */
export async function getMemberDays(challengeId: string, participantId: string): Promise<MemberDays | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: challenge }, { data: member }, { data: entries }] = (await Promise.all([
    supabase
      .from('challenges')
      .select('creator_id, starts_at, ends_at, ended_at, metrics, show_participant_details')
      .eq('id', challengeId)
      .single(),
    supabase
      .from('challenge_participants')
      .select('user_id, current_streak, longest_streak')
      .eq('id', participantId)
      .eq('challenge_id', challengeId)
      .single(),
    supabase
      .from('daily_entries')
      .select('entry_date, is_completed, metric_data')
      .eq('participant_id', participantId)
      .order('entry_date', { ascending: true }),
  ])) as any[];
  if (!challenge || !member) return null;

  const maySeeDetails =
    member.user_id === user.id || challenge.creator_id === user.id || challenge.show_participant_details !== false;

  return {
    streak: member.current_streak || 0,
    longestStreak: member.longest_streak || 0,
    startsAt: challenge.starts_at,
    endsAt: challenge.ended_at || challenge.ends_at,
    metrics: maySeeDetails ? challenge.metrics || [] : [],
    entries: (entries || []).map((e: any) => ({ ...e, metric_data: maySeeDetails ? e.metric_data : null })),
  };
}
