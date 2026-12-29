import { Stats } from '@/components/shared/Stats';

interface QuickStatsWidgetProps {
  totalPoints: number;
  longestStreak: number;
  activeStreaksCount: number;
  totalChallenges: number;
}

export function QuickStatsWidget({
  totalPoints,
  longestStreak,
  activeStreaksCount,
  totalChallenges
}: QuickStatsWidgetProps) {
  return (
    <Stats
      items={[
        { label: 'Points', value: totalPoints.toLocaleString() },
        { label: 'Longest streak', value: longestStreak, note: 'days in a row' },
        { label: 'Streaks going', value: activeStreaksCount, note: `of ${totalChallenges}` },
      ]}
    />
  );
}
