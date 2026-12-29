'use client';

import { Toaster } from 'react-hot-toast';
import { ThemeProvider } from '@/components/theme-provider';
import { ServiceWorkerRegistrar } from '@/components/shared/ServiceWorkerRegistrar';
import { InstallPrompt } from '@/components/shared/InstallPrompt';
import { TimezoneSync } from '@/components/shared/TimezoneSync';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
        {children}
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 3000,
            style: {
              background: 'var(--foreground)',
              color: 'var(--background)',
              borderRadius: '999px',
              padding: '10px 18px',
            },
          }}
        />
        <ServiceWorkerRegistrar />
        <InstallPrompt />
        <TimezoneSync />
    </ThemeProvider>
  );
}
