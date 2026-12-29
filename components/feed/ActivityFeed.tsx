'use client';

import { useState } from 'react';
import { type ActivityFeedItem, getActivityFeed } from '@/app/actions/activityFeed';
import { FeedItem } from './FeedItem';
import { FeedComposer } from './FeedComposer';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
}

export function ActivityFeed({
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

      {/* Empty state */}
      {activities.length === 0 && (
        <Card>
          <CardHeader>
            <CardTitle>No activity yet</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              {isParticipant
                ? 'Post a message above or complete your daily entry to get things started.'
                : 'Activity from challenge participants will appear here once they start logging entries.'}
            </p>
          </CardContent>
        </Card>
      )}

      {/* Activity items */}
      <div>
        {activities.map((activity) => (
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
