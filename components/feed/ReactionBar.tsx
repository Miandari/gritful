'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { addReaction, removeReaction } from '@/app/actions/activityFeed';
import { useRouter } from 'next/navigation';

interface ReactionBarProps {
  activityId: string;
  commentCount: number;
  userReaction: string | null | undefined;
  reactionBreakdown?: { [key: string]: number };
  onCommentClick: () => void;
}

const REACTIONS = { cheer: 'Cheer', fire: 'Fire', heart: 'Love' };

export function ReactionBar({
  activityId,
  commentCount,
  userReaction,
  reactionBreakdown = {},
  onCommentClick,
}: ReactionBarProps) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const [currentReaction, setCurrentReaction] = useState(userReaction);
  const [optimisticBreakdown, setOptimisticBreakdown] = useState(reactionBreakdown);

  const handleReaction = async (reactionType: string) => {
    // Optimistic update
    const wasReacted = currentReaction === reactionType;
    const previousReaction = currentReaction;

    // Update current reaction state
    setCurrentReaction(wasReacted ? null : reactionType);

    // Update breakdown optimistically
    setOptimisticBreakdown((prev) => {
      const newBreakdown = { ...prev };

      // If removing reaction
      if (wasReacted) {
        newBreakdown[reactionType] = Math.max(0, (newBreakdown[reactionType] || 0) - 1);
        if (newBreakdown[reactionType] === 0) {
          delete newBreakdown[reactionType];
        }
      } else {
        // If switching reactions, decrement old
        if (previousReaction) {
          newBreakdown[previousReaction] = Math.max(0, (newBreakdown[previousReaction] || 0) - 1);
          if (newBreakdown[previousReaction] === 0) {
            delete newBreakdown[previousReaction];
          }
        }
        // Increment new reaction
        newBreakdown[reactionType] = (newBreakdown[reactionType] || 0) + 1;
      }

      return newBreakdown;
    });

    startTransition(async () => {
      if (wasReacted) {
        // Remove reaction
        await removeReaction({ activityId, reactionType });
      } else {
        // If user had a different reaction, remove it first
        if (previousReaction) {
          await removeReaction({ activityId, reactionType: previousReaction });
        }
        // Add new reaction
        await addReaction({ activityId, reactionType });
      }

      router.refresh();
    });
  };

  return (
    <div className="mt-2 -ml-4 flex flex-wrap items-center">
      {Object.entries(REACTIONS).map(([type, label]) => {
        const isActive = currentReaction === type;
        const count = optimisticBreakdown[type] || 0;
        return (
          <Button
            key={type}
            variant="ghost"
            size="sm"
            onClick={() => handleReaction(type)}
            disabled={isPending}
            aria-pressed={isActive}
            className={isActive ? 'text-primary' : 'font-normal text-muted-foreground'}
          >
            {label}
            {count > 0 && <span className="tabular-nums">{count}</span>}
          </Button>
        );
      })}
      <Button variant="ghost" size="sm" onClick={onCommentClick} className="font-normal text-muted-foreground">
        Comment
        {commentCount > 0 && <span className="tabular-nums">{commentCount}</span>}
      </Button>
    </div>
  );
}
