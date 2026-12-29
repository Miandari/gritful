'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const PLACES = [
  { href: '/dashboard/today', label: 'Today' },
  { href: '/dashboard/challenges', label: 'Challenges' },
  { href: '/notifications', label: 'Inbox' },
];

/** Which of the three places a page belongs to. */
export function currentPlace(pathname: string): string | null {
  if (pathname === '/notifications') return pathname;
  if (pathname === '/dashboard/today') return pathname;
  if (pathname.startsWith('/dashboard/challenges') || pathname.startsWith('/challenges')) return '/dashboard/challenges';
  return null;
}

export const NewDot = () => (
  <span role="img" aria-label="Something new" className="ml-1.5 inline-block size-2 rounded-full bg-primary" />
);

/** The three places of the app, at the bottom of a phone. */
export function BottomNav({ unreadCount }: { unreadCount: number }) {
  const current = currentPlace(usePathname());
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const onResize = () => setKeyboardOpen(window.innerHeight - view.height > 100);
    view.addEventListener('resize', onResize);
    return () => view.removeEventListener('resize', onResize);
  }, []);

  return (
    <nav
      data-bottom-nav
      aria-label="Main"
      className={`fixed inset-x-0 bottom-0 z-50 grid h-[calc(3.75rem+env(safe-area-inset-bottom))] grid-cols-3 border-t bg-background pb-[env(safe-area-inset-bottom)] transition-transform duration-200 md:hidden ${
        keyboardOpen ? 'translate-y-full' : ''
      }`}
    >
      {PLACES.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={current === href ? 'page' : undefined}
          className={`flex touch-manipulation items-center justify-center ${
            current === href ? 'font-semibold' : 'text-muted-foreground'
          }`}
        >
          {label}
          {href === '/notifications' && unreadCount > 0 && <NewDot />}
        </Link>
      ))}
    </nav>
  );
}
