'use client';

import { useState } from 'react';
import Link from 'next/link';
import { format, formatDistanceToNow } from 'date-fns';
import { type ActivityFeedItem } from '@/app/actions/activityFeed';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { parseLocalDate } from '@/lib/utils/dates';
import { ReactionBar } from './ReactionBar';
import { CommentSection } from './CommentSection';

interface FeedItemProps {
  activity: ActivityFeedItem;
  currentUserId: string;
}

/** What someone did, in words, and a quieter line of facts under it. */
function describe(activity: ActivityFeedItem): { did: string | null; facts: string[]; post?: string | null } | null {
  const data = activity.metadata || {};

  switch (activity.activity_type) {
    case 'entry_log': {
      const facts: string[] = [];
      if (data.entry_date) facts.push(format(parseLocalDate(data.entry_date), 'MMM d'));
      if (data.current_streak > 1) facts.push(`${data.current_streak} days in a row`);
      if (data.is_perfect_day) facts.push('everything done');
      if (data.entry_date && data.submitted_at && format(new Date(data.submitted_at), 'yyyy-MM-dd') > data.entry_date) {
        facts.push('logged late');
      }
      return { did: activity.message || 'completed their daily entry', facts };
    }
    case 'streak_milestone':
      return { did: activity.message || `reached ${data.streak_days || 0} days in a row`, facts: [] };
    case 'achievement_earned':
      return {
        did: `earned ${data.achievement_name || 'an achievement'}`,
        facts: data.achievement_description ? [data.achievement_description] : [],
      };
    case 'join_challenge':
      return { did: activity.message || 'joined the challenge', facts: [] };
    case 'social_post':
      return { did: null, facts: [], post: activity.message };
    default:
      return null;
  }
}

export function FeedItem({ activity, currentUserId }: FeedItemProps) {
  const [showComments, setShowComments] = useState(false);
  const what = describe(activity);
  if (!what) return null;

  const { username, avatar_url } = activity.user;
  const when = formatDistanceToNow(new Date(activity.created_at), { addSuffix: true });

  return (
    <article className="flex gap-3 border-b py-5 last:border-b-0">
      <Link href={`/profile/${username}`} tabIndex={-1} aria-hidden="true">
        <Avatar className="size-10">
          <AvatarImage src={avatar_url || undefined} alt="" />
          <AvatarFallback>{username[0]?.toUpperCase()}</AvatarFallback>
        </Avatar>
      </Link>
      <div className="min-w-0 flex-1">
        <p>
          <Link href={`/profile/${username}`} className="font-medium hover:underline hover:underline-offset-4">
            {username}
          </Link>{' '}
          {what.did}
        </p>
        <p className="text-sm text-muted-foreground">{[...what.facts, when].join(' \u00b7 ')}</p>
        {what.post && <p className="mt-2 break-words whitespace-pre-wrap">{what.post}</p>}
        <ReactionBar
          activityId={activity.id}
          commentCount={activity.comment_count}
          userReaction={activity.user_reaction}
          reactionBreakdown={activity.reaction_breakdown}
          onCommentClick={() => setShowComments(!showComments)}
        />
        {showComments && <CommentSection activityId={activity.id} currentUserId={currentUserId} />}
      </div>
    </article>
  );
}
