'use client';

import { format } from 'date-fns';
import { DayCalendar } from '@/components/progress/DayCalendar';
import {
  getDayStatus,
  DailyEntry,
  PeriodicCompletion,
  ChallengeMetric,
} from '@/lib/utils/calendarStatus';

interface DateSelectorProps {
  challengeStartDate: Date;
  challengeEndDate: Date;
  entries: DailyEntry[];
  periodicCompletions?: PeriodicCompletion[];
  metrics?: ChallengeMetric[];
  onDateSelect: (date: string) => void;
  selectedDate: string | null;
}

export function DateSelector({
  challengeStartDate,
  challengeEndDate,
  entries,
  periodicCompletions = [],
  metrics = [],
  onDateSelect,
  selectedDate,
}: DateSelectorProps) {
  const entryMap = new Map(entries.map((entry) => [entry.entry_date, entry]));

  return (
    <DayCalendar
      from={challengeStartDate}
      to={challengeEndDate}
      selected={selectedDate}
      onSelect={onDateSelect}
      statusOf={(day) =>
        getDayStatus({
          day,
          challengeStartDate,
          challengeEndDate,
          dailyEntry: entryMap.get(format(day, 'yyyy-MM-dd')) || null,
          periodicCompletions,
          metrics,
        })
      }
    />
  );
}
