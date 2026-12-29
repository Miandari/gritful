'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { joinChallenge } from '@/app/actions/challenges';
import { joinViaInviteLink } from '@/app/actions/inviteLinks';
import { Button } from '@/components/ui/button';

interface JoinCardProps {
  /** The page this is on, to come back to after signing up. */
  path: string;
  challengeId: string;
  /** Set when someone came through a private invite link. */
  token?: string;
  creatorName: string;
  isSignedIn: boolean;
  hasAsked: boolean;
  /** False when the creator wants to let people in one by one. */
  isOpen: boolean;
  hasStarted: boolean;
}

const WANTS = 'gritful-wants-to-join';
const A_DAY = 86400000;

/**
 * One button from an invite to the first day. Pressing Join while signed out
 * is remembered on this device, so after signing up there is nothing left to
 * press. The address never carries that wish: a link alone can't make anyone join.
 */
export function JoinCard({ path, challengeId, token, creatorName, isSignedIn, hasAsked, isOpen, hasStarted }: JoinCardProps) {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'joining' | 'asked'>(hasAsked ? 'asked' : 'idle');
  const [error, setError] = useState('');

  const join = useCallback(async () => {
    setState('joining');
    setError('');
    const result = await (token ? joinViaInviteLink(token) : joinChallenge(challengeId)).catch(() => null);
    if (result?.success && 'result' in result && result.result === 'request_created') return setState('asked');
    if (result?.success) return router.push(hasStarted ? '/dashboard/today' : `/challenges/${challengeId}`);
    if (result?.alreadyMember) return router.push(`/challenges/${challengeId}`);
    setError(result?.error || 'That did not go through. Check your connection and try again.');
    setState('idle');
  }, [challengeId, hasStarted, router, token]);

  const hasLooked = useRef(false);
  useEffect(() => {
    if (!isSignedIn || hasLooked.current) return;
    hasLooked.current = true;
    try {
      const wish = JSON.parse(localStorage.getItem(WANTS) || 'null');
      localStorage.removeItem(WANTS);
      if (!hasAsked && wish?.path === path && Date.now() - wish.at < A_DAY) join();
    } catch {
      // Nothing remembered. The button is right there.
    }
  }, [hasAsked, isSignedIn, join, path]);

  if (state === 'asked') {
    return <p>You asked to join. {creatorName} will let you in, and you will find the answer in your Inbox.</p>;
  }

  if (!isSignedIn) {
    const remember = () => {
      try {
        localStorage.setItem(WANTS, JSON.stringify({ path, at: Date.now() }));
      } catch {
        // They press Join once more after signing up.
      }
    };
    const back = `?redirect=${encodeURIComponent(path)}`;
    return (
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button asChild size="lg">
          <Link href={`/signup${back}`} onClick={remember}>
            {isOpen ? 'Join' : 'Ask to join'}
          </Link>
        </Button>
        <Link href={`/login${back}`} onClick={remember} className="min-h-11 content-center underline decoration-1 underline-offset-4">
          I have an account
        </Link>
      </div>
    );
  }

  return (
    <>
      <Button size="lg" onClick={join} disabled={state === 'joining'}>
        {state === 'joining' ? (isOpen ? 'Joining' : 'Asking') : isOpen ? 'Join' : 'Ask to join'}
      </Button>
      {error && (
        <p role="alert" className="mt-3 text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
