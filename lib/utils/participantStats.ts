import type { SupabaseClient } from '@supabase/supabase-js';

export interface ParticipantStats {
  total_points: number;
  current_streak: number;
  longest_streak: number;
}

/**
 * Recompute a participant's total_points / current_streak / longest_streak
 * from their stored entries and task completions.
 *
 * This is the ONLY sanctioned way to write those columns. It calls the
 * refresh_participant_stats() SECURITY DEFINER function, which authorizes the
 * caller (the participant, the challenge creator, or the service role) and
 * aggregates every points source in one transaction.
 *
 * @param client   Any Supabase client. The user client is fine when acting on
 *                 the caller's own participation; use the service-role client
 *                 when acting on other participants (e.g. creator recalcs).
 * @param today    The caller's calendar date (YYYY-MM-DD) in their timezone.
 *                 Omit to let the database use its own date (UTC).
 */
export async function refreshParticipantStats(
  client: SupabaseClient<any>,
  participantId: string,
  today?: string
): Promise<{ stats: ParticipantStats | null; error: string | null }> {
  const args: Record<string, unknown> = { p_participant_id: participantId };
  if (today) {
    args.p_today = today;
  }

  const { data, error } = await client.rpc('refresh_participant_stats', args);

  if (error) {
    console.error('refresh_participant_stats failed:', error);
    return { stats: null, error: error.message };
  }

  const result = data as Partial<ParticipantStats> & { success?: boolean } | null;
  if (!result || result.success !== true) {
    return { stats: null, error: 'Stats refresh returned no result' };
  }

  return {
    stats: {
      total_points: result.total_points ?? 0,
      current_streak: result.current_streak ?? 0,
      longest_streak: result.longest_streak ?? 0,
    },
    error: null,
  };
}
