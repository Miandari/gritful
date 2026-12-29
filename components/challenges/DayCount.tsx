'use client';

import { useToday } from '@/lib/hooks/useToday';

/**
 * "Day 18 of 30", counted on the visitor's own calendar. The server knows it
 * only for people who are signed in; for everyone else it draws a first guess.
 */
export function DayCount({ startDay, days, today: initial }: { startDay: string; days: number | null; today: string }) {
  const today = useToday(initial);
  const day = Math.round((Date.parse(today) - Date.parse(startDay)) / 86400000) + 1;
  return <>{days ? `Day ${Math.min(day, days)} of ${days}` : `Day ${day}`}</>;
}
