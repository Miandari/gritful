'use client';

import { useState, useTransition } from 'react';
import toast from 'react-hot-toast';
import { addReaction, removeReaction } from '@/app/actions/activityFeed';
import { DayDot } from '@/components/shared/DayDot';
import { MemberWindow } from '@/components/challenges/MemberWindow';
import type { Level } from '@/lib/today/tasks';
import type { DayStatus } from '@/lib/utils/calendarStatus';
import { cn } from '@/lib/utils';

export interface Member {
  participantId: string;
  username: string;
  points: number;
  isMe: boolean;
  /** The seven days before today, oldest first. Null is a day that does not count for them. */
  week: (Level | null)[];
  today: Level | null;
  /** The post about their finished day, which a cheer goes to. */
  cheer: { activityId: string; isGiven: boolean } | null;
}

const statusOf = (level: Level | null, isToday = false): DayStatus =>
  level === null ? 'outside' : level === 1 ? 'completed' : level ? 'partial' : isToday ? 'today' : 'missed';
const inWords = (level: Level | null) =>
  level === null ? 'does not count' : level === 1 ? 'done' : level ? 'partly done' : 'not marked yet';

const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_7.25rem_2.75rem_4rem] items-center sm:grid-cols-[minmax(0,1fr)_10rem_4rem_5rem]';

/** Everyone's week side by side, and today in one column. Finishing is what stands out. */
export function GroupBoard({ challengeId, members }: { challengeId: string; members: Member[] }) {
  const [opened, setOpened] = useState<Member | null>(null);

  return (
    <>
      <div className="relative isolate">
        <span
          aria-hidden="true"
          className="absolute top-7 right-16 bottom-0 -z-10 w-11 rounded-full bg-muted sm:right-20 sm:w-16"
        />
        <div aria-hidden="true" className={cn(COLUMNS, 'h-7 text-sm text-muted-foreground')}>
          <span />
          <span>Last 7 days</span>
          <span className="text-center">Today</span>
        </div>
        <ul>
          {members.map((member) => (
            <li key={member.participantId} className={cn(COLUMNS, 'min-h-14')}>
              <button
                type="button"
                onClick={() => setOpened(member)}
                className="min-w-0 rounded-lg py-1.5 pr-2 text-left outline-none hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className={cn('block truncate leading-snug', member.isMe && 'font-medium')}>
                  {member.isMe ? 'You' : member.username}
                </span>
                <span className="block text-sm text-muted-foreground tabular-nums">
                  {member.points.toLocaleString('en-US')} points
                </span>
              </button>
              <span
                role="img"
                aria-label={`${member.week.filter((l) => l === 1).length} of the last 7 days`}
                className="flex justify-between pr-3 sm:pr-6"
              >
                {member.week.map((level, i) => (
                  <DayDot key={i} status={statusOf(level)} className={member.isMe ? undefined : OTHERS} />
                ))}
              </span>
              <span role="img" aria-label={`Today ${inWords(member.today)}`} className="flex justify-center">
                <DayDot
                  status={statusOf(member.today, true)}
                  className={cn('size-[1.125rem]', !member.isMe && OTHERS)}
                />
              </span>
              <span className="text-right">
                {member.cheer && <CheerButton username={member.username} {...member.cheer} />}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {opened && <MemberWindow challengeId={challengeId} member={opened} onClose={() => setOpened(null)} />}
    </>
  );
}

// Green is for your own days. Everyone else's have the same shapes in gray.
const OTHERS = '[&_.fill-primary]:fill-input [&_.stroke-primary]:stroke-input';

function CheerButton({ activityId, isGiven, username }: { activityId: string; isGiven: boolean; username: string }) {
  const [given, setGiven] = useState(isGiven);
  const [isPending, startTransition] = useTransition();

  const toggle = () => {
    const next = !given;
    setGiven(next);
    startTransition(async () => {
      const result = await (next ? addReaction : removeReaction)({ activityId, reactionType: 'cheer' }).catch(() => null);
      if (!result?.success) {
        setGiven(!next);
        toast.error('That did not go through. Try again.');
      }
    });
  };

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={isPending}
      aria-pressed={given}
      aria-label={`Cheer ${username}`}
      className={cn(
        'min-h-11 rounded-lg text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-ring',
        given ? 'font-medium text-primary' : 'underline decoration-1 underline-offset-4 hover:decoration-2'
      )}
    >
      {given ? 'Cheered' : 'Cheer'}
    </button>
  );
}
