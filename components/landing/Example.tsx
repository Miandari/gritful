'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { DayDot } from '@/components/shared/DayDot';
import type { DayStatus } from '@/lib/utils/calendarStatus';

// The last six days of a made-up group. Today is the seventh dot.
const PEOPLE: { name: string; days: DayStatus[]; today: DayStatus }[] = [
  { name: 'You', days: ['completed', 'completed', 'missed', 'completed', 'completed', 'completed'], today: 'today' },
  { name: 'Noor', days: ['completed', 'completed', 'completed', 'completed', 'completed', 'completed'], today: 'completed' },
  { name: 'Sam', days: ['missed', 'completed', 'partial', 'completed', 'missed', 'completed'], today: 'today' },
];

/** What the app does, in one tap: the circle is your task, the dots are everyone's days. */
export function Example() {
  const [done, setDone] = useState(false);

  return (
    <figure className="rounded-2xl border bg-card p-6 sm:p-8">
      <button
        type="button"
        aria-pressed={done}
        onClick={() => setDone(!done)}
        className="group flex w-full items-center gap-4 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-card"
      >
        <span
          className={`flex size-14 shrink-0 items-center justify-center rounded-full border-[2.5px] border-primary transition-colors ${
            done ? 'bg-primary text-primary-foreground' : 'group-hover:bg-primary/10'
          }`}
        >
          {done && <Check className="size-6" />}
        </span>
        <span>
          <span className="block text-lg font-medium">Read for 30 minutes</span>
          <span className="text-muted-foreground">{done ? 'Done for today' : 'Tap the circle when it is done'}</span>
        </span>
      </button>

      <ul className="mt-7 space-y-3 border-t pt-6">
        {PEOPLE.map(({ name, days, today }) => (
          <li key={name} className="flex items-center justify-between gap-4">
            <span>{name}</span>
            <span className="flex gap-2.5">
              {[...days, name === 'You' && done ? ('completed' as const) : today].map((status, i) => (
                <DayDot key={i} status={status} className="size-4" />
              ))}
            </span>
          </li>
        ))}
      </ul>
      <figcaption className="mt-6 text-sm text-muted-foreground">
        An example with made-up people. A filled dot is a day done.
      </figcaption>
    </figure>
  );
}
