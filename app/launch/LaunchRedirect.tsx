'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export function LaunchRedirect() {
  const router = useRouter();

  useEffect(() => {
    // replace() keeps this page out of the back-navigation history. It only
    // shows until the phone has a copy of Today to open on (see lib/today/kept.ts).
    router.replace('/dashboard/today');
  }, [router]);

  return null;
}
