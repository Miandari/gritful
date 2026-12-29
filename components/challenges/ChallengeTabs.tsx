'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

interface ChallengeTabsProps {
  challengeId: string
  unreadCount?: number
  unreadActivityCount?: number
  isParticipant: boolean
  children?: React.ReactNode
}

const TABS = [
  { path: '', label: 'Overview' },
  { path: '/progress', label: 'Progress' },
  { path: '/feed', label: 'Feed' },
  { path: '/updates', label: 'Updates' },
  { path: '/entries', label: 'Entries' },
  { path: '/achievements', label: 'Achievements' },
]

export function ChallengeTabs({
  challengeId,
  unreadCount = 0,
  unreadActivityCount = 0,
  isParticipant,
  children,
}: ChallengeTabsProps) {
  const pathname = usePathname()
  const base = `/challenges/${challengeId}`
  const counts: Record<string, number> = { '/feed': unreadActivityCount, '/updates': unreadCount }

  // On a phone the row scrolls sideways; keep the current page's word in sight.
  const row = useRef<HTMLElement>(null)
  useEffect(() => {
    const current = row.current?.querySelector<HTMLElement>('[aria-current]')
    if (row.current && current) {
      row.current.scrollLeft = current.offsetLeft - (row.current.clientWidth - current.offsetWidth) / 2
    }
  }, [pathname])

  return (
    <div>
      {isParticipant && (
        <nav
          ref={row}
          aria-label="Challenge"
          className="relative -mx-4 flex gap-6 overflow-x-auto border-b px-4 [scrollbar-width:none] sm:mx-0 sm:px-0"
        >
          {TABS.map(({ path, label }) => {
            const isCurrent = pathname === base + path
            const count = counts[path] || 0
            return (
              <Link
                key={label}
                href={base + path}
                aria-current={isCurrent ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 border-transparent transition-colors hover:text-foreground',
                  isCurrent ? 'border-primary font-medium text-foreground' : 'text-muted-foreground'
                )}
              >
                {label}
                {count > 0 && (
                  <span className="text-sm text-primary tabular-nums" aria-label={`${count} new`}>
                    {count}
                  </span>
                )}
              </Link>
            )
          })}
        </nav>
      )}
      <div className="mt-6">{children}</div>
    </div>
  )
}
