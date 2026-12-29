'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { addDays, format, nextMonday } from 'date-fns';
import { X } from 'lucide-react';
import { createChallenge } from '@/app/actions/challenges';
import { Choice, TaskFields } from '@/components/challenges/create/TaskFields';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { challengeTemplates } from '@/lib/templates/challengeTemplates';
import { describeTask } from '@/lib/today/describe';
import { asTask, fromTemplate, newTask, problemWith, toMetric, type NewTask } from '@/lib/today/newTask';
import { parseLocalDate, toLocalDateString } from '@/lib/utils/dates';

interface Draft {
  name: string;
  description: string;
  tasks: NewTask[];
  /** Number of days, or empty for no end. */
  days: string;
  start: 'today' | 'tomorrow' | 'monday' | 'other';
  otherStart: string;
  isPublic: boolean;
  locksPastDays: boolean;
  hasStreakBonus: boolean;
  perfectDayPoints: number;
}

const EMPTY: Draft = {
  name: '',
  description: '',
  tasks: [],
  days: '30',
  start: 'today',
  otherStart: '',
  isPublic: true,
  locksPastDays: false,
  hasStreakBonus: true,
  perfectDayPoints: 0,
};
const LENGTHS = ['7', '21', '30', '100'];
const KEPT = 'gritful-new-challenge';

function startOf(draft: Draft): string {
  const today = new Date();
  if (draft.start === 'tomorrow') return toLocalDateString(addDays(today, 1));
  if (draft.start === 'monday') return toLocalDateString(nextMonday(today));
  if (draft.start === 'other' && draft.otherStart) return draft.otherStart;
  return toLocalDateString(today);
}

