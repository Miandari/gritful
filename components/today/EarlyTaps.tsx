'use client';

import { useEffect, useRef } from 'react';

interface EarlyTap {
  event: Event;
  button: HTMLElement;
}

declare global {
  interface Window {
    earlyTaps?: { list: EarlyTap[]; catch: (event: Event) => void };
  }
}

const CATCH = `(()=>{const t=window.earlyTaps={list:[],catch:e=>{const b=e.target.closest&&e.target.closest('main button');b&&t.list.push({event:e,button:b})}};addEventListener('click',t.catch,true)})()`;

/**
 * The page can be read, and tapped, a moment before its code has loaded. Those
 * taps would do nothing. This remembers them and plays them back once the
 * screen is ready, leaving out any that were already handled.
 */
export function EarlyTaps({ children }: { children: React.ReactNode }) {
  const handled = useRef(new WeakSet<Event>());

  useEffect(() => {
    const early = window.earlyTaps;
    if (!early) return;
    window.removeEventListener('click', early.catch, true);
    delete window.earlyTaps;
    (async () => {
      for (const { event, button } of early.list) {
        if (!handled.current.has(event) && button.isConnected) button.click();
        // Let each tap show before the next, so that two on one circle cancel out.
        await new Promise((resolve) => setTimeout(resolve));
      }
    })();
  }, []);

  return (
    <div onClickCapture={(event) => handled.current.add(event.nativeEvent)}>
      <script dangerouslySetInnerHTML={{ __html: CATCH }} />
      {children}
    </div>
  );
}
