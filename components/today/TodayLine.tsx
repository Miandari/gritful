'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { EndedNotice } from '@/components/challenges/EndedNotice';
import { DayDot } from '@/components/shared/DayDot';
import { TaskRow } from '@/components/today/TaskRow';
import { dayKey, taskKey, useDayLog, type LongTask } from '@/lib/hooks/useDayLog';
import { useKeptToday } from '@/lib/hooks/useKeptToday';
import { useEntryDate, useToday } from '@/lib/hooks/useToday';
import { levelOf, repeatable, type Level, type Task } from '@/lib/today/tasks';
import type { ChallengeStateResult } from '@/lib/utils/challengeState';
import type { DayStatus } from '@/lib/utils/calendarStatus';
import { getDisplayStreak, getLocalDateFromISOWithTimezone, parseLocalDate } from '@/lib/utils/dates';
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

interface TodayLineProps {
  challenges: TodayChallenge[];
  upcoming: { id: string; name: string; startDay: string }[];
  today: string;
  timezone?: string;
  /** The page came from the phone and may be a little behind. */
  isKept: boolean;
}

const PAST_DAYS = 7;
const dotFor = (level: Level, isToday = false): DayStatus =>
  level === 1 ? 'completed' : level ? 'partial' : isToday ? 'today' : 'missed';
const weekday = (date: string) => format(parseLocalDate(date), 'EEEE');
const daysBetween = (from: string, to: string) =>
  Math.round((parseLocalDate(to).getTime() - parseLocalDate(from).getTime()) / 86400000);

