import { createServiceRoleClient } from '@/lib/supabase/server';
import { maybeSendPush, type PushCategory } from './send';

export interface NotifyParams {
  userId: string;
  type:
    | 'participant_joined'
    | 'activity_reaction'
    | 'activity_comment'
    | 'streak_milestone'
    | 'points_milestone'
    | 'leaderboard_overtake'
    | 'challenge_update'
    | 'system';
  category: 'personal' | 'social' | 'leaderboard' | 'system';
  title: string;
  message?: string;
  data?: Record<string, unknown>;
  /** When set, also attempts a push (subject to the user's per-category preference). */
  push?: {
    category: PushCategory;
    url: string;
    title?: string;
    body?: string;
  };
}

/**
 * Insert an in-app notification and optionally dispatch a push.
 *
 * Uses the service role: the notifications table intentionally has no
 * client-role INSERT policy (producers are trusted server code and
 * SECURITY DEFINER triggers only).
 *
 * Never throws -- notification delivery must not break the action that
 * triggered it.
 */
export async function notifyUser(params: NotifyParams): Promise<void> {
  try {
    const admin = createServiceRoleClient();

    const { error } = await admin.from('notifications').insert({
      user_id: params.userId,
      type: params.type,
      category: params.category,
      title: params.title,
      message: params.message ?? null,
      data: params.data ?? {},
    } as any);

    if (error) {
      console.error('[notifyUser] insert failed:', error);
      return;
    }

    if (params.push) {
      await maybeSendPush(
        params.userId,
        params.push.category,
        params.push.title ?? params.title,
        params.push.body ?? params.message ?? params.title,
        params.push.url
      );
    }
  } catch (error) {
    console.error('[notifyUser] failed:', error);
  }
}

/**
 * Whether this person already got such a notification, judged by `data`.
 * For events that can happen twice in a minute, such as passing someone,
 * undoing the last tap and passing them again.
 */
export async function wasNotified(
  userId: string,
  type: NotifyParams['type'],
  data: Record<string, unknown>
): Promise<boolean> {
  const { data: rows } = await createServiceRoleClient()
    .from('notifications')
    .select('id')
    .eq('user_id', userId)
    .eq('type', type)
    .contains('data', data)
    .limit(1);
  return Boolean(rows?.length);
}
