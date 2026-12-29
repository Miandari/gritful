import type { DayStatus } from '@/lib/utils/calendarStatus';
import { cn } from '@/lib/utils';

export const DAY_STATUS_LABEL: Record<DayStatus, string> = {
  all_complete: 'done',
  completed: 'done',
  late: 'done, logged late',
  partial: 'part done',
  today: 'still open',
  period_pending: 'still open',
  missed: 'not done',
  outside: 'does not count',
};

/**
 * One day as a dot: filled is done, half is part done, hollow is not done, and
 * a tiny point is a day that does not count. The shape says it, so it reads
 * without color. Always put the words next to it or in the label around it.
 */
export function DayDot({ status, className }: { status: DayStatus; className?: string }) {
  const open = status === 'today' || status === 'period_pending';

  return (
    <svg viewBox="0 0 12 12" className={cn('size-3 shrink-0', className)} aria-hidden="true">
      {status === 'outside' ? (
        <circle cx="6" cy="6" r="1.2" className="fill-input" />
      ) : status === 'all_complete' || status === 'completed' || status === 'late' ? (
        <circle cx="6" cy="6" r="5.5" className="fill-primary" />
      ) : (
        <>
          <circle
            cx="6"
            cy="6"
            r="4.75"
            fill="none"
            strokeWidth="1.5"
            className={open || status === 'partial' ? 'stroke-primary' : 'stroke-input'}
          />
          {status === 'partial' && <path d="M6 1.25a4.75 4.75 0 0 0 0 9.5Z" className="fill-primary" />}
        </>
      )}
    </svg>
  );
}
