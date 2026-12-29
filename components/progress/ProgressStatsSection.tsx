'use client';

import { Stats } from '@/components/shared/Stats';
import { parseLocalDate, getLocalDateFromISO } from '@/lib/utils/dates';

interface ProgressStatsSectionProps {
  startsAt: string;
  endsAt: string | null;
  durationDays: number | null;
  myCompletedDays: number;
  currentStreak: number;
  longestStreak: number;
  totalPoints: number;
  onetimePoints: number;
  bonusPoints: number;
  rank?: number;
  totalParticipants?: number;
}

export function ProgressStatsSection({
  startsAt,
  endsAt,
  durationDays,
  myCompletedDays,
  currentStreak,
  longestStreak,
  totalPoints,
  onetimePoints,
  bonusPoints,
  rank,
  totalParticipants,
}: ProgressStatsSectionProps) {
  // Calculate totalDays and maxDays on CLIENT for correct timezone
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const challengeStartDate = parseLocalDate(getLocalDateFromISO(startsAt));
  const totalDays = Math.ceil(
    (today.getTime() - challengeStartDate.getTime()) / (1000 * 60 * 60 * 24)
  ) + 1;

  const isOngoing = endsAt === null;
  const maxDays = isOngoing
    ? Math.max(totalDays, 0)
    : Math.min(totalDays, durationDays || 0);

  const completionRate = maxDays > 0 ? Math.round((myCompletedDays / maxDays) * 100) : 0;

  return (
    <div className="mb-8">
      <Stats
        items={[
          ...(rank !== undefined && totalParticipants !== undefined
            ? [{ label: 'Place', value: rank, note: `of ${totalParticipants}` }]
            : []),
          {
            label: 'Points',
            value: totalPoints.toLocaleString(),
            note: `${bonusPoints} bonus${onetimePoints > 0 ? `, ${onetimePoints} one-time` : ''}`,
          },
          { label: 'Days in a row', value: currentStreak, note: `longest ${longestStreak}` },
          { label: 'Days done', value: `${completionRate}%`, note: `${myCompletedDays} of ${maxDays}` },
        ]}
      />
    </div>
  );
}
