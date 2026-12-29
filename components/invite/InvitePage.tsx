import Link from 'next/link';
import { DayCount } from '@/components/challenges/DayCount';
import { TaskList } from '@/components/challenges/TaskList';
import { JoinCard } from '@/components/invite/JoinCard';
import type { Task } from '@/lib/today/tasks';
import { getTodayDateString } from '@/lib/utils/dates';
import { format } from 'date-fns';
import { parseLocalDate } from '@/lib/utils/dates';

interface InvitePageProps {
  path: string;
  token?: string;
  challenge: {
    id: string;
    name: string;
    description: string | null;
    starts_at: string;
    duration_days: number | null;
    metrics: Task[];
  };
  creatorName: string;
  people: number;
  isSignedIn: boolean;
  hasAsked: boolean;
  isOpen: boolean;
}

/** What someone is invited to and one button to join, the same for private links and public challenges. */
export function InvitePage({ path, token, challenge, creatorName, people, isSignedIn, hasAsked, isOpen }: InvitePageProps) {
  const today = getTodayDateString();
  const startDay = challenge.starts_at.slice(0, 10);
  const hasStarted = startDay <= today;
  const count = `${people} ${people === 1 ? 'person' : 'people'}`;

  return (
    <div className="mx-auto max-w-xl px-5 pt-8 pb-16 sm:pt-14">
      <p className="text-muted-foreground">{token ? `${creatorName} invites you to` : `A challenge by ${creatorName}`}</p>
      <h1 className="mt-1 text-4xl leading-tight sm:text-5xl">{challenge.name}</h1>
      {challenge.description && <p className="mt-4 text-lg">{challenge.description}</p>}
      <p className="mt-3 text-muted-foreground">
        {hasStarted ? (
          <DayCount startDay={startDay} days={challenge.duration_days} today={today} />
        ) : (
          `Starts on ${format(parseLocalDate(startDay), 'MMMM d')}${challenge.duration_days ? ` and lasts ${challenge.duration_days} days` : ''}`
        )}
        {people > 0 && ' \u00b7 '}
        {people > 0 &&
          (isSignedIn && !token ? (
            <Link href={`/challenges/${challenge.id}`} className="text-foreground underline decoration-1 underline-offset-4">
              {count}
            </Link>
          ) : (
            count
          ))}
      </p>
      <div className="mt-7">
        <JoinCard
          path={path}
          challengeId={challenge.id}
          token={token}
          creatorName={creatorName}
          isSignedIn={isSignedIn}
          hasAsked={hasAsked}
          isOpen={isOpen}
          hasStarted={hasStarted}
        />
      </div>
      <h2 className="mt-12 mb-1 text-2xl">What you do</h2>
      <TaskList tasks={challenge.metrics || []} />
    </div>
  );
}

/** When a link leads nowhere, say why and where to go instead. */
export function InviteProblem({ title, text }: { title: string; text: string }) {
  return (
    <div className="mx-auto max-w-xl px-5 pt-8 pb-16 sm:pt-14">
      <h1 className="text-4xl">{title}</h1>
      <p className="mt-4 text-muted-foreground">{text}</p>
      <p className="mt-6">
        <Link href="/challenges/browse" className="underline decoration-1 underline-offset-4">
          See public challenges
        </Link>
      </p>
    </div>
  );
}
