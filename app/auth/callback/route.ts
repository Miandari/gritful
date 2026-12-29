import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getSafeRedirect } from '@/lib/utils/shareUrls';

/**
 * Where Google sign-in, sign-up confirmation and password reset links land.
 * `next` is where the person was heading, and it survives a failure too.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = getSafeRedirect(searchParams.get('next'));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // Cancelled at Google, an expired link, or a link opened in another browser
  // than the one that asked for it.
  if (next === '/reset-password') {
    return NextResponse.redirect(`${origin}/forgot-password?problem=link`);
  }
  const query = new URLSearchParams({ problem: 'signin', redirect: next });
  return NextResponse.redirect(`${origin}/login?${query}`);
}
