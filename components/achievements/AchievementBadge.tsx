import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

interface AchievementBadgeProps {
  name: string;
  description: string;
  earned: boolean;
  /** The number it takes, such as 7 for seven days in a row. */
  value?: number;
  progress?: { current: number; target: number };
  size?: 'sm' | 'md' | 'lg';
  showName?: boolean;
  onClick?: () => void;
}

const SIZE = {
  sm: 'size-12 text-base',
  md: 'size-16 text-xl',
  lg: 'size-20 text-2xl',
};

/** A circle with the number it takes: filled once earned, and its edge fills on the way there. */
export function AchievementBadge({
  name,
  description,
  earned,
  value,
  progress,
  size = 'md',
  showName = true,
  onClick,
}: AchievementBadgeProps) {
  const number = value ?? progress?.target;
  const share = progress && progress.target > 0 ? Math.min(1, progress.current / progress.target) : 0;
  const state = earned ? 'earned' : progress ? `${progress.current} of ${progress.target}` : 'not yet earned';
  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      {...(onClick && { type: 'button' as const, onClick })}
      title={description}
      className="flex w-24 flex-col items-center gap-1.5 text-center has-[>[data-alone]]:w-auto"
    >
      <span
        data-alone={showName ? undefined : ''}
        role="img"
        aria-label={`${name}: ${description}, ${state}`}
        className={cn(
          'relative flex items-center justify-center rounded-full font-serif font-semibold tabular-nums',
          SIZE[size],
          earned ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
        )}
      >
        {!earned && (
          <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" fill="none" strokeWidth="4" aria-hidden="true">
            <circle cx="50" cy="50" r="47" className="stroke-border" />
            {share > 0 && (
              <circle cx="50" cy="50" r="47" pathLength={1} strokeDasharray={`${share} 1`} className="stroke-primary" />
            )}
          </svg>
        )}
        {number && number > 1 ? number : earned ? <Check className="size-1/2" /> : null}
      </span>
      {showName && (
        <span className="text-sm leading-snug">
          {name}
          {!earned && progress && progress.current > 0 && (
            <span className="block text-muted-foreground">
              {progress.current} of {progress.target}
            </span>
          )}
        </span>
      )}
    </Wrapper>
  );
}
