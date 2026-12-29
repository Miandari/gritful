'use client';

import Link from 'next/link';
import { addDays, format } from 'date-fns';
import { useToday } from '@/lib/hooks/useToday';
import { parseLocalDate } from '@/lib/utils/dates';

export interface PublicChallenge {
  id: string;
  name: string;
  /** What the creator wrote about it, or else its tasks. */
  text: string;
  creatorName: string | null;
  startDay: string;
  endDay: string | null;
  days: number | null;
  people: number;
  isMine: boolean;
}

const LINK = 'underline decoration-1 underline-offset-4';

/** Every public challenge: the ones people can still join, and below them, folded, the finished ones. */
export function BrowseList({ challenges, today: initial, isSearch }: { challenges: PublicChallenge[]; today: string; isSearch: boolean }) {
  // Visitors have their own calendar, which the server doesn't know.
  const today = useToday(initial);
  const hasEnded = (c: PublicChallenge) => c.endDay !== null && c.endDay < today;

  // Newest first: joining early on is easier than on day 400.
  const open = challenges.filter((c) => !hasEnded(c)).sort((a, b) => b.startDay.localeCompare(a.startDay));
  const finished = challenges.filter(hasEnded).sort((a, b) => b.endDay!.localeCompare(a.endDay!));

  const when = (c: PublicChallenge) => {
    if (hasEnded(c)) {
      const isThisYear = c.endDay!.slice(0, 4) === today.slice(0, 4);
      return `Ended ${format(parseLocalDate(c.endDay!), isThisYear ? 'MMMM d' : 'MMMM d, yyyy')}`;
    }
    if (c.startDay > today) {
      const isTomorrow = format(addDays(parseLocalDate(today), 1), 'yyyy-MM-dd') === c.startDay;
      const start = isTomorrow ? 'Starts tomorrow' : `Starts ${format(parseLocalDate(c.startDay), 'MMMM d')}`;
      return c.days ? `${start}, ${c.days} days` : start;
    }
    const day = Math.round((Date.parse(today) - Date.parse(c.startDay)) / 86400000) + 1;
    return c.days ? `Day ${day} of ${c.days}` : `Day ${day}`;
  };

  const row = (c: PublicChallenge) => (
    <li key={c.id}>
      <Link
        // Someone new goes straight to what they would do and the Join button
        href={c.isMine || hasEnded(c) ? `/challenges/${c.id}` : `/challenges/${c.id}/join`}
        className="group block rounded-lg py-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex items-baseline justify-between gap-4">
          <span className="min-w-0 font-serif text-xl leading-snug font-semibold break-words group-hover:underline group-hover:decoration-1 group-hover:underline-offset-4">
            {c.name}
          </span>
          {c.isMine && <span className="shrink-0 text-sm text-muted-foreground">You are in</span>}
        </span>
        {c.text && <span className="mt-1 line-clamp-2 break-words">{c.text}</span>}
        <span className="mt-1 block text-sm text-muted-foreground">
          {[when(c), c.people > 0 && `${c.people} ${c.people === 1 ? 'person' : 'people'}`, c.creatorName && `by ${c.creatorName}`]
            .filter(Boolean)
            .join(' \u00b7 ')}
        </span>
      </Link>
    </li>
  );

  return (
    <>
      {open.length > 0 ? (
        <ul className="mt-5 divide-y">{open.map(row)}</ul>
      ) : (
        !(isSearch && finished.length > 0) && (
          <p className="mt-8">
            {isSearch ? 'Nothing found by that name.' : 'Nothing is open right now. '}
            {!isSearch && (
              <Link href="/challenges/create" className={LINK}>
                Start the next one
              </Link>
            )}
          </p>
        )
      )}
      {finished.length > 0 && (
        <details className="mt-8" open={isSearch || undefined}>
          <summary className="min-h-11 cursor-pointer content-center text-muted-foreground">
            {finished.length} finished {finished.length === 1 ? 'challenge' : 'challenges'}
          </summary>
          <ul className="divide-y">{finished.map(row)}</ul>
        </details>
      )}
    </>
  );
}
