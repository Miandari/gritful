import Link from 'next/link';
import { format } from 'date-fns';
import { AddOnetimeTaskButton } from '@/components/challenges/AddOnetimeTaskButton';
import { BatchAddTasksModal } from '@/components/challenges/BatchAddTasksModal';
import CopyInviteCodeButton from '@/components/challenges/CopyInviteCodeButton';
import InviteLinkCard from '@/components/challenges/InviteLinkCard';
import { describeTask } from '@/lib/today/describe';
import type { Task } from '@/lib/today/tasks';
import { getLocalDateFromISO, parseLocalDate } from '@/lib/utils/dates';
import { getDeadlineText } from '@/lib/utils/deadlines';

const day = (iso: string) => format(parseLocalDate(getLocalDateFromISO(iso)), 'MMMM d, yyyy');

/** What the challenge asks for and how it works, for members and for people deciding to join. */
export function AboutChallenge({
  challenge,
  creatorName,
  isCreator,
}: {
  challenge: any;
  creatorName: string | null;
  isCreator: boolean;
}) {
  const tasks = (challenge.metrics || []) as Task[];
  const end = challenge.ended_at || challenge.ends_at;

  return (
    <div className="max-w-xl">
      <ul className="divide-y">
        {tasks.map((task) => (
          <li key={task.id} className="flex flex-wrap justify-between gap-x-4 py-2.5">
            <span>
              {task.name}
              <span className="block text-sm text-muted-foreground">
                {[describeTask(task), task.deadline && getDeadlineText(task.deadline).toLowerCase()].filter(Boolean).join(', ')}
              </span>
            </span>
            <span className="text-sm text-muted-foreground">
              {task.points || 1} {(task.points || 1) === 1 ? 'point' : 'points'}
            </span>
          </li>
        ))}
      </ul>
      {isCreator && (
        <div className="mt-3 flex flex-wrap gap-2">
          <AddOnetimeTaskButton challengeId={challenge.id} challengeEndDate={challenge.ends_at} />
          <BatchAddTasksModal challengeId={challenge.id} challengeEndDate={challenge.ends_at} />
        </div>
      )}
      <p className="mt-5 text-muted-foreground">
        {creatorName && (
          <>
            Started by{' '}
            <Link href={`/profile/${creatorName}`} className="text-foreground underline decoration-1 underline-offset-4">
              {creatorName}
            </Link>
            .{' '}
          </>
        )}
        {end ? `Runs from ${day(challenge.starts_at)} to ${day(end)}.` : `Runs since ${day(challenge.starts_at)}, without an end date.`}
        {challenge.lock_entries_after_day && ' Each day is final once it is over.'}
      </p>
      {isCreator && !challenge.is_public && (
        <div className="mt-6 space-y-4">
          <InviteLinkCard challengeId={challenge.id} />
          {challenge.invite_code && (
            <p className="flex flex-wrap items-center gap-3">
              Invite code <code className="rounded-lg bg-muted px-3 py-1.5 text-lg">{challenge.invite_code}</code>
              <CopyInviteCodeButton inviteCode={challenge.invite_code} />
            </p>
          )}
        </div>
      )}
    </div>
  );
}