export function TodayLine({ challenges, upcoming, today: initialToday, timezone, isKept }: TodayLineProps) {
  useKeptToday(isKept, challenges);
  const now = useToday(initialToday);
  const [isTyping, setIsTyping] = useState(false);
  // Someone writing at midnight finishes the day they are writing about.
  const today = useEntryDate(now, isTyping);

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
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [openOrder, setOpenOrder] = useState<string[]>([]);
  const [showsGap, setShowsGap] = useState(false);
  // "As yesterday" turns into Undo until something else is marked.
  const [copied, setCopied] = useState<{ id: string; at: number } | null>(null);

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

  const running = challenges.filter((c) => !c.ended);
  const required = running.flatMap((c) => {
    const tasks = dailyTasks(c, today);
    const values = log.valuesOf(c.participationId, today);
    const needed = tasks.filter((t) => t.required);
    if (needed.length) return needed.map((t) => levelOf(t, values[t.id]) === 1);
    return tasks.length ? [dayLevel(c, today) === 1] : [];
  });
  const doneCount = required.filter(Boolean).length;
  const stillOpen = running.flatMap((c) => longTasks(c).filter((t) => levelOf(t.task, t.value) !== 1).map((t) => t.task.name));
  const summary = !required.length
    ? null
    : doneCount < required.length
      ? `${doneCount} of ${required.length} done`
      : stillOpen.length === 0
        ? 'All done.'
        : stillOpen.length === 1
          ? `All done. ${stillOpen[0]} is still open.`
          : `All done. ${stillOpen.length} longer tasks are still open.`;

  /* ---- the days behind you, in what is still running ---- */
  const pastDays = Array.from({ length: PAST_DAYS }, (_, i) => shiftDate(today, -1 - i)).filter((d) =>
    running.some((c) => counts(c, d) && dailyTasks(c, d).length > 0)
  );
  const lastSeen = running.flatMap((c) => c.entries.map((e) => e.entry_date)).filter((d) => d < today).sort().pop();
  const isNew = running.length > 0 && !challenges.some((c) => c.entries.length > 0);
  const daysAway = lastSeen ? daysBetween(lastSeen, today) - 1 : 0;
  const wasAway = daysAway >= PAST_DAYS;

  /* ---- keep a day's heading where it was when another one closes above it ---- */
  const heading = useRef<{ el: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!heading.current) return;
    const { el, top } = heading.current;
    heading.current = null;
    window.scrollBy(0, el.getBoundingClientRect().top - top);
  }, [openDay]);

  const toggleDay = (date: string, el: HTMLElement) => {
    heading.current = { el, top: el.getBoundingClientRect().top };
    if (openDay === date) return setOpenDay(null);
    // Unfinished challenges first. The order then stays put while you mark things.
    setOpenOrder(
      running.filter((c) => counts(c, date)).sort((a, b) => dayLevel(a, date) - dayLevel(b, date)).map((c) => c.id)
    );
    setOpenDay(date);
  };

  const rows = (c: TodayChallenge, date: string) =>
    dailyTasks(c, date).map((task) => (
      <TaskRow
        key={`${date}-${task.id}`}
        task={task}
        value={log.valuesOf(c.participationId, date)[task.id]}
        previous={previousValue(c, task, date)}
        when={date === today ? undefined : weekday(date)}
        aside={task.required ? undefined : 'If you like'}
        isLocked={date < now && c.locksPastDays}
        onChange={(value, typing) => {
          setCopied(null);
          log.setValues(c.participationId, date, { [task.id]: value }, typing);
        }}
      />
    ));

  const copyButton = (c: TodayChallenge) => {
    const tasks = dailyTasks(c, today);
    const className =
      'relative shrink-0 rounded-full border border-input px-3 py-1.5 text-sm transition-colors before:absolute before:-inset-y-1.5 before:inset-x-0 hover:border-foreground';
    if (copied?.id === c.id) {
      return (
        <button
          type="button"
          className={className}
          onClick={() => {
            if (Date.now() - copied.at < 500) return; // the second half of a double tap
            log.setValues(c.participationId, today, Object.fromEntries(tasks.map((t) => [t.id, null])));
            setCopied(null);
          }}
        >
          Undo
        </button>
      );
    }
    const values = log.valuesOf(c.participationId, today);
    const last = daysBefore(c, today).find((d) => dayLevel(c, d) === 1);
    if (!last || tasks.length < 2 || tasks.some((t) => hasMetricValue(values[t.id]))) return null;
    const ago = daysBetween(last, today);
    return (
      <button
        type="button"
        className={className}
        onClick={() => {
          log.setValues(c.participationId, today, repeatable(tasks, log.valuesOf(c.participationId, last)));
          setCopied({ id: c.id, at: Date.now() });
        }}
      >
        {ago === 1 ? 'As yesterday' : ago < 7 ? `As on ${weekday(last)}` : 'As last time'}
      </button>
    );
  };

  const place = (c: TodayChallenge) => {
    const day = daysBetween(c.startDay, today) + 1;
    const streak =
      log.streakOf(c.participationId) ??
      getDisplayStreak(c.currentStreak, c.entries, today);
    return [c.durationDays ? `Day ${Math.min(day, c.durationDays)} of ${c.durationDays}` : `Day ${day}`, streak > 1 && `${streak} in a row`]
      .filter(Boolean)
      .join(' \u00b7 ');
  };

  return (
    <div
      onFocus={(e) => setIsTyping(e.target.matches('input, textarea'))}
      onBlur={() => setIsTyping(false)}
    >
      <header className="mb-7">
        <h1 className="text-4xl">{weekday(today)}</h1>
        {isNew ? (
          <p className="mt-2">Tap a circle when you have done it.</p>
        ) : wasAway && running.length > 0 ? (
          <p className="mt-2">Good to have you back. Today is all you need.</p>
        ) : null}
        <p className="mt-1.5 text-muted-foreground">
          {format(parseLocalDate(today), 'MMMM d')}
          {summary && ` \u00b7 ${summary}`}
        </p>
        {today !== now && <p className="mt-1.5 text-muted-foreground">It is past midnight. This still saves to {weekday(today)}.</p>}
      </header>

      <ol className="relative">
        {challenges.map((c) => (
          <Stop key={c.id} status={c.ended ? 'outside' : dotFor(todayLevel(c), true)}>
            <h2 className="text-2xl leading-tight">
              <Link href={`/challenges/${c.id}`} className="inline-block py-1 hover:underline hover:decoration-1 hover:underline-offset-4">
                {c.name}
                <span aria-hidden="true" className="font-sans font-normal text-muted-foreground">{' \u203a'}</span>
              </Link>
            </h2>
            {c.ended ? (
              <EndedNotice
                challenge={{ id: c.id, ends_at: c.ended.ends_at, ended_at: c.ended.ended_at, lock_entries_after_day: c.locksPastDays }}
                challengeState={c.ended.state}
              />
            ) : (
              <>
                <div className="flex min-h-9 items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground">{place(c)}</p>
                  {copyButton(c)}
                </div>
                <ul className="mt-1">
                  {rows(c, today)}
                  {longTasks(c).map(({ task, long, value, aside, previous }) => (
                    <TaskRow
                      key={`${long.period}-${task.id}`}
                      task={task}
                      value={value}
                      previous={previous}
                      aside={aside}
                      onChange={(next, typing) => log.setTask(c.participationId, long, next, typing)}
                    />
                  ))}
                </ul>
                {dailyTasks(c, today).length > 0 && (
                  <PrivateNote
                    key={today}
                    note={log.noteOf(c.participationId, today)}
                    onChange={(note) => log.setNote(c.participationId, today, note)}
                  />
                )}
              </>
            )}
          </Stop>
        ))}

        {wasAway && !showsGap && pastDays.length > 0 ? (
          <Stop status="missed" isDay>
            <button type="button" className={DAY} onClick={() => setShowsGap(true)}>
              <span className="font-medium">{daysAway} days away</span>
              <span className="block text-sm text-muted-foreground">Fill in the last week if you like</span>
            </button>
          </Stop>
        ) : (
          pastDays.map((date) => {
            const here = running.filter((c) => counts(c, date) && dailyTasks(c, date).length > 0);
            const levels = here.map((c) => dayLevel(c, date));
            const level: Level = levels.every((l) => l === 1) ? 1 : levels.some((l) => l > 0) ? 0.5 : 0;
            const missing = here
              .filter((c) => dayLevel(c, date) !== 1)
              .flatMap((c) => dailyTasks(c, date).filter((t) => t.required && levelOf(t, log.valuesOf(c.participationId, date)[t.id]) !== 1))
              .map((t) => t.name);
            const isOpen = openDay === date;
            return (
              <Stop key={date} status={dotFor(level)} isDay>
                <h2 className="font-sans text-base font-normal tracking-normal">
                  <button type="button" aria-expanded={isOpen} className={DAY} onClick={(e) => toggleDay(date, e.currentTarget)}>
                    <span className="font-medium">
                      {date === shiftDate(today, -1) ? 'Yesterday' : weekday(date)}
                    </span>
                    {!isOpen && (
                      <span className={level === 0 ? 'sr-only' : 'block text-sm text-muted-foreground'}>
                        {level === 1 ? 'All done' : level === 0 ? 'Nothing marked' : `Not marked: ${[...new Set(missing)].join(', ')}`}
                      </span>
                    )}
                  </button>
                </h2>
                {isOpen &&
                  openOrder.map((id) => {
                    const c = here.find((x) => x.id === id);
                    if (!c) return null;
                    return (
                      <section key={id} className="mt-3 mb-4">
                        <h3 className="text-lg">{c.name}</h3>
                        {c.locksPastDays && <p className="text-sm text-muted-foreground">Past days are final in this challenge.</p>}
                        <ul>{rows(c, date)}</ul>
                        {!c.locksPastDays && (
                          <PrivateNote
                            note={log.noteOf(c.participationId, date)}
                            onChange={(note) => log.setNote(c.participationId, date, note)}
                          />
                        )}
                      </section>
                    );
                  })}
              </Stop>
            );
          })
        )}
      </ol>

      {upcoming.length > 0 && (
        <section className="mt-8 border-t pt-6">
          <h2 className="text-xl">Coming up</h2>
          <ul className="mt-2">
            {upcoming.map((c) => (
              <li key={c.id} className="flex min-h-11 items-center justify-between gap-4">
                <Link href={`/challenges/${c.id}`} className="underline decoration-1 underline-offset-4 hover:decoration-2">
                  {c.name}
                </Link>
                <span className="shrink-0 text-sm text-muted-foreground">{format(parseLocalDate(c.startDay), 'MMMM d')}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const DAY =
  'block min-h-11 w-full rounded-lg py-0.5 text-left outline-none hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring';

/** One stop on the line: a dot, and what belongs to it. */
function Stop({ status, isDay, children }: { status: DayStatus; isDay?: boolean; children: React.ReactNode }) {
  return (
    <li
      className={
        'relative grid grid-cols-[0.875rem_minmax(0,1fr)] gap-x-4 before:absolute before:top-6 before:-bottom-1 before:left-[calc(0.4375rem-0.75px)] before:w-[1.5px] before:bg-border last:before:hidden ' +
        (isDay ? 'pb-2.5' : 'pb-7')
      }
    >
      <DayDot status={status} className={isDay ? 'mt-1.5 size-3.5' : 'mt-2.5 size-3.5'} />
      <div>{children}</div>
    </li>
  );
}

function PrivateNote({ note, onChange }: { note: string; onChange: (note: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);

  if (draft === null) {
    return (
      <button
        type="button"
        onClick={() => setDraft(note)}
        className="block min-h-11 max-w-full truncate rounded-lg text-left text-[0.9375rem] text-muted-foreground underline decoration-1 underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        {note ? `Your note: ${note}` : 'Add a private note'}
      </button>
    );
  }
  return (
    <label className="mt-2 block text-sm text-muted-foreground">
      Private note, only you can see it
      <textarea
        autoFocus
        rows={2}
        maxLength={2000}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          onChange(e.target.value);
        }}
        onBlur={() => setDraft(null)}
        className="field-sizing-content mt-1 block min-h-16 w-full resize-none rounded-xl border border-input bg-card px-3.5 py-2.5 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring"
      />
    </label>
  );
}
