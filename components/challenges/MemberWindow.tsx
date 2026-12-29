'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { getMemberDays, type MemberDays } from '@/app/actions/members';
import type { Member } from '@/components/challenges/GroupBoard';
import { DayCalendar } from '@/components/progress/DayCalendar';
import { DAY_STATUS_LABEL } from '@/components/shared/DayDot';
import { Stats } from '@/components/shared/Stats';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatAmount, isAmount, unitOf, type Task } from '@/lib/today/tasks';
import { getDayStatus } from '@/lib/utils/calendarStatus';
import { getLocalDateFromISO, parseLocalDate } from '@/lib/utils/dates';
import { hasMetricValue } from '@/lib/utils/scoring';

const said = (task: Task, value: any) =>
  !hasMetricValue(value)
    ? 'Not marked'
    : task.type === 'boolean'
      ? 'Done'
      : isAmount(task)
        ? `${formatAmount(Number(value))} ${unitOf(task)}`
        : task.type === 'file'
          ? 'Photo added'
          : Array.isArray(value)
            ? value.join(', ')
            : String(value);

/** One member's days, opened from their name in the group. */
export function MemberWindow({ challengeId, member, onClose }: { challengeId: string; member: Member; onClose: () => void }) {
  const [data, setData] = useState<MemberDays | null | 'loading'>('loading');
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    let isCurrent = true;
    getMemberDays(challengeId, member.participantId)
      .catch(() => null)
      .then((result) => isCurrent && setData(result));
    return () => {
      isCurrent = false;
    };
  }, [challengeId, member.participantId]);

  const days = data === 'loading' ? null : data;
  const entryOn = (date: string) => days?.entries.find((e) => e.entry_date === date) || null;
  const start = days && parseLocalDate(getLocalDateFromISO(days.startsAt));
  const end = days?.endsAt ? parseLocalDate(getLocalDateFromISO(days.endsAt)) : new Date(2099, 11, 31);
  const statusOf = (day: Date) =>
    getDayStatus({
      day,
      challengeStartDate: start!,
      challengeEndDate: end,
      dailyEntry: entryOn(format(day, 'yyyy-MM-dd')),
      periodicCompletions: [],
      metrics: days!.metrics.length ? days!.metrics : [{ id: '', name: '' }],
    });
  const daily = (days?.metrics || []).filter((m: any) => !m.frequency || m.frequency === 'daily') as Task[];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="text-2xl">{member.isMe ? 'You' : member.username}</DialogTitle>
          <DialogDescription>
            <Link href={`/profile/${member.username}`} className="underline decoration-1 underline-offset-4">
              See profile
            </Link>
          </DialogDescription>
        </DialogHeader>
        {data === 'loading' ? (
          <p className="py-10 text-muted-foreground">Getting their days</p>
        ) : !days ? (
          <p className="py-10 text-muted-foreground">These days could not be loaded. Close this and try again.</p>
        ) : (
          <>
            <Stats
              items={[
                { label: 'Points', value: member.points.toLocaleString('en-US') },
                { label: 'Days in a row', value: days.streak, note: `longest ${days.longestStreak}` },
              ]}
            />
            <DayCalendar from={start!} to={end} statusOf={statusOf} selected={selected} onSelect={setSelected} />
            {selected && (
              <section aria-live="polite">
                <h3 className="text-lg">{format(parseLocalDate(selected), 'EEEE, MMMM d')}</h3>
                {daily.length ? (
                  <dl className="mt-1">
                    {daily.map((task) => (
                      <div key={task.id} className="flex justify-between gap-4 border-b py-2 last:border-0">
                        <dt>{task.name}</dt>
                        <dd className="text-right break-words text-muted-foreground">
                          {said(task, entryOn(selected)?.metric_data?.[task.id])}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-muted-foreground first-letter:uppercase">{DAY_STATUS_LABEL[statusOf(parseLocalDate(selected))]}</p>
                )}
              </section>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
