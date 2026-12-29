'use client';

import { format } from 'date-fns';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
    <>
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-foreground">Today&apos;s Tasks</h1>
        <p className="mt-2 text-muted-foreground">{todayFormatted}</p>
      </div>

      {activeChallenges.length > 0 && (
        <div className="mb-6 grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>Active Challenges</CardDescription>
              <CardTitle className="text-2xl">{activeChallenges.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>Completed Today</CardDescription>
              <CardTitle className="text-2xl">
                {completedTodayCount}/{activeChallenges.length}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>Streaks going</CardDescription>
              <CardTitle className="text-2xl">{liveStreaks}</CardTitle>
            </CardHeader>
          </Card>
        </div>
      )}
    </>
  );
}
