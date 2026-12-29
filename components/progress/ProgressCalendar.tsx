'use client';

import { format } from 'date-fns';
import { DayCalendar } from '@/components/progress/DayCalendar';
import {
  getDayStatus,
  DailyEntry,
  PeriodicCompletion,
  ChallengeMetric,
} from '@/lib/utils/calendarStatus';
import { parseLocalDate, getLocalDateFromISO } from '@/lib/utils/dates';

interface ProgressCalendarProps {
  entries: DailyEntry[];
  periodicCompletions?: PeriodicCompletion[];
  metrics?: ChallengeMetric[];
  challengeStartDateISO: string;  // Raw ISO timestamp from database
  challengeEndDateISO: string | null;  // Raw ISO timestamp from database
}

export function ProgressCalendar({
  entries,
  periodicCompletions = [],
  metrics = [],
  challengeStartDateISO,
  challengeEndDateISO,
}: ProgressCalendarProps) {
  // Convert ISO timestamps to local dates ON THE CLIENT for correct user timezone
  const challengeStartDate = parseLocalDate(getLocalDateFromISO(challengeStartDateISO));
  const challengeEndDate = challengeEndDateISO
    ? parseLocalDate(getLocalDateFromISO(challengeEndDateISO))
    : new Date(2099, 11, 31);
  const entryMap = new Map(entries.map((entry) => [entry.entry_date, entry]));
  const entryFor = (day: Date) => entryMap.get(format(day, 'yyyy-MM-dd')) || null;

  return (
    <DayCalendar
      from={challengeStartDate}
      to={challengeEndDate}
      statusOf={(day) =>
        getDayStatus({
          day,
          challengeStartDate,
          challengeEndDate,
          dailyEntry: entryFor(day),
          periodicCompletions,
          metrics,
        })
      }
      pointsOf={(day) => {
        const entry = entryFor(day);
        return entry ? (entry.points_earned || 0) + (entry.bonus_points || 0) : null;
      }}
    />
  );
}
