'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ActivityFeed } from './ActivityFeed';
import { markActivityAsRead, type ActivityFeedItem } from '@/app/actions/activityFeed';

interface FeedPageClientProps {
  initialActivities: ActivityFeedItem[];
  challengeId: string;
  currentUserId: string;
  currentUsername: string;
  currentAvatarUrl: string | null;
  isCreator: boolean;
  isParticipant: boolean;
  total: number;
  hasMore: boolean;
  children?: React.ReactNode;
}

export function FeedPageClient({
  children,
  initialActivities,
  challengeId,
  currentUserId,
  currentUsername,
  currentAvatarUrl,
  isCreator,
  isParticipant,
  total,
  hasMore,
}: FeedPageClientProps) {
  const router = useRouter();

  // Mark activities as read on mount, then refresh the server-rendered
  // layout so the Feed tab badge clears on this very visit.
  useEffect(() => {
    if (!currentUserId) return;
    markActivityAsRead({ challengeId })
      .then((result) => {
        if (result.success) {
          router.refresh();
        }
      })
      .catch((error) => {
        console.error('Error marking activities as read:', error);
      });
  }, [challengeId, currentUserId, router]);

  return (
    <ActivityFeed
      initialActivities={initialActivities}
      challengeId={challengeId}
      currentUserId={currentUserId}
      currentUsername={currentUsername}
      currentAvatarUrl={currentAvatarUrl}
      isCreator={isCreator}
      isParticipant={isParticipant}
      total={total}
      hasMore={hasMore}
    >
      {children}
    </ActivityFeed>
  );
}
