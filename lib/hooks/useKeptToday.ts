'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { keepToday } from '@/lib/today/kept';

/**
 * Brings a kept copy of Today up to date once it is on screen, and keeps a new
 * copy whenever the page has fresh data.
 *
 * @param isKept - true while the page shows the copy from the phone
 * @param data - whatever changes when the server sends fresh data
 */
export function useKeptToday(isKept: boolean, data: unknown) {
  const router = useRouter();

  useEffect(() => {
    if (!isKept) return;
    let isAsking = false;

    // A refresh that fails makes Next.js reload the page. Without a connection
    // that would trade a useful page for nothing, so see if there is one first.
    const refresh = async () => {
      if (isAsking || document.visibilityState !== 'visible') return;
      isAsking = true;
      try {
        await fetch('/manifest.webmanifest', { method: 'HEAD', cache: 'no-store' });
        router.refresh();
      } catch {
        // Tried again when the connection or the person comes back.
      } finally {
        isAsking = false;
      }
    };

    refresh();
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [isKept, router]);

  useEffect(() => {
    if (!isKept) keepToday();
  }, [isKept, data]);
}
