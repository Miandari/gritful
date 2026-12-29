import { redirect } from 'next/navigation';
import { unstable_cache } from 'next/cache';
import { getChallengePreview } from '@/app/actions/challengePreview';
import { InvitePage, InviteProblem } from '@/components/invite/InvitePage';
import { createClient } from '@/lib/supabase/server';
import { getTodayDateString } from '@/lib/utils/dates';

const getCachedPreview = unstable_cache(
  getChallengePreview,
  ['challenge-preview'],
  { revalidate: 300 }
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  try {
    const preview = await getCachedPreview(id);
    if (!preview) return { title: 'Gritful' };
    const desc =
      preview.description ||
      `A ${preview.duration_days ? preview.duration_days + '-day' : 'ongoing'} challenge with ${preview.participantCount} participants`;
    return {
      title: `Join "${preview.name}" on Gritful`,
      description: desc,
      openGraph: {
        title: `Join "${preview.name}" on Gritful`,
        description: desc,
        url: `https://www.gritful.app/challenges/${id}/join`,
        siteName: 'Gritful',
        type: 'website' as const,
      },
    };
  } catch {
    return { title: 'Gritful' };
  }
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const { data: mine } = await supabase
      .from('challenge_participants')
      .select('id')
      .eq('challenge_id', id)
      .eq('user_id', user.id)
      .maybeSingle();
    if (mine) redirect(`/challenges/${id}`);
  }

  // Private and missing challenges look the same here, on purpose.
  const preview = await getCachedPreview(id).catch(() => undefined);
  if (preview === undefined) {
    return <InviteProblem title="This did not load" text="Check your connection and open the link again." />;
  }
  if (!preview) {
    return (
      <InviteProblem title="This challenge is private or gone" text="If someone invited you, ask them for their invite link." />
    );
  }
  if (preview.ends_at && preview.ends_at.slice(0, 10) < getTodayDateString()) {
    return (
      <InviteProblem title="This challenge has ended" text="You can still start one of your own, or join one that is running." />
    );
  }

  return (
    <InvitePage
      path={`/challenges/${id}/join`}
      challenge={{ ...preview, id }}
      creatorName={preview.creator.username}
      people={preview.participantCount}
      isSignedIn={Boolean(user)}
      hasAsked={false}
      isOpen
    />
  );
}
