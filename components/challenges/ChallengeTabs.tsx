'use client'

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
  { path: '', label: 'Group' },
  { path: '/days', label: 'My days' },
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
  const counts: Record<string, number> = { '': unreadActivityCount + unreadCount }

  return (
    <div>
      {isParticipant && (
        <nav
          aria-label="Challenge"
          className="flex gap-6 border-b"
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
