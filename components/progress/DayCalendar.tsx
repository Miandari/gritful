'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  format,
  isSameDay,
  startOfMonth,
  subMonths,
} from 'date-fns';
import { Button } from '@/components/ui/button';
import { DayDot, DAY_STATUS_LABEL } from '@/components/shared/DayDot';
import type { DayStatus } from '@/lib/utils/calendarStatus';
import { cn } from '@/lib/utils';

interface DayCalendarProps {
  statusOf: (day: Date) => DayStatus;
  /** Points to show under a day, or null for none. */
  pointsOf?: (day: Date, status: DayStatus) => number | null;
  /** Makes the days that count into buttons. */
  onSelect?: (date: string, day: Date) => void;
  selected?: string | null;
  /** First and last day anyone would look for; the arrows stop there. */
  from: Date;
  to: Date;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LEGEND: DayStatus[] = ['completed', 'partial', 'missed'];

/** A month of days as dots. The one calendar used everywhere in the app. */
export function DayCalendar({ statusOf, pointsOf, onSelect, selected, from, to }: DayCalendarProps) {
  const today = new Date();
  const last = to < today ? to : today;
  const [month, setMonth] = useState(() =>
    startOfMonth(selected ? new Date(`${selected}T00:00:00`) : last)
  );
  const days = eachDayOfInterval({ start: month, end: endOfMonth(month) });

  return (
    <div className="w-full max-w-md">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-lg">{format(month, 'MMMM yyyy')}</h3>
        <div className="-mr-2 flex">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Earlier month"
            disabled={month <= startOfMonth(from)}
            onClick={() => setMonth(subMonths(month, 1))}
          >
            <ChevronLeft className="size-5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Later month"
            disabled={month >= startOfMonth(last)}
            onClick={() => setMonth(addMonths(month, 1))}
          >
            <ChevronRight className="size-5" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 text-center">
        {WEEKDAYS.map((name) => (
          <div key={name} className="pb-1 text-xs text-muted-foreground">
            {name}
          </div>
        ))}
        {days.map((day, i) => {
          const status = statusOf(day);
          const date = format(day, 'yyyy-MM-dd');
          const points = pointsOf?.(day, status);
          const label = `${format(day, 'EEEE, MMMM d')}: ${DAY_STATUS_LABEL[status]}${points ? `, ${points} points` : ''}`;
          const className = cn(
            'flex min-h-13 flex-col items-center justify-start gap-1 rounded-xl py-1.5 text-sm tabular-nums',
            status === 'outside' && 'text-muted-foreground',
            isSameDay(day, today) && 'font-semibold',
            selected === date && 'bg-muted'
          );
          const content = (
            <>
              {format(day, 'd')}
              <DayDot status={status} />
              {pointsOf && <span className="text-xs text-muted-foreground">{points || '\u00a0'}</span>}
            </>
          );
          const style = i === 0 ? { gridColumnStart: day.getDay() + 1 } : undefined;

          return onSelect && status !== 'outside' ? (
            <button
              key={date}
              type="button"
              aria-label={label}
              aria-pressed={selected === date}
              style={style}
              className={cn(className, 'transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring')}
              onClick={() => onSelect(date, day)}
            >
              {content}
            </button>
          ) : (
            <div key={date} role="img" aria-label={label} style={style} className={className}>
              {content}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
        {LEGEND.map((status) => (
          <span key={status} className="inline-flex items-center gap-2 first-letter:uppercase">
            <DayDot status={status} />
            {DAY_STATUS_LABEL[status]}
          </span>
        ))}
      </div>
    </div>
  );
}
