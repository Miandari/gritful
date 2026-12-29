'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { format } from 'date-fns';
import DailyEntryForm from '@/components/daily-entry/DailyEntryForm';
import { DateSelector } from '@/components/challenges/DateSelector';
import { parseLocalDate, getLocalDateFromISO } from '@/lib/utils/dates';

interface OnetimeCompletion {
  task_id: string;
  completed_at: string;
  value: any;
}

interface PeriodicCompletion {
  task_id: string;
  frequency: 'weekly' | 'monthly';
  period_start: string;
  period_end: string;
  completed_at: string;
  value: any;
}

interface EntriesClientProps {
  challenge: any;
  participantId: string;
  entries: any[];
  onetimeCompletions: OnetimeCompletion[];
  periodicCompletions: PeriodicCompletion[];
  challengeStartDateISO: string;  // Raw ISO timestamp from database
  challengeEndDateISO: string | null;  // Raw ISO timestamp from database
}

export default function EntriesClient({
  challenge,
  participantId,
  entries,
  onetimeCompletions,
  periodicCompletions,
  challengeStartDateISO,
  challengeEndDateISO,
}: EntriesClientProps) {
  // Convert ISO timestamps to local dates ON THE CLIENT for correct user timezone
  // This must happen on client because server (Vercel) runs in UTC
  const challengeStartDate = parseLocalDate(getLocalDateFromISO(challengeStartDateISO));
  const challengeEndDate = challengeEndDateISO
    ? parseLocalDate(getLocalDateFromISO(challengeEndDateISO))
    : new Date(2099, 11, 31); // Far future for ongoing challenges
  const searchParams = useSearchParams();
  const dateParam = searchParams.get('date');

  // Validate URL date parameter: must be valid YYYY-MM-DD
  const isValidDateParam = (param: string | null): boolean => {
    if (!param || !/^\d{4}-\d{2}-\d{2}$/.test(param)) return false;
    const [y, m, d] = param.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
  };

  // Clamp initial selectedDate: yield to valid URL params, then clamp to challenge bounds
  const getInitialDate = (): string => {
    if (dateParam && isValidDateParam(dateParam)) return dateParam;
    const today = format(new Date(), 'yyyy-MM-dd');
    const startStr = getLocalDateFromISO(challengeStartDateISO);
    const endStr = challengeEndDateISO ? getLocalDateFromISO(challengeEndDateISO) : null;
    if (today < startStr) return startStr;
    if (endStr && today > endStr) return endStr;
    return today;
  };

  const [selectedDate, setSelectedDate] = useState<string | null>(getInitialDate());

  const entryMap = new Map(entries.map(e => [e.entry_date, e]));
  const selectedEntry = selectedDate ? entryMap.get(selectedDate) : null;

  const isToday = selectedDate === format(new Date(), 'yyyy-MM-dd');

  // Check if selected date is outside challenge bounds
  const isBeforeStart = selectedDate
    ? parseLocalDate(selectedDate) < challengeStartDate
    : false;
  const isAfterEnd = selectedDate && challengeEndDateISO
    ? parseLocalDate(selectedDate) > challengeEndDate
    : false;
  const isLate = selectedEntry?.submitted_at && selectedEntry?.is_completed && selectedEntry?.entry_date &&
    (() => {
      const submittedDate = new Date(selectedEntry.submitted_at);
      const submittedDateStr = `${submittedDate.getFullYear()}-${String(submittedDate.getMonth() + 1).padStart(2, '0')}-${String(submittedDate.getDate()).padStart(2, '0')}`;
      return submittedDateStr > selectedEntry.entry_date;
    })();

  return (
    <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-[19rem_1fr]">
      {/* Date Selector */}
      <div>
        <DateSelector
          challengeStartDate={challengeStartDate}
          challengeEndDate={challengeEndDate}
          entries={entries}
          periodicCompletions={periodicCompletions}
          metrics={challenge.metrics || []}
          onDateSelect={setSelectedDate}
          selectedDate={selectedDate}
        />
      </div>

      {/* Entry Form */}
      <div>
        {selectedDate ? (
          isBeforeStart ? (
            <Card>
              <CardContent className="p-12 text-center text-muted-foreground">
                <p className="font-medium mb-1">Challenge had not started on this date</p>
                <p className="text-sm">Tracking begins on {format(challengeStartDate, 'MMMM d, yyyy')}</p>
              </CardContent>
            </Card>
          ) : isAfterEnd ? (
            <Card>
              <CardContent className="p-12 text-center text-muted-foreground">
                <p className="font-medium mb-1">Challenge had already ended on this date</p>
                <p className="text-sm">Challenge ended on {format(challengeEndDate, 'MMMM d, yyyy')}</p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <CardTitle>
                    {format(parseLocalDate(selectedDate), 'EEEE, MMMM d')}
                  </CardTitle>
                  <p className="text-sm text-muted-foreground">
                    {selectedEntry?.is_completed
                      ? `${isLate ? 'Done, logged late' : 'Done'} \u00b7 ${(selectedEntry.points_earned || 0) + (selectedEntry.bonus_points || 0)} points`
                      : isToday
                        ? 'Still open'
                        : 'Not done'}
                  </p>
                </div>
              </CardHeader>
              <CardContent>
                <DailyEntryForm
                  key={selectedDate}
                  challenge={challenge}
                  participationId={participantId}
                  existingEntry={selectedEntry || null}
                  targetDate={selectedDate}
                  onetimeCompletions={onetimeCompletions}
                  periodicCompletions={periodicCompletions}
                />
              </CardContent>
            </Card>
          )
        ) : (
          <Card>
            <CardContent className="p-12 text-center text-muted-foreground">
              Pick a day to see it
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
