import Link from 'next/link';
import { BrowseList, type PublicChallenge } from '@/components/challenges/BrowseList';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { createClient } from '@/lib/supabase/server';
import { dayIn, getTimezone } from '@/lib/today/load';
import { getTodayDateString, getTodayDateStringWithTimezone } from '@/lib/utils/dates';

// With fewer than this, reading the list is quicker than searching it.
const WORTH_SEARCHING = 20;

const LINK = 'text-foreground underline decoration-1 underline-offset-4';

export default async function BrowsePage({ searchParams }: { searchParams: Promise<{ search?: string | string[] }> }) {
  const { search } = await searchParams;
  const words = (typeof search === 'string' ? search : '').trim();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from('challenges')
    .select('id, name, description, creator_id, starts_at, ends_at, ended_at, duration_days, metrics')
    .eq('is_public', true);
  const all: any[] = data || [];
  const found = words
    ? all.filter((c) => `${c.name} ${c.description || ''}`.toLowerCase().includes(words.toLowerCase()))
    : all;
  const ids = found.map((c) => c.id);

  const [timezone, { data: creators }, people, { data: mine }] = await Promise.all([
    user ? getTimezone(supabase, user.id) : undefined,
    supabase.from('profiles').select('id, username').in('id', [...new Set(found.map((c) => c.creator_id))]),
    countPeople(supabase, ids, Boolean(user)),
    user
      ? supabase.from('challenge_participants').select('challenge_id').eq('user_id', user.id)
      : { data: [] as { challenge_id: string }[] },
  ]);
  const names = new Map((creators as { id: string; username: string }[] | null)?.map((c) => [c.id, c.username]));
  const myIds = new Set((mine as { challenge_id: string }[] | null)?.map((p) => p.challenge_id));
  const dayOf = dayIn(timezone);

  const challenges: PublicChallenge[] = found.map((c) => ({
    id: c.id,
    name: c.name,
    text: c.description?.trim() || (c.metrics || []).map((task: { name: string }) => task.name).join(', '),
    creatorName: names.get(c.creator_id) || null,
    startDay: dayOf(c.starts_at),
    endDay: c.ended_at || c.ends_at ? dayOf(c.ended_at || c.ends_at) : null,
    days: c.duration_days,
    people: people.get(c.id) || 0,
    isMine: myIds.has(c.id),
  }));

  return (
    <div className="mx-auto max-w-xl px-5 pt-7 pb-16 sm:pt-10">
      <h1 className="text-4xl">Find a challenge</h1>
      <p className="mt-3 text-muted-foreground">
        Anyone can join these. You can also{' '}
        <Link href="/challenges/create" className={LINK}>
          start your own
        </Link>{' '}
        or{' '}
        <Link href="/challenges/join" className={LINK}>
          use a code
        </Link>
        .
      </p>
      {(words || all.length > WORTH_SEARCHING) && (
        <form role="search" className="mt-6 flex gap-3">
          <Input type="search" name="search" aria-label="Search challenges" defaultValue={words} enterKeyHint="search" />
          <Button type="submit" variant="outline">
            Search
          </Button>
        </form>
      )}
      {error ? (
        <p role="alert" className="mt-8">
          The list did not load. Check your connection and open this page again.
        </p>
      ) : (
        <BrowseList challenges={challenges} today={timezone ? getTodayDateStringWithTimezone(timezone) : getTodayDateString()} isSearch={words !== ''} />
      )}
    </div>
  );
}

/** Visitors may not read who takes part, only how many, one challenge at a time. */
async function countPeople(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[], isSignedIn: boolean): Promise<Map<string, number>> {
  const rpc = supabase.rpc.bind(supabase) as any;
  if (isSignedIn) {
    const { data } = await rpc('get_challenge_participant_counts', { challenge_ids: ids });
    return new Map((data || []).map((row: { challenge_id: string; participant_count: number }) => [row.challenge_id, Number(row.participant_count)]));
  }
  return new Map(
    await Promise.all(
      ids.map(async (id): Promise<[string, number]> => [id, (await rpc('get_public_challenge_participant_count', { p_challenge_id: id })).data || 0])
    )
  );
}
