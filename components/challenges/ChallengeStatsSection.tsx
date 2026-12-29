'use client';

import { Stats } from '@/components/shared/Stats';
import { parseLocalDate, getLocalDateFromISO } from '@/lib/utils/dates';

interface ChallengeStatsSectionProps {
  totalPoints: number;
  startsAt: string;
  endsAt: string | null;
  durationDays: number | null;
  completedDays: number;
  currentStreak: number;
  longestStreak: number;
}

export function ChallengeStatsSection({
  totalPoints,
  startsAt,
  endsAt,
  durationDays,
  completedDays,
  currentStreak,
  longestStreak,
}: ChallengeStatsSectionProps) {
  // Calculate totalDays on CLIENT for correct timezone
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const startDate = parseLocalDate(getLocalDateFromISO(startsAt));
  const rawTotalDays = Math.ceil(
    (today.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)
  ) + 1;

  const isOngoing = endsAt === null;
  const totalDays = isOngoing
    ? Math.max(rawTotalDays, 0)
    : Math.min(Math.max(rawTotalDays, 0), durationDays || 0);

  const daysLeft = Math.max(0, (durationDays || 0) - totalDays);

  return (
    <Stats
      items={[
        { label: 'Points', value: totalPoints.toLocaleString() },
        { label: 'Days in a row', value: currentStreak, note: `longest ${longestStreak}` },
        { label: 'Days done', value: completedDays, note: `of ${totalDays} so far` },
        isOngoing
          ? { label: 'Length', value: 'Open', note: 'no end date' }
          : { label: 'Days left', value: daysLeft, note: `of ${durationDays}` },
      ]}
    />
  );
}
