'use client';

import { useState } from 'react';
import { type ActivityFeedItem, getActivityFeed } from '@/app/actions/activityFeed';
import { FeedItem } from './FeedItem';
import { FeedComposer } from './FeedComposer';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';

interface ActivityFeedProps {
  initialActivities: ActivityFeedItem[];
  challengeId: string;
  currentUserId: string;
  currentUsername: string;
  currentAvatarUrl: string | null;
  isCreator: boolean;
  isParticipant: boolean;
  total: number;
  hasMore: boolean;
  /** Shown between the message box and the messages. */
  children?: React.ReactNode;
}

export function ActivityFeed({
  children,
  initialActivities,
  challengeId,
  currentUserId,
  currentUsername,
  currentAvatarUrl,
  isCreator,
  isParticipant,
  total,
  hasMore: initialHasMore,
}: ActivityFeedProps) {
  const [activities, setActivities] = useState<ActivityFeedItem[]>(initialActivities);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [isLoading, setIsLoading] = useState(false);

  const loadMore = async () => {
    if (isLoading || !hasMore) return;

    setIsLoading(true);
    try {
      const result = await getActivityFeed({
        challengeId,
        limit: 20,
        offset: activities.length,
      });

      if (result.activities) {
        setActivities((prev) => [...prev, ...result.activities]);
        setHasMore(result.hasMore);
      }
    } catch (error) {
      console.error('Error loading more activities:', error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compose box: the cheapest, highest-value social action */}
      {isParticipant && (
        <FeedComposer
          challengeId={challengeId}
          currentUserId={currentUserId}
          currentUsername={currentUsername}
          currentAvatarUrl={currentAvatarUrl}
          onPosted={(activity) => setActivities((prev) => [activity, ...prev])}
        />
      )}

      {children}

      {/* Activity items */}
      <div>
        {activities.filter((a) => a.activity_type !== 'entry_log' || a.comment_count > 0).map((activity) => (
          <FeedItem key={activity.id} activity={activity} currentUserId={currentUserId} />
        ))}
      </div>

      {/* Load more button */}
      {hasMore && (
        <div className="flex justify-center py-4">
          <Button
            variant="outline"
            onClick={loadMore}
            disabled={isLoading}
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Loading...
              </>
            ) : (
              'Show more'
            )}
          </Button>
        </div>
      )}

    </div>
  );
}
