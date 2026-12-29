'use client';

import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { useRouter } from 'next/navigation';

const readToday = () => format(new Date(), 'yyyy-MM-dd');

/**
 * The visitor's calendar date (YYYY-MM-DD), kept current.
 *
 * An installed app can stay open for days. A date read once on mount turns
 * into yesterday's overnight, and the next save then lands on the wrong day.
 * This rechecks at midnight and whenever the app comes back into view, and
 * asks the server for the new day's data when the date has moved on.
 *
 * @param initial - the date the server drew the page for, so that the first
 *   render in the browser matches it even when the two clocks disagree
 */
export function useToday(initial?: string): string {
  const router = useRouter();
  const [today, setToday] = useState(initial ?? readToday);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;

    const check = () => {
      const now = readToday();
      if (now !== today) {
        setToday(now);
        router.refresh();
        return;
      }
      const midnight = new Date();
      midnight.setHours(24, 0, 1, 0);
      clearTimeout(timer);
      timer = setTimeout(check, midnight.getTime() - Date.now());
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };

    check();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', check);
    };
  }, [today, router]);

  return today;
}

/**
 * The date an entry form should save to: today, except that a form with
 * unsaved changes keeps the day they were typed for when midnight passes.
 */
export function useEntryDate(today: string, hasUnsavedChanges: boolean): string {
  const [date, setDate] = useState(today);

  if (!hasUnsavedChanges && date !== today) {
    setDate(today);
    return today;
  }
  return date;
}
