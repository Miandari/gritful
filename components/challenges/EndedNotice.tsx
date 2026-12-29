'use client';

import Link from 'next/link';
import { format } from 'date-fns';
import type { ChallengeStateResult } from '@/lib/utils/challengeState';
import { getLocalDateFromISO, parseLocalDate } from '@/lib/utils/dates';

interface EndedNoticeProps {
  challenge: {
    id: string;
    ends_at: string | null;
    ended_at?: string | null;
    lock_entries_after_day?: boolean | null;
  };
  challengeState: ChallengeStateResult;
}

/**
 * Shown in place of today's form once a challenge has ended. There is no
 * "today" to log any more, but missed days can be filled in for a while.
 */
export function EndedNotice({ challenge, challengeState }: EndedNoticeProps) {
  const end = challenge.ended_at || challenge.ends_at;
  const endedOn = end ? format(parseLocalDate(getLocalDateFromISO(end)), 'MMMM d') : null;
  const openUntil =
    challengeState.isEntryAllowed && !challenge.lock_entries_after_day && challengeState.gracePeriodEndsAt
      ? format(new Date(challengeState.gracePeriodEndsAt), 'MMMM d')
      : null;

  return (
    <p className="text-muted-foreground">
      This challenge ended{endedOn ? ` on ${endedOn}` : ''}.{' '}
      {openUntil ? (
        <>
          You can still{' '}
          <Link href={`/challenges/${challenge.id}/entries`} className="text-foreground underline underline-offset-4">
            fill in days you missed
          </Link>{' '}
          until {openUntil}.
        </>
      ) : (
        <Link href={`/challenges/${challenge.id}/progress`} className="text-foreground underline underline-offset-4">
          See how everyone did
        </Link>
      )}
    </p>
  );
}
