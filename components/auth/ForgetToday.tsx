'use client';

import { useEffect } from 'react';
import { forgetToday } from '@/lib/today/kept';

/** On the log-in page nobody is signed in, so no one's day stays on the phone. */
export function ForgetToday() {
  useEffect(() => {
    forgetToday();
  }, []);

  return null;
}
