'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { EndedNotice } from '@/components/challenges/EndedNotice';
import { DayDot } from '@/components/shared/DayDot';
import { PrivateNote } from '@/components/today/PrivateNote';
import { TaskRow } from '@/components/today/TaskRow';
import { PAST_DAYS, useDays, type TodayChallenge } from '@/lib/hooks/useDays';
import { useKeptToday } from '@/lib/hooks/useKeptToday';
import { useEntryDate, useToday } from '@/lib/hooks/useToday';
import { levelOf, repeatable, type Level } from '@/lib/today/tasks';
import type { DayStatus } from '@/lib/utils/calendarStatus';
import { getDisplayStreak, parseLocalDate } from '@/lib/utils/dates';
import { hasMetricValue } from '@/lib/utils/scoring';
import { shiftDate } from '@/lib/utils/streaks';

interface TodayLineProps {
  challenges: TodayChallenge[];
  upcoming: { id: string; name: string; startDay: string }[];
  today: string;
  timezone?: string;
  /** The page came from the phone and may be a little behind. */
  isKept: boolean;
}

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

  const { log, dailyTasks, counts, dayLevel, daysBefore, previousValue, longTasks, todayLevel } = useDays(challenges, today, timezone);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [openOrder, setOpenOrder] = useState<string[]>([]);
  const [showsGap, setShowsGap] = useState(false);
  // "As yesterday" turns into Undo until something else is marked.
  const [copied, setCopied] = useState<{ id: string; at: number } | null>(null);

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
