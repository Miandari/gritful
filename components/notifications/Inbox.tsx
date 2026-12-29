'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatDistanceToNow } from 'date-fns';
import toast from 'react-hot-toast';
import { approveJoinRequest, rejectJoinRequest } from '@/app/actions/joinRequests';
import { getNotifications, markAllNotificationsAsRead, type Notification } from '@/app/actions/notifications';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/client';

export interface JoinRequest {
  id: string;
  username: string;
  challengeName: string;
  message: string | null;
}

const PAGE = 50;

// These say it all in one sentence. The rest needs its title too.
const ONE_SENTENCE = ['leaderboard_overtake', 'streak_milestone', 'points_milestone', 'activity_comment', 'activity_reaction', 'participant_joined'];

function linkFor({ type, data }: Notification): string | null {
  if (!data?.challenge_id) return data?.url || null;
  const base = `/challenges/${data.challenge_id}`;
  if (type === 'streak_milestone' || type === 'points_milestone') return `${base}/days`;
  if (type === 'challenge_update' || type === 'activity_comment') return `${base}#messages`;
  return base;
}

/** What waits for an answer first, then what happened. */
export function Inbox({ requests, notifications }: { requests: JoinRequest[]; notifications: Notification[] }) {
  // An answered request stays for this visit, to say what happened to it.
  const [asked, setAsked] = useState(requests);
  const newer = requests.filter((r) => !asked.some((a) => a.id === r.id));
  if (newer.length) setAsked([...asked, ...newer]);

  const [items, setItems] = useState(notifications);
  const [hasMore, setHasMore] = useState(notifications.length === PAGE);
  const [isLoading, setIsLoading] = useState(false);

  // Seeing them is reading them. The dots stay for this visit, to show what is new.
  useEffect(() => {
    if (notifications.some((n) => !n.read)) markAllNotificationsAsRead().catch(() => {});
  }, [notifications]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel('inbox')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, (payload) => {
        const added = payload.new as Notification;
        if (added.type !== 'join_request') setItems((all) => [added, ...all.filter((n) => n.id !== added.id)]);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const showMore = async () => {
    setIsLoading(true);
    const { notifications: older, error } = await getNotifications(PAGE, items.at(-1)?.created_at);
    if (error) toast.error('Older items could not be loaded. Try again.');
    else {
      setItems((all) => [...all, ...older]);
      setHasMore(older.length === PAGE);
    }
    setIsLoading(false);
  };

  const shown = items.filter((n) => n.type !== 'join_request');

  return (
    <>
      <h1 className="text-4xl">Inbox</h1>
      {asked.length > 0 && (
        <ul className="mt-5 divide-y border-y">
          {asked.map((request) => (
            <Request key={request.id} {...request} />
          ))}
        </ul>
      )}
      {shown.length > 0 ? (
        <ul className={`divide-y border-b ${asked.length ? 'mt-10 border-t' : 'mt-5 border-t'}`}>
          {shown.map((item) => (
            <Item key={item.id} item={item} />
          ))}
        </ul>
      ) : (
        asked.length === 0 && <p className="mt-3 text-muted-foreground">Nothing waiting for you.</p>
      )}
      {hasMore && (
        <Button variant="outline" className="mt-6" onClick={showMore} disabled={isLoading}>
          {isLoading ? 'Getting more' : 'Show older'}
        </Button>
      )}
    </>
  );
}

function Item({ item }: { item: Notification }) {
  const href = linkFor(item);
  const isShort = !item.message || ONE_SENTENCE.includes(item.type);
  const content = (
    <>
      <span className="min-w-0">
        <span className={item.read ? undefined : 'font-medium'}>
          {!item.read && <span className="mr-2 mb-0.5 inline-block size-2 rounded-full bg-primary" role="img" aria-label="New" />}
          {isShort ? item.message || item.title : item.title}
        </span>
        {!isShort && <span className="line-clamp-2 text-muted-foreground">{item.message}</span>}
      </span>
      <span className="shrink-0 text-sm text-muted-foreground">{formatDistanceToNow(new Date(item.created_at))}</span>
    </>
  );
  const className = 'flex min-h-12 items-baseline justify-between gap-4 py-3';
  return (
    <li>
      {href ? (
        <Link href={href} className={`${className} outline-none hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring`}>
          {content}
        </Link>
      ) : (
        <div className={className}>{content}</div>
      )}
    </li>
  );
}

function Request({ id, username, challengeName, message }: JoinRequest) {
  const [answer, setAnswer] = useState<'in' | 'no' | null>(null);
  const [isSending, setIsSending] = useState(false);

  const reply = async (next: 'in' | 'no') => {
    setIsSending(true);
    const result = await (next === 'in' ? approveJoinRequest : rejectJoinRequest)(id).catch(() => null);
    setIsSending(false);
    if (result?.success) setAnswer(next);
    else toast.error(result?.error || 'That did not go through. Try again.');
  };

  return (
    <li className="py-4">
      <p>
        <Link href={`/profile/${username}`} className="font-medium underline decoration-1 underline-offset-4">
          {username}
        </Link>{' '}
        {answer === 'in' ? `is in ${challengeName} now.` : answer === 'no' ? 'was not let in.' : `asks to join ${challengeName}`}
      </p>
      {message && !answer && <p className="mt-1 text-muted-foreground">{message}</p>}
      {!answer && (
        <div className="mt-3 flex gap-3">
          <Button size="sm" disabled={isSending} onClick={() => reply('in')} aria-label={`Let ${username} in`}>
            Let in
          </Button>
          <Button size="sm" variant="outline" disabled={isSending} onClick={() => reply('no')} aria-label={`Don't let ${username} in`}>
            No
          </Button>
        </div>
      )}
    </li>
  );
}
