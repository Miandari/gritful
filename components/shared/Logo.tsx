import { MARK, MARK_SMALL, WORDMARK } from '@/lib/brand/logo';
import { cn } from '@/lib/utils';

interface LogoMarkProps {
  /** Height and width in pixels. 32 and below uses the simpler drawing. */
  size?: number;
  className?: string;
}

/**
 * The ibex. It takes the text color, and its newest ring takes the theme's
 * primary color, so it follows light, dark and any later change of palette.
 */
export function LogoMark({ size = 32, className }: LogoMarkProps) {
  const mark = size <= 32 ? MARK_SMALL : MARK;
  return (
    <svg viewBox={mark.viewBox} width={size} height={size} className={cn('shrink-0', className)} aria-hidden="true">
      <path className="fill-primary" d={mark.ring} />
      <path fill="currentColor" d={mark.body} />
      <path fill="currentColor" fillRule="evenodd" d={mark.head} />
    </svg>
  );
}

/** The ibex with the name beside it. */
export function Logo({ size = 30, className }: LogoMarkProps) {
  const [, , width, height] = WORDMARK.viewBox.split(' ').map(Number);
  const nameHeight = size * 0.8;
  return (
    <span className={cn('inline-flex items-center gap-2.5 text-foreground', className)}>
      <LogoMark size={size} />
      <svg
        viewBox={WORDMARK.viewBox}
        width={Math.round((nameHeight * width) / height)}
        height={nameHeight}
        role="img"
        aria-label="Gritful"
        className="shrink-0"
      >
        <path fill="currentColor" d={WORDMARK.letters} />
        <path className="fill-primary" d={WORDMARK.dot} />
      </svg>
    </span>
  );
}
