import { notFound } from 'next/navigation';
import { getActivityFeed } from '@/app/actions/activityFeed';
import { getChallengeMessages } from '@/app/actions/challengeMessages';
import { AboutChallenge } from '@/components/challenges/AboutChallenge';
import { GroupBoard, type Member } from '@/components/challenges/GroupBoard';
import { PostUpdateButton } from '@/components/challenges/PostUpdateButton';
import { UpdatesPageClient } from '@/components/challenges/UpdatesPageClient';
import { UpcomingCountdown } from '@/components/challenges/UpcomingCountdown';
import { FeedPageClient } from '@/components/feed/FeedPageClient';
import { createClient } from '@/lib/supabase/server';
import { dayIn, getTimezone } from '@/lib/today/load';
import type { Level } from '@/lib/today/tasks';
import { getChallengeState } from '@/lib/utils/challengeState';
import { getTodayDateString, getTodayDateStringWithTimezone } from '@/lib/utils/dates';
import { hasMetricValue } from '@/lib/utils/scoring';
import { shiftDate } from '@/lib/utils/streaks';

const WEEK = 7;

export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: challenge } = (await supabase.from('challenges').select('*').eq('id', id).single()) as any;
  if (!challenge) notFound();
  const { data: creator } = (await supabase
    .from('profiles')
    .select('username')
    .eq('id', challenge.creator_id)
    .maybeSingle()) as any;
  const isCreator = Boolean(user) && challenge.creator_id === user?.id;
  const about = <AboutChallenge challenge={challenge} creatorName={creator?.username || null} isCreator={isCreator} />;

  const { data: people } = (await supabase
    .from('challenge_participants')
    .select('id, user_id, total_points, joined_at')
    .eq('challenge_id', id)
    .eq('status', 'active')) as any;
  if (!user || !people?.some((p: any) => p.user_id === user.id)) return about;

  const timezone = await getTimezone(supabase, user.id);
  const dayOf = dayIn(timezone);
  const today = timezone ? getTodayDateStringWithTimezone(timezone) : getTodayDateString();
  if (getChallengeState(challenge, new Date(), timezone).state === 'upcoming') {
    return (
      <>
        <UpcomingCountdown startsAt={challenge.starts_at} />
        <div className="mt-8">{about}</div>
      </>
    );
  }

  const [{ data: profiles }, { data: entries }, { data: posts }, feed, updates] = (await Promise.all([
    supabase.from('profiles').select('id, username, avatar_url').in('id', people.map((p: any) => p.user_id)),
    supabase
      .from('daily_entries')
      .select('participant_id, entry_date, is_completed, metric_data')
      .in('participant_id', people.map((p: any) => p.id))
      .gte('entry_date', shiftDate(today, -2 * WEEK)),
    // Posts about finished days, for cheering. Two days cover every timezone.
    supabase
      .from('challenge_activity_feed')
      .select('id, user_id, metadata')
      .eq('challenge_id', id)
      .eq('activity_type', 'entry_log')
      .gte('created_at', new Date(Date.parse(shiftDate(today, -1))).toISOString()),
    getActivityFeed({ challengeId: id, limit: 20, offset: 0 }),
    getChallengeMessages({ challengeId: id, limit: 20, offset: 0 }),
  ])) as any[];

  const postIds = (posts || []).map((p: any) => p.id);
  const { data: cheers } = postIds.length
    ? ((await supabase
        .from('activity_reactions')
        .select('activity_id')
        .eq('user_id', user.id)
        .eq('reaction_type', 'cheer')
        .in('activity_id', postIds)) as any)
    : { data: [] };
  const cheered = new Set((cheers || []).map((c: any) => c.activity_id));

  const profileOf = new Map<string, any>((profiles || []).map((p: any) => [p.id, p]));
  const entryOf = new Map<string, any>((entries || []).map((e: any) => [`${e.participant_id}|${e.entry_date}`, e]));
  const startDay = dayOf(challenge.starts_at);
  const endDay = challenge.ended_at || challenge.ends_at ? dayOf(challenge.ended_at || challenge.ends_at) : null;

  const levelOn = (p: any, date: string): Level | null => {
    const entry = entryOf.get(`${p.id}|${date}`);
    if (entry?.is_completed) return 1;
    if (entry && Object.values(entry.metric_data || {}).some(hasMetricValue)) return 0.5;
    return date < startDay || date < dayOf(p.joined_at) || (endDay && date > endDay) ? null : 0;
  };

  const members: Member[] = people
    .map((p: any): Member => {
      const isMe = p.user_id === user.id;
      const post = (posts || []).find((x: any) => x.user_id === p.user_id && x.metadata?.entry_date === today);
      return {
        participantId: p.id,
        username: profileOf.get(p.user_id)?.username || 'Someone',
        points: p.total_points || 0,
        isMe,
        week: Array.from({ length: WEEK }, (_, i) => levelOn(p, shiftDate(today, i - WEEK))),
        today: levelOn(p, today),
        cheer: post && !isMe ? { activityId: post.id, isGiven: cheered.has(post.id) } : null,
      };
    })
    .sort((a: Member, b: Member) => Number(b.isMe) - Number(a.isMe) || b.points - a.points);

  // One line of news: who is doing better than the week before.
  const doneDays = (p: any, from: number) =>
    Array.from({ length: WEEK }, (_, i) => levelOn(p, shiftDate(today, from - i))).filter((l) => l === 1).length;
  const better = people
    .filter((p: any) => p.user_id !== user.id && levelOn(p, shiftDate(today, -2 * WEEK + 1)) !== null)
    .map((p: any) => ({ name: profileOf.get(p.user_id)?.username, now: doneDays(p, 0), before: doneDays(p, -WEEK) }))
    .filter((p: any) => p.name && p.now >= 2 && p.now > p.before)
    .sort((a: any, b: any) => b.now - b.before - (a.now - a.before))
    .slice(0, 2);
  const doneToday = members.filter((m) => m.today === 1).length;
  const news = better.length
    ? better.map((p: any) => `${p.name} is at ${p.now} days this week, up from ${p.before}.`).join(' ')
    : members.length > 1 && doneToday > 0 && (!endDay || today <= endDay)
      ? `${doneToday} of ${members.length} are done for today.`
      : null;

  const me = profileOf.get(user.id);
  return (
    <div className="max-w-2xl">
      <GroupBoard challengeId={id} members={members} />
      {members.length === 1 ? (
        <p className="mt-5 text-muted-foreground">It is just you so far. Send someone the link with Invite.</p>
      ) : (
        news && <p className="mt-5">{news}</p>
      )}

      <section id="messages" className="mt-12 scroll-mt-6">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-2xl">Messages</h2>
          {isCreator && <PostUpdateButton challengeId={id} participantCount={members.length} />}
        </div>
        <FeedPageClient
          initialActivities={feed.activities || []}
          challengeId={id}
          currentUserId={user.id}
          currentUsername={me?.username || 'You'}
          currentAvatarUrl={me?.avatar_url || null}
          isCreator={isCreator}
          isParticipant
          total={feed.total || 0}
          hasMore={feed.hasMore || false}
        >
          {updates.messages?.length > 0 && (
            <div className="mt-2">
              <UpdatesPageClient
                initialMessages={updates.messages}
                challengeId={id}
                currentUserId={user.id}
                isCreator={isCreator}
                total={updates.total || 0}
                hasMore={updates.hasMore || false}
              />
            </div>
          )}
        </FeedPageClient>
      </section>

      <details className="mt-12 border-t pt-4">
        <summary className="flex min-h-11 cursor-pointer items-center font-serif text-2xl font-semibold tracking-tight">
          About this challenge
        </summary>
        <div className="mt-2">{about}</div>
      </details>
    </div>
  );
}
