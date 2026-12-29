import { toLocalDateString } from '@/lib/utils/dates';
import { shiftDate } from '@/lib/utils/streaks';

/**
 * The installed app opens on a copy of Today kept on the phone, so nobody waits
 * for the network to see their day. `public/sw.js` shows it when the app is
 * launched, and the page then asks for fresh data (see `useKeptToday`).
 *
 * There is one copy per day: today's, and tomorrow's for the first launch in
 * the morning. The service worker only shows the one for the day it is.
 *
 * Only the installed app keeps a copy, and logging out removes it.
 */
const PAGES = 'gritful-pages-v1'; // also in public/sw.js
const TODAY = '/dashboard/today';
/** Tells the page which day to draw. Its answer carries the day in `data-kept-for`. */
export const KEEP_FOR = 'x-keep-for';

const DELAY = 1500;

// While a page streams in, React waits up to 0.3 s before it swaps the loading
// boxes for the content, counted from `$RT`. A kept page is complete from the
// start, so an early `$RT` makes that wait zero. If React ever renames it, the
// only effect is that the boxes show for a moment again.
const NO_WAIT = '<script>Object.defineProperty(window,"$RT",{value:-1e9})</script>';

const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

let timer: ReturnType<typeof setTimeout> | null = null;
let running: AbortController | null = null;

async function keep() {
  timer = null;
  running?.abort();
  const { signal } = (running = new AbortController());

  try {
    const today = toLocalDateString(new Date());
    const days = [today, shiftDate(today, 1)];
    const pages = await caches.open(PAGES);

    for (const day of days) {
      const response = await fetch(TODAY, { headers: { [KEEP_FOR]: day }, cache: 'no-store', signal });
      const html = await response.text();
      // Signed out, or something went wrong: better no copy than a wrong one.
      if (!response.ok || !html.includes(`data-kept-for="${day}"`)) return;
      if (signal.aborted) return;
      await pages.put(
        `${TODAY}?day=${day}`,
        new Response(html.replace('<head>', () => `<head>${NO_WAIT}`), { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
      );
    }
    for (const request of await pages.keys()) {
      if (!days.some((day) => request.url.endsWith(day))) await pages.delete(request);
    }
  } catch {
    // Offline or logged out meanwhile. The next visit keeps a new copy.
  }
}

/** Keep a new copy once things settle, or right away if the app is being closed. */
export function keepToday() {
  if (!('caches' in window) || !isInstalled()) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(keep, DELAY);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden' || !timer) return;
    clearTimeout(timer);
    keep();
  });
}

/** Remove every copy, for when someone logs out. */
export async function forgetToday() {
  if (timer) clearTimeout(timer);
  timer = null;
  running?.abort();
  if ('caches' in window) await caches.delete(PAGES).catch(() => {});
}
