import { redirect } from 'next/navigation';
import { getNotifications } from '@/app/actions/notifications';
import { Inbox, type JoinRequest } from '@/components/notifications/Inbox';
import { createClient } from '@/lib/supabase/server';

export const revalidate = 0;

export default async function InboxPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?redirect=/notifications');

  const [{ notifications }, { data: mine }] = (await Promise.all([
    getNotifications(50),
    supabase.from('challenges').select('id, name').eq('creator_id', user.id),
  ])) as any[];

  let requests: JoinRequest[] = [];
  if (mine?.length) {
    const { data: waiting } = (await supabase
      .from('challenge_join_requests')
      .select('id, challenge_id, user_id, message, created_at')
      .in('challenge_id', mine.map((c: any) => c.id))
      .eq('status', 'pending')
      .order('created_at', { ascending: true })) as any;
    const { data: profiles } = waiting?.length
      ? ((await supabase.from('profiles').select('id, username').in('id', waiting.map((r: any) => r.user_id))) as any)
      : { data: [] };
    requests = (waiting || []).map((r: any) => ({
      id: r.id,
      username: profiles?.find((p: any) => p.id === r.user_id)?.username || 'Someone',
      challengeName: mine.find((c: any) => c.id === r.challenge_id)?.name,
      message: r.message,
    }));
  }

  return (
    <main className="mx-auto max-w-xl px-5 pt-7 pb-16 sm:pt-10">
      <Inbox requests={requests} notifications={notifications} />
    </main>
  );
}
