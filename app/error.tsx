'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Handle ChunkLoadError from cache eviction after deploys
    if (
      error?.name === 'ChunkLoadError' ||
      error?.message?.includes('Loading chunk')
    ) {
      const reloadCount = Number(
        sessionStorage.getItem('chunk-reload') || '0'
      );
      if (reloadCount < 2) {
        sessionStorage.setItem('chunk-reload', String(reloadCount + 1));
        window.location.reload();
      }
    }
  }, [error]);

  const isOffline =
    typeof navigator !== 'undefined' && !navigator.onLine;

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-6 text-center">
      <div className="max-w-sm">
        <h1 className="text-3xl">{isOffline ? 'You are offline' : 'Something went wrong'}</h1>
        <p className="mt-3 text-muted-foreground">
          {isOffline
            ? 'Gritful needs an internet connection to load your challenges. Connect again and try once more.'
            : 'This page did not load. What you saved before is safe.'}
        </p>
        <Button onClick={reset} className="mt-6">
          Try again
        </Button>
      </div>
    </div>
  );
}
