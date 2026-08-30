import { parseLocalDate, toLocalDateString } from './dates';

/**
 * Shift a YYYY-MM-DD date string by a number of calendar days.
 * Uses local-midnight Date arithmetic, which handles DST transitions correctly
 * for calendar-day math.
 */
export function shiftDate(dateStr: string, days: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + days);
  return toLocalDateString(d);
}

/**
 * Count the run of consecutive completed dates that ends on `endDate`
 * (inclusive). Returns 0 if `endDate` itself is not in the set.
 */
export function countStreakEndingAt(
  completedDates: ReadonlySet<string>,
  endDate: string,
  limit = 10000
): number {
  let streak = 0;
  let cursor = endDate;
  while (streak < limit && completedDates.has(cursor)) {
    streak++;
    cursor = shiftDate(cursor, -1);
  }
  return streak;
}

/**
 * The streak a participant carries INTO a given date: the number of
 * consecutive completed days ending the day before `date`.
 *
 * This is the value the streak bonus is based on. It depends only on the
 * entries that precede the date, so scoring an entry is deterministic and
 * idempotent -- re-saving the same day can never change its bonus.
 */
export function streakBefore(completedDates: ReadonlySet<string>, date: string): number {
  return countStreakEndingAt(completedDates, shiftDate(date, -1));
}
