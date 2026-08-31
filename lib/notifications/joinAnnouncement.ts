import { createServiceRoleClient } from '@/lib/supabase/server';
import { notifyUser } from './notify';

/**
 * Side effects of someone joining a challenge:
 * - a 'join_challenge' card in the challenge activity feed (there has been a
 *   renderer for these since the feed shipped, but nothing ever produced them)
 * - a notification (+ optional push) to the challenge creator
 *
 * Called from the join server actions after the join RPC succeeds. Never
 * throws -- the join itself already happened.
 */
export async function announceJoin(challengeId: string, newUserId: string): Promise<void> {
  try {
    const admin = createServiceRoleClient();

    const [{ data: challenge }, { data: profile }] = await Promise.all([
      admin.from('challenges').select('id, name, creator_id').eq('id', challengeId).single(),
      admin.from('profiles').select('username').eq('id', newUserId).single(),
    ]);

    if (!challenge) return;

    const username = (profile as any)?.username || 'Someone';

    const { error: feedError } = await admin.from('challenge_activity_feed').insert({
      challenge_id: challengeId,
      user_id: newUserId,
      activity_type: 'join_challenge',
      message: 'joined the challenge',
    } as any);

    if (feedError) {
      console.error('[announceJoin] feed insert failed:', feedError);
    }

    if ((challenge as any).creator_id && (challenge as any).creator_id !== newUserId) {
      await notifyUser({
        userId: (challenge as any).creator_id,
        type: 'participant_joined',
        category: 'social',
        title: 'New participant',
        message: `${username} joined "${(challenge as any).name}"`,
        data: { challenge_id: challengeId, joiner_id: newUserId },
        push: {
          category: 'challenge_activity',
          url: `/challenges/${challengeId}/participants`,
        },
      });
    }
  } catch (error) {
    console.error('[announceJoin] failed:', error);
  }
}
