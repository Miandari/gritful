'use client';

import { useMemo } from 'react';
import { dayKey, taskKey, useDayLog, type LongTask } from '@/lib/hooks/useDayLog';
import { levelOf, type Level, type Task } from '@/lib/today/tasks';
import type { ChallengeStateResult } from '@/lib/utils/challengeState';
import { getLocalDateFromISOWithTimezone, parseLocalDate } from '@/lib/utils/dates';
import { getDeadlineText } from '@/lib/utils/deadlines';
import { getPeriodForDate } from '@/lib/utils/periods';
import { getDailyMetrics, hasMetricValue, isMetricActiveOn, scoreDailyEntry } from '@/lib/utils/scoring';
import { shiftDate } from '@/lib/utils/streaks';

interface Entry {
  entry_date: string;
  metric_data: Record<string, any> | null;
  is_completed: boolean;
  notes: string | null;
  updated_at: string;
}

interface Completion {
  task_id: string;
  period_start?: string;
  value: any;
  completed_at: string;
}

export interface TodayChallenge {
  id: string;
  participationId: string;
  name: string;
  tasks: Task[];
  /** First and last day that count for this person. */
  firstDay: string;
  lastDay: string | null;
  startDay: string;
  durationDays: number | null;
  locksPastDays: boolean;
  currentStreak: number;
  /** Set once the challenge is over and only missed days can still be filled in. */
  ended: { ends_at: string | null; ended_at: string | null; state: ChallengeStateResult } | null;
  /** The latest entries, newest first. */
  entries: Entry[];
  periodic: Completion[];
  onetime: Completion[];
}

export const PAST_DAYS = 7;

/**
 * What every day of these challenges looks like, with changes that are still
 * being saved, and the ways to change them. Today and My days both use this, so
 * a mark means the same in either place.
 */
export function useDays(challenges: TodayChallenge[], today: string, timezone?: string) {
  const stored = useMemo(() => {
    const days: Parameters<typeof useDayLog>[0]['days'] = {};
    const tasks: Record<string, any> = {};
    for (const c of challenges) {
      for (const e of c.entries) {
        days[dayKey(c.participationId, e.entry_date)] = {
          values: e.metric_data || {},
          note: e.notes || '',
          at: Date.parse(e.updated_at) || 0,
        };
      }
      for (const done of [...c.periodic, ...c.onetime]) {
        tasks[taskKey(c.participationId, done.task_id, done.period_start || '')] = done.value ?? true;
      }
    }
    return { days, tasks };
  }, [challenges]);

  const log = useDayLog(stored);

  /* ---- what each day looks like ---- */
  const dailyTasks = (c: TodayChallenge, date: string) =>
    getDailyMetrics(c.tasks).filter((t) => isMetricActiveOn(t, date, timezone));
  const counts = (c: TodayChallenge, date: string) => date >= c.firstDay && (!c.lastDay || date <= c.lastDay);
  const dayLevel = (c: TodayChallenge, date: string): Level => {
    const tasks = dailyTasks(c, date);
    const values = log.valuesOf(c.participationId, date);
    if (scoreDailyEntry(tasks, values, {}, 0).isCompleted) return 1;
    return tasks.some((t) => levelOf(t, values[t.id]) > 0) ? 0.5 : 0;
  };
  /** Days before this one that may hold a value, newest first. */
  const daysBefore = (c: TodayChallenge, date: string) => {
    const recent = Array.from({ length: PAST_DAYS }, (_, i) => shiftDate(today, -1 - i));
    return [...new Set([...recent, ...c.entries.map((e) => e.entry_date)])].filter((d) => d < date).sort().reverse();
  };
  const previousValue = (c: TodayChallenge, task: Task, date: string) => {
    const day = daysBefore(c, date).find((d) => hasMetricValue(log.valuesOf(c.participationId, d)[task.id]));
    return day && log.valuesOf(c.participationId, day)[task.id];
  };

  /* ---- weekly, monthly and one-time tasks ---- */
  const longTasks = (c: TodayChallenge) =>
    c.tasks.flatMap((task) => {
      const { frequency } = task;
      if (frequency !== 'weekly' && frequency !== 'monthly' && frequency !== 'onetime') return [];
      if (frequency !== 'onetime' && !isMetricActiveOn(task, today, timezone)) return [];
      const period = frequency === 'onetime' ? '' : getPeriodForDate(frequency, parseLocalDate(today)).key;
      const value = log.taskValue(c.participationId, task.id, period);
      if (frequency === 'onetime') {
        // Done on an earlier day: nothing left to do or to undo here.
        const done = c.onetime.find((d) => d.task_id === task.id);
        const doneOn = done && (timezone ? getLocalDateFromISOWithTimezone(done.completed_at, timezone) : done.completed_at.slice(0, 10));
        if (doneOn && doneOn < today) return [];
      }
      const aside =
        frequency === 'weekly' ? 'This week' : frequency === 'monthly' ? 'This month' : getDeadlineText(task.deadline) || 'Once';
      const previous = c.periodic.find((d) => d.task_id === task.id && d.period_start !== period)?.value;
      return [{ task, long: { id: task.id, frequency, period } as LongTask, value, aside, previous }];
    });

  /** A challenge with only weekly or one-time tasks is done when those are. */
  const todayLevel = (c: TodayChallenge): Level => {
    if (dailyTasks(c, today).length) return dayLevel(c, today);
    const levels = longTasks(c).map((t) => levelOf(t.task, t.value));
    return levels.every((l) => l === 1) ? 1 : levels.some((l) => l > 0) ? 0.5 : 0;
  };

  return { log, dailyTasks, counts, dayLevel, daysBefore, previousValue, longTasks, todayLevel };
}
