import Link from 'next/link';
import { SimpleHeader } from '@/components/layout/SimpleHeader';
import { Example } from '@/components/landing/Example';
import { Button } from '@/components/ui/button';
import { challengeTemplates } from '@/lib/templates/challengeTemplates';

const STEPS = [
  { title: 'Choose what to do', text: 'A few tasks for each day, week or month, and how long it runs.' },
  { title: 'Invite people', text: 'Send a link. Two is enough.' },
  { title: 'Tap once a day', text: 'Everyone sees how everyone is doing. A missed day costs little.' },
];

export default function Home() {
  return (
    <>
    <SimpleHeader />
    <main className="mx-auto max-w-5xl px-5 sm:px-8">
      <section className="grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-2 lg:gap-16">
        <div>
          <h1 className="text-5xl leading-[1.05] sm:text-6xl">Build a habit with your friends</h1>
          <p className="mt-5 max-w-md text-xl text-muted-foreground">
            Pick a few things to do each day, invite people, and keep each other going.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/signup?redirect=%2Fchallenges%2Fcreate">Start a challenge</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/login">Log in</Link>
            </Button>
          </div>
        </div>
        <Example />
      </section>

      <section className="border-t py-14">
        <h2 className="text-3xl">How it works</h2>
        <ol className="mt-8 space-y-8">
          {STEPS.map(({ title, text }, i) => (
            <li key={title} className="relative pl-9">
              {i < STEPS.length - 1 && (
                <span className="absolute top-6 -bottom-8 left-[7px] w-0.5 bg-border" aria-hidden="true" />
              )}
              <span className="absolute top-1.5 left-0 size-4 rounded-full border-2 border-primary bg-background" aria-hidden="true" />
              <h3 className="text-xl">{title}</h3>
              <p className="mt-1 text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-t py-14">
        <h2 className="text-3xl">Not sure what to do?</h2>
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
          There are {challengeTemplates.length} ready-made challenges to start from:{' '}
          {challengeTemplates.map((t) => t.name).join(', ')}. Or{' '}
          <Link href="/challenges/browse" className="text-foreground underline underline-offset-4 decoration-1 hover:decoration-2">
            look at the public ones
          </Link>
          .
        </p>
      </section>
    </main>
    </>
  );
}
