import { redirect } from 'next/navigation';
import { getInviteLinkByToken } from '@/app/actions/inviteLinks';
import { InvitePage, InviteProblem } from '@/components/invite/InvitePage';

interface PageProps {
  params: Promise<{ token: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { token } = await params;
  try {
    const result = await getInviteLinkByToken(token);
    if (!result.success || !result.challenge) {
      return { title: 'Gritful' };
    }
    const challenge = result.challenge;
    const desc =
      challenge.description ||
      `A ${challenge.duration_days ? challenge.duration_days + '-day' : 'ongoing'} challenge with ${challenge.participantCount} participants`;
    return {
      title: `Join "${challenge.name}" on Gritful`,
      description: desc,
      openGraph: {
        title: `Join "${challenge.name}" on Gritful`,
        description: desc,
        url: `https://www.gritful.app/invite/${token}`,
        siteName: 'Gritful',
        type: 'website' as const,
      },
    };
  } catch {
    return { title: 'Gritful' };
  }
}

export default async function Page({ params }: PageProps) {
  const { token } = await params;
  const result = await getInviteLinkByToken(token);

  if (!result.success || !result.challenge) {
    return 'challengeEnded' in result && result.challengeEnded ? (
      <InviteProblem title="This challenge has ended" text="You can still start one of your own, or join one that is running." />
    ) : (
      <InviteProblem title="This link does not work any more" text="Ask the person who sent it for a new one." />
    );
  }

  const { challenge, link, isAlreadyMember, hasPendingRequest, isAuthenticated } = result;
  if (isAlreadyMember) redirect(`/challenges/${challenge.id}`);

  return (
    <InvitePage
      path={`/invite/${token}`}
      token={token}
      challenge={challenge}
      creatorName={challenge.creator?.username || 'Someone'}
      people={challenge.participantCount}
      isSignedIn={Boolean(isAuthenticated)}
      hasAsked={Boolean(hasPendingRequest)}
      isOpen={Boolean(link?.auto_admit)}
    />
  );
}
