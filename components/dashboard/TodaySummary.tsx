'use client';

import { format } from 'date-fns';
import { getDisplayStreak, parseLocalDate } from '@/lib/utils/dates';
import { useToday } from '@/lib/hooks/useToday';

interface TodaySummaryProps {
  activeChallenges: {
    participation_id: string;
    current_streak: number;
  }[];
  recentEntriesMap: Record<string, any[]>;
}

export function TodaySummary({ activeChallenges, recentEntriesMap }: TodaySummaryProps) {
  const todayDate = useToday();
  const todayFormatted = format(parseLocalDate(todayDate), 'EEEE, MMMM d, yyyy');

  // Count completed entries for today (in user's timezone)
  const completedTodayCount = activeChallenges.filter((challenge) => {
    const entries = recentEntriesMap[challenge.participation_id] || [];
    return entries.some(
      (entry) => entry.entry_date === todayDate && entry.is_completed
    );
  }).length;

  // Adding up the lengths of separate streaks says nothing; count the live ones.
  const liveStreaks = activeChallenges.filter(
    (challenge) =>
      getDisplayStreak(
        challenge.current_streak,
        recentEntriesMap[challenge.participation_id] || [],
        todayDate
      ) > 0
  ).length;

  return (
    <div className="mb-6">
      <h1 className="text-3xl">Today</h1>
      <p className="mt-1 text-muted-foreground">
        {todayFormatted}
        {activeChallenges.length > 0 &&
          ` \u00b7 ${completedTodayCount} of ${activeChallenges.length} done \u00b7 ${liveStreaks} ${liveStreaks === 1 ? 'streak' : 'streaks'} going`}
      </p>
    </div>
  );
}
