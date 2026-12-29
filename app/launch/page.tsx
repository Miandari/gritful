import { LogoMark } from '@/components/shared/Logo';
import { LaunchRedirect } from './LaunchRedirect';

// Statically generated at build time, served from Vercel's edge CDN.
// Renders in ~100-200ms on cold boot — replaces the 3s blank white screen
// that the dynamic /dashboard page causes on iOS PWA cold starts.
export const dynamic = 'force-static';

export default function LaunchPage() {
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-background">
      {/* Same drawing, size and colors as the splash screen it follows */}
      <LogoMark size={118} />
      <LaunchRedirect />
    </div>
  );
}
