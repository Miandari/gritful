'use client';

import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { EndedNotice } from '@/components/challenges/EndedNotice';
import { DayCalendar } from '@/components/progress/DayCalendar';
import { Stats } from '@/components/shared/Stats';
import { PrivateNote } from '@/components/today/PrivateNote';
import { TaskRow } from '@/components/today/TaskRow';
import { useDays, type TodayChallenge } from '@/lib/hooks/useDays';
import { useEntryDate, useToday } from '@/lib/hooks/useToday';
import { getDisplayStreak, parseLocalDate } from '@/lib/utils/dates';
import { shiftDate } from '@/lib/utils/streaks';

interface MyDaysProps {
  challenge: TodayChallenge;
  today: string;
  timezone?: string;
  points: number;
  longestStreak: number;
  /** False once the challenge is over and nothing can be filled in any more. */
  canChange: boolean;
  /** The day to open on, from a link. */
  initialDay?: string;
}

/** All of your days in one challenge. Pick one to see or change it, just as on Today. */
export function MyDays({ challenge: c, today: initialToday, timezone, points, longestStreak, canChange, initialDay }: MyDaysProps) {
  const now = useToday(initialToday);
  const [isTyping, setIsTyping] = useState(false);
  const today = useEntryDate(now, isTyping);
  const challenges = useMemo(() => [c], [c]);
  const { log, dailyTasks, counts, dayLevel, previousValue, longTasks } = useDays(challenges, today, timezone);

  const last = c.lastDay && c.lastDay < today ? c.lastDay : today;
  const [picked, setPicked] = useState<string | null>(initialDay && counts(c, initialDay) && initialDay <= last ? initialDay : null);
  const day = picked ?? last;

  let done = 0;
  let total = 0;
  for (let d = last; d >= c.firstDay; d = shiftDate(d, -1)) {
    total++;
    if (dayLevel(c, d) === 1) done++;
  }

  const isLocked = !canChange || (day < now && c.locksPastDays);
  const long = day === today && !c.ended && canChange ? longTasks(c) : [];
  const tasks = dailyTasks(c, day);

  return (
    <div onFocus={(e) => setIsTyping(e.target.matches('input, textarea'))} onBlur={() => setIsTyping(false)}>
      <Stats
        items={[
          { label: 'Days done', value: done, note: `of ${total}` },
          {
            label: 'Days in a row',
            value: log.streakOf(c.participationId) ?? getDisplayStreak(c.currentStreak, c.entries, today),
            note: `longest ${longestStreak}`,
          },
          { label: 'Points', value: points.toLocaleString('en-US') },
        ]}
      />
      {c.ended && (
        <div className="mt-6">
          <EndedNotice
            challenge={{ id: c.id, ends_at: c.ended.ends_at, ended_at: c.ended.ended_at, lock_entries_after_day: c.locksPastDays }}
            challengeState={c.ended.state}
          />
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 items-start gap-x-12 gap-y-8 md:grid-cols-[19rem_1fr]">
        <DayCalendar
          from={parseLocalDate(c.firstDay)}
          to={parseLocalDate(last)}
          selected={day}
          onSelect={(date) => setPicked(date === today ? null : date)}
          statusOf={(d) => {
            const date = format(d, 'yyyy-MM-dd');
            if (!counts(c, date) || date > last) return 'outside';
            const level = dayLevel(c, date);
            return level === 1 ? 'completed' : level ? 'partial' : date === today ? 'today' : 'missed';
          }}
        />
        <section aria-live="polite">
          <h2 className="text-2xl">{day === today ? 'Today' : format(parseLocalDate(day), 'EEEE, MMMM d')}</h2>
          {isLocked && canChange && <p className="mt-1 text-sm text-muted-foreground">Past days are final in this challenge.</p>}
          <ul className="mt-2">
            {tasks.map((task) => (
              <TaskRow
                key={`${day}-${task.id}`}
                task={task}
                value={log.valuesOf(c.participationId, day)[task.id]}
                previous={previousValue(c, task, day)}
                when={day === today ? undefined : format(parseLocalDate(day), 'EEEE, MMMM d')}
                aside={task.required ? undefined : 'If you like'}
                isLocked={isLocked}
                onChange={(value, typing) => log.setValues(c.participationId, day, { [task.id]: value }, typing)}
              />
            ))}
            {long.map(({ task, long: which, value, aside, previous }) => (
              <TaskRow
                key={`${which.period}-${task.id}`}
                task={task}
                value={value}
                previous={previous}
                aside={aside}
                onChange={(next, typing) => log.setTask(c.participationId, which, next, typing)}
              />
            ))}
          </ul>
          {!isLocked && tasks.length > 0 && (
            <PrivateNote
              key={day}
              note={log.noteOf(c.participationId, day)}
              onChange={(note) => log.setNote(c.participationId, day, note)}
            />
          )}
        </section>
      </div>
    </div>
  );
}
