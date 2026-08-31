import { createClient } from '@/lib/supabase/server';
import { notFound, redirect } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { format } from 'date-fns';
import Link from 'next/link';
import { Flame, Trophy, UserPlus } from 'lucide-react';
import RemoveParticipantButton from '@/components/challenges/RemoveParticipantButton';

export const revalidate = 0;

// Member roster for a challenge. Visible to every participant (and to anyone
// for public challenges) -- "who am I in this with" is one glance away.
// Creator-only management controls are layered on top instead of gating the
// whole page behind the creator check.
export default async function ParticipantsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/login?redirect=/challenges/${id}/participants`);
  }

  const { data: challenge } = await supabase
    .from('challenges')
    .select('id, name, creator_id, is_public')
    .eq('id', id)
    .single();

  if (!challenge) {
    notFound();
  }

  const isCreator = challenge.creator_id === user.id;

  const { data: myParticipation } = await supabase
    .from('challenge_participants')
    .select('id, status')
    .eq('challenge_id', id)
    .eq('user_id', user.id)
    .single();

  const isActiveParticipant = myParticipation?.status === 'active';

  if (!isCreator && !isActiveParticipant && !challenge.is_public) {
    redirect(`/challenges/${id}`);
  }

  // Roster, best score first (schema-cache workaround: fetch profiles separately)
  const { data: participants } = await supabase
    .from('challenge_participants')
    .select('id, user_id, joined_at, status, current_streak, total_points')
    .eq('challenge_id', id)
    .order('total_points', { ascending: false });

  const userIds = participants?.map((p) => p.user_id) || [];
  const { data: profiles } = userIds.length
    ? await supabase.from('profiles').select('id, username, avatar_url').in('id', userIds)
    : { data: [] as any[] };

  const profileMap = new Map((profiles || []).map((p) => [p.id, p]));

  const members = (participants || []).map((p) => ({
    ...p,
    profile: profileMap.get(p.user_id),
    isCreator: p.user_id === challenge.creator_id,
    isSelf: p.user_id === user.id,
  }));

  // Pending join requests: creator only, private challenges only
  let pendingRequestsCount = 0;
  if (isCreator && !challenge.is_public) {
    const { count } = await supabase
      .from('challenge_join_requests')
      .select('*', { count: 'exact', head: true })
      .eq('challenge_id', id)
      .eq('status', 'pending');
    pendingRequestsCount = count || 0;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Members</h2>
        <p className="text-sm text-muted-foreground">
          Everyone in this challenge, ranked by points
        </p>
      </div>

      {isCreator && !challenge.is_public && (
        <Card className={pendingRequestsCount > 0 ? 'border-amber-500 dark:border-amber-400' : ''}>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-muted-foreground" />
                <CardTitle className="text-base">Pending Join Requests</CardTitle>
              </div>
              {pendingRequestsCount > 0 && (
                <Badge variant="secondary" className="bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                  {pendingRequestsCount} pending
                </Badge>
              )}
            </div>
            <CardDescription>
              {pendingRequestsCount > 0
                ? `${pendingRequestsCount} ${pendingRequestsCount === 1 ? 'person is' : 'people are'} waiting to join`
                : 'No pending requests at the moment'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant={pendingRequestsCount > 0 ? 'default' : 'outline'} size="sm">
              <Link href="/challenges/requests">
                {pendingRequestsCount > 0 ? 'Review Requests' : 'View Request History'}
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {members.length} {members.length === 1 ? 'member' : 'members'}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {members.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">No participants yet</p>
          ) : (
            <div className="space-y-3">
              {members.map((member) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-3 border rounded-lg p-3"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <Avatar className="h-9 w-9">
                      <AvatarImage src={member.profile?.avatar_url || undefined} />
                      <AvatarFallback>
                        {(member.profile?.username || '??').slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {member.profile?.username ? (
                          <Link
                            href={`/profile/${member.profile.username}`}
                            className="font-medium hover:underline truncate"
                          >
                            {member.profile.username}
                          </Link>
                        ) : (
                          <span className="font-medium">Unknown User</span>
                        )}
                        {member.isSelf && (
                          <Badge variant="outline" className="text-xs">You</Badge>
                        )}
                        {member.isCreator && (
                          <Badge variant="secondary" className="text-xs">Creator</Badge>
                        )}
                        {member.status !== 'active' && (
                          <Badge variant="outline" className="text-xs capitalize">
                            {member.status}
                          </Badge>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-3 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Trophy className="h-3 w-3" />
                          {member.total_points || 0} pts
                        </span>
                        <span className="flex items-center gap-1">
                          <Flame className="h-3 w-3" />
                          {member.current_streak || 0} day streak
                        </span>
                        <span className="hidden sm:inline">
                          Joined {format(new Date(member.joined_at), 'MMM d, yyyy')}
                        </span>
                      </div>
                    </div>
                  </div>

                  {isCreator && !member.isCreator && (
                    <RemoveParticipantButton
                      participantId={member.id}
                      participantName={member.profile?.username || 'this user'}
                      challengeId={id}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
