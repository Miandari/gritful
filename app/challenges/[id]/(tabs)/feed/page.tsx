import { createClient } from '@/lib/supabase/server';
import { FeedPageClient } from '@/components/feed/FeedPageClient';
import { getActivityFeed } from '@/app/actions/activityFeed';
import { redirect } from 'next/navigation';

export default async function ChallengeFeedPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const supabase = await createClient();

  // Get current user
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Redirect to login if not authenticated
  if (!user) {
    redirect(`/login?redirect=/challenges/${id}/feed`);
  }

  // Get challenge details
  const { data: challenge } = await supabase
    .from('challenges')
    .select('creator_id, name')
    .eq('id', id)
    .single();

  const isCreator = challenge?.creator_id === user?.id;

  // Check if user is participant
  const { data: participant } = await supabase
    .from('challenge_participants')
    .select('id, status')
    .eq('challenge_id', id)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .single();

  const isParticipant = !!participant;

  // Get activity feed and the viewer's profile (for the compose box)
  const [feedResult, { data: myProfile }] = await Promise.all([
    getActivityFeed({ challengeId: id, limit: 20, offset: 0 }),
    supabase.from('profiles').select('username, avatar_url').eq('id', user.id).single() as any,
  ]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-lg font-semibold">Activity Feed</h2>
          <p className="text-sm text-muted-foreground">
            See what everyone is up to in this challenge
          </p>
        </div>
      </div>

      {/* Activity Feed (always mounted so mark-as-read runs even when empty) */}
      <FeedPageClient
        initialActivities={feedResult.activities || []}
        challengeId={id}
        currentUserId={user.id}
        currentUsername={myProfile?.username || 'You'}
        currentAvatarUrl={myProfile?.avatar_url || null}
        isCreator={isCreator}
        isParticipant={isParticipant}
        total={feedResult.total || 0}
        hasMore={feedResult.hasMore || false}
      />
    </div>
  );
}