/** Everything a challenge needs on one page. A name and one task are enough. */
export function CreateForm() {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [adding, setAdding] = useState('');
  const [openTask, setOpenTask] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ where: string; text: string } | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  // What a ready-made challenge or a removed task replaced, to bring it back.
  const [undo, setUndo] = useState<{ text: string; draft: Draft } | null>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const addField = useRef<HTMLInputElement>(null);

  // Left halfway? It is still here next time.
  useEffect(() => {
    try {
      const kept = localStorage.getItem(KEPT);
      if (kept) setDraft({ ...EMPTY, ...JSON.parse(kept) });
    } catch {
      // Nothing kept, or nothing readable.
    }
  }, []);

  const change = (part: Partial<Draft>, whatHappened?: string) => {
    const next = { ...draft, ...part };
    setUndo(whatHappened ? { text: whatHappened, draft } : null);
    setProblem(null);
    setDraft(next);
    try {
      localStorage.setItem(KEPT, JSON.stringify(next));
    } catch {
      // Storage is full or blocked: everything still works, it just isn't kept.
    }
  };

  const changeTask = (id: string, part: Partial<NewTask>) =>
    change({ tasks: draft.tasks.map((task) => (task.id === id ? { ...task, ...part } : task)) });

  const withTyped = (): NewTask[] => (adding.trim() ? [...draft.tasks, newTask(adding.trim())] : draft.tasks);

  const add = () => {
    if (!adding.trim()) return addField.current?.focus();
    change({ tasks: withTyped() });
    setAdding('');
    addField.current?.focus();
  };

  const pickTemplate = (id: string) => {
    const template = challengeTemplates.find((t) => t.id === id)!;
    const hadWork = draft.tasks.length > 0 || draft.name.trim() !== '';
    change(
      {
        name: template.name,
        tasks: template.metrics.map(fromTemplate),
        hasStreakBonus: template.settings.enable_streak_bonus,
        perfectDayPoints: template.settings.enable_perfect_day_bonus ? template.settings.perfect_day_bonus_points : 0,
        locksPastDays: template.settings.lock_entries_after_day,
      },
      hadWork ? `Filled in ${template.name}.` : undefined
    );
    setOpenTask(null);
  };

  const start = async () => {
    const tasks = withTyped(); // a task typed but not added still counts
    if (draft.name.trim().length < 3) {
      setProblem({ where: 'name', text: 'Give it a name of at least three letters.' });
      return nameField.current?.focus();
    }
    if (!tasks.length) {
      setProblem({ where: 'tasks', text: 'Add at least one thing to do.' });
      return addField.current?.focus();
    }
    const unfinished = tasks.find(problemWith);
    if (unfinished) {
      setOpenTask(unfinished.id);
      return setProblem({ where: unfinished.id, text: problemWith(unfinished)! });
    }
    const days = draft.days === '' ? null : parseInt(draft.days, 10);
    if (days !== null && !(days >= 1 && days <= 365)) {
      return setProblem({ where: 'days', text: 'Choose between 1 and 365 days, or no end.' });
    }

    setIsStarting(true);
    const result = await createChallenge({
      name: draft.name.trim(),
      description: draft.description.trim() || undefined,
      duration_days: days,
      is_ongoing: days === null,
      starts_at: startOf(draft),
      metrics: tasks.map(toMetric),
      is_public: draft.isPublic,
      is_template: false,
      lock_entries_after_day: draft.locksPastDays,
      show_participant_details: true,
      failure_mode: 'flexible',
      enable_streak_bonus: draft.hasStreakBonus,
      streak_bonus_points: 5,
      enable_perfect_day_bonus: draft.perfectDayPoints > 0,
      perfect_day_bonus_points: draft.perfectDayPoints || 10,
      grace_period_days: 7,
    }).catch(() => null);

    if (!result || result.error || !result.id) {
      setIsStarting(false);
      return setProblem({ where: 'start', text: result?.error || 'That did not go through. Nothing you wrote is lost. Try again.' });
    }
    localStorage.removeItem(KEPT);
    router.push(`/challenges/${result.id}`);
  };

  const says = (where: string) =>
    problem?.where === where && (
      <p role="alert" className="mt-2 text-destructive">
        {problem.text}
      </p>
    );
  const first = parseLocalDate(startOf(draft));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start();
      }}
      noValidate
    >
      <h1 className="text-4xl">Start a challenge</h1>

      <fieldset className="mt-6">
        <legend className="text-muted-foreground">Write your own, or begin with a ready-made one</legend>
        <div className="mt-3 flex flex-wrap gap-2">
          {challengeTemplates.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => pickTemplate(template.id)}
              className="min-h-10 rounded-full border border-input px-4 text-[0.9375rem] outline-none transition-colors hover:border-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              {template.name}
            </button>
          ))}
        </div>
      </fieldset>
      <p role="status" className="min-h-9 pt-2 text-muted-foreground">
        {undo && (
          <>
            {undo.text}{' '}
            <button
              type="button"
              className="text-foreground underline decoration-1 underline-offset-4"
              onClick={() => {
                const { draft: before } = undo;
                change(before);
              }}
            >
              Undo
            </button>
          </>
        )}
      </p>

      <label className="mt-4 block">
        <span className="font-serif text-2xl font-semibold tracking-tight">Name</span>
        <Input
          ref={nameField}
          className="mt-3"
          value={draft.name}
          maxLength={100}
          placeholder="Thirty days of reading"
          autoComplete="off"
          onChange={(e) => change({ name: e.target.value })}
        />
      </label>
      {says('name')}

      <h2 className="mt-10 text-2xl">What to do</h2>
      <ul className="mt-1 divide-y">
        {draft.tasks.map((task) => {
          const isOpen = openTask === task.id;
          return (
            <li key={task.id}>
              <div className="flex min-h-14 items-center gap-2">
                {isOpen ? (
                  <Input
                    aria-label="Name of the task"
                    value={task.name}
                    maxLength={100}
                    onChange={(e) => changeTask(task.id, { name: e.target.value })}
                  />
                ) : (
                  <button
                    type="button"
                    aria-expanded={false}
                    onClick={() => setOpenTask(task.id)}
                    className="min-w-0 flex-1 rounded-lg py-2 text-left outline-none hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="block break-words">{task.name || 'No name yet'}</span>
                    <span className="block text-sm text-muted-foreground">{describeTask(asTask(task))}</span>
                  </button>
                )}
                {isOpen ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => setOpenTask(null)}>
                    Done
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${task.name}`}
                    className="text-muted-foreground"
                    onClick={() => change({ tasks: draft.tasks.filter((t) => t.id !== task.id) }, `Removed ${task.name}.`)}
                  >
                    <X className="size-4" />
                  </Button>
                )}
              </div>
              {isOpen && <TaskFields task={task} onChange={(part) => changeTask(task.id, part)} />}
              {says(task.id)}
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex gap-3">
        <Input
          ref={addField}
          aria-label="Something to do"
          value={adding}
          maxLength={100}
          placeholder={draft.tasks.length ? 'Something else' : 'Walk outside'}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => {
            setAdding(e.target.value);
            setProblem(null);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            add();
          }}
        />
        <Button type="button" variant="outline" onClick={add}>
          Add
        </Button>
      </div>
      {says('tasks')}
      {draft.tasks.length > 0 && (
        <p className="mt-2 text-sm text-muted-foreground">Tap a task to set a goal, or how often.</p>
      )}

      <h2 className="mt-10 mb-3 text-2xl">How long</h2>
      <Choice
        label="How long"
        options={[...LENGTHS.map((n) => ({ value: n, label: `${n} days` })), { value: '', label: 'No end' }, { value: 'other', label: 'Other' }]}
        value={draft.days === '' || LENGTHS.includes(draft.days) ? draft.days : 'other'}
        onChange={(days) => change({ days: days === 'other' ? '14' : days })}
      />
      {draft.days !== '' && !LENGTHS.includes(draft.days) && (
        <label className="mt-3 flex items-center gap-2">
          <Input
            inputMode="numeric"
            className="w-24 text-center"
            aria-label="Number of days"
            value={draft.days === 'none' ? '' : draft.days}
            onChange={(e) => change({ days: e.target.value.replace(/\D/g, '').slice(0, 3) || 'none' })}
          />
          days
        </label>
      )}
      {says('days')}
      <p className="mt-5 mb-2 text-sm text-muted-foreground">Starts</p>
      <Choice
        label="Starts"
        options={[
          { value: 'today', label: 'Today' },
          { value: 'tomorrow', label: 'Tomorrow' },
          { value: 'monday', label: 'Monday' },
          { value: 'other', label: 'Another day' },
        ]}
        value={draft.start}
        onChange={(value) => change({ start: value, otherStart: value === 'other' ? toLocalDateString(addDays(new Date(), 7)) : '' })}
      />
      {draft.start === 'other' && (
        <Input
          type="date"
          aria-label="First day"
          className="mt-3 w-auto"
          min={toLocalDateString(new Date())}
          value={draft.otherStart}
          onChange={(e) => change({ otherStart: e.target.value })}
        />
      )}
      <p className="mt-3 text-muted-foreground">
        {/^\d+$/.test(draft.days)
          ? `From ${format(first, 'MMMM d')} to ${format(addDays(first, parseInt(draft.days, 10) - 1), 'MMMM d')}.`
          : `From ${format(first, 'MMMM d')}.`}
      </p>

      <h2 className="mt-10 mb-3 text-2xl">Who can join</h2>
      <Choice
        label="Who can join"
        options={[
          { value: 'public', label: 'Anyone' },
          { value: 'private', label: 'Only people I invite' },
        ]}
        value={draft.isPublic ? 'public' : 'private'}
        onChange={(value) => change({ isPublic: value === 'public' })}
      />
      <p className="mt-3 text-muted-foreground">
        {draft.isPublic ? 'Anyone can find it, see who takes part, and join.' : 'Nobody finds it without your link.'}
      </p>

      <details className="mt-8">
        <summary className="min-h-11 cursor-pointer content-center text-muted-foreground">More</summary>
        <label className="mt-2 block space-y-2">
          <span className="text-sm text-muted-foreground">A few words about it</span>
          <Textarea
            value={draft.description}
            maxLength={500}
            rows={2}
            onChange={(e) => change({ description: e.target.value })}
          />
        </label>
        <label className="mt-3 flex min-h-11 items-center gap-3">
          <input type="checkbox" checked={draft.hasStreakBonus} onChange={(e) => change({ hasStreakBonus: e.target.checked })} />
          Days in a row earn a little more, up to 20%
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" checked={draft.locksPastDays} onChange={(e) => change({ locksPastDays: e.target.checked })} />
          A day is final once it is over
        </label>
      </details>

      <div className="mt-10">
        <Button type="submit" size="lg" disabled={isStarting}>
          {isStarting ? 'Starting' : 'Start'}
        </Button>
        {says('start')}
      </div>
    </form>
  );
}
