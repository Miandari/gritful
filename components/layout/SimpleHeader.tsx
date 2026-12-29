import Link from 'next/link';
import { Logo } from '@/components/shared/Logo';
import { ThemeToggle } from '@/components/theme-toggle';

/** Logo and theme switch, for the pages people see before they are signed in. */
export function SimpleHeader() {
  return (
    <header className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5 sm:px-8">
      <Link href="/" aria-label="Gritful, home">
        <Logo />
      </Link>
      <ThemeToggle />
    </header>
  );
}
