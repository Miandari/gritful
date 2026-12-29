'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, unstable_isUnrecognizedActionError as isOldVersion } from 'next/navigation';
import toast from 'react-hot-toast';
import { saveDailyEntry } from '@/app/actions/entries';
import { savePeriodicTaskCompletion, deletePeriodicTaskCompletion } from '@/app/actions/periodicTasks';
import { saveOnetimeTaskCompletion, deleteOnetimeTaskCompletion } from '@/app/actions/onetimeTasks';
import { forgetToday } from '@/lib/today/kept';
import { readUnsaved, writeUnsaved } from '@/lib/today/unsaved';
import { getUserTimezone } from '@/lib/utils/dates';

type Values = Record<string, any>;

interface Day {
  values: Values;
  note: string;
  /** When the server wrote it, in milliseconds. */
  at: number;
}

export interface LongTask {
  id: string;
  frequency: 'weekly' | 'monthly' | 'onetime';
  /** First day of the week or month, or empty for a one-time task. */
  period: string;
}

type Edit =
  | { kind: 'day'; participationId: string; date: string; values: Values; note?: string }
  | { kind: 'task'; participationId: string; task: LongTask; value: any };

export const dayKey = (participationId: string, date: string) => `${participationId}|${date}`;
export const taskKey = (participationId: string, taskId: string, period: string) =>
  `${participationId}|${taskId}|${period}`;

const TAP_DELAY = 500;
const TYPING_DELAY = 1200;
const RETRY_DELAY = 15000;
const UNSAVED = 'unsaved'; // id of the one message that stays until everything is saved

// Someone can leave right after a tap. The save still finishes, but the browser's
// Back button then brings the page as it was before it. These outlive the page
// so that the next one knows to ask for fresh data.
let sending: Promise<void> = Promise.resolve();
let savedAfterLeaving = false;

/** Not a refusal: the same change may well go through later. */
class NotSavedYet extends Error {
  constructor(readonly isSignedOut: boolean) {
    super('Not saved yet');
  }
}

/** Why the server refused a change, or null if it was saved. */
function refusal(result: { success: boolean; error?: string; canRetry?: boolean }): string | null {
  if (result.success) return null;
  const isSignedOut = result.error === 'Not authenticated';
  if (result.canRetry || isSignedOut) throw new NotSavedYet(isSignedOut);
  return result.error || 'That could not be saved';
}

/**
 * Everything marked or typed on Today, saved on its own as you go.
 *
 * The screen shows a change at once and it is sent shortly after, one request
 * at a time, with only what changed. If that fails the change stays on screen
 * and is tried again, and the person is told. A change the server refuses is
 * taken back, with the reason.
 */
export function useDayLog(stored: { days: Record<string, Day>; tasks: Record<string, any> }) {
  const router = useRouter();
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [savedDays, setSavedDays] = useState<Record<string, Day>>({});
  const [savedTasks, setSavedTasks] = useState<Record<string, any>>({});
  const [streaks, setStreaks] = useState<Record<string, number>>({});

  const pending = useRef<Record<string, Edit>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isBusy = useRef(false);
  const isHere = useRef(true);
  const isReloading = useRef(false);

  const update = useCallback((next: Record<string, Edit>) => {
    pending.current = next;
    writeUnsaved(next);
    setEdits(next);
  }, []);

  const send = useCallback(async (key: string, edit: Edit) => {
    const { participationId } = edit;
    const timezone = getUserTimezone();

    if (edit.kind === 'task') {
      const { task, value } = edit;
      const result =
        value === null
          ? task.frequency === 'onetime'
            ? await deleteOnetimeTaskCompletion(participationId, task.id, timezone)
            : await deletePeriodicTaskCompletion(participationId, task.id, task.period, timezone)
          : task.frequency === 'onetime'
            ? await saveOnetimeTaskCompletion({ participantId: participationId, taskId: task.id, value, replace: true, timezone })
            : await savePeriodicTaskCompletion({ participantId: participationId, taskId: task.id, frequency: task.frequency, value, replace: true, timezone });
      const refused = refusal(result);
      if (!refused) setSavedTasks((all) => ({ ...all, [key]: value }));
      return refused;
    }

    const result = await saveDailyEntry({
      participantId: participationId,
      changes: edit.values,
      notes: edit.note,
      targetDate: edit.date,
      timezone,
    });
    const refused = refusal(result);
    if (refused || !result.entry) return refused;

    const { entry, stats, newAchievements } = result;
    setSavedDays((all) => ({
      ...all,
      [key]: {
        values: entry.metricData,
        note: entry.notes === undefined ? all[key]?.note ?? '' : entry.notes || '',
        at: Date.parse(entry.updatedAt),
      },
    }));
    if (stats) setStreaks((all) => ({ ...all, [participationId]: stats.current_streak }));
    newAchievements?.forEach((a) => toast(`${a.name}: ${a.description}`, { duration: 6000 }));
    return null;
  }, []);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (isBusy.current) return;
    isBusy.current = true;
    let finish = () => {};
    sending = new Promise((resolve) => (finish = resolve));

    try {
      for (let key = Object.keys(pending.current)[0]; key; key = Object.keys(pending.current)[0]) {
        const sent = pending.current[key];
        const refused = await send(key, sent);

        // Keep only what changed again while this was on its way.
        const now = pending.current[key];
        const rest = { ...pending.current };
        delete rest[key];
        if (!refused && now !== sent && now?.kind === 'day' && sent.kind === 'day') {
          const values = Object.fromEntries(Object.entries(now.values).filter(([id, v]) => sent.values[id] !== v));
          const note = now.note === sent.note ? undefined : now.note;
          if (Object.keys(values).length || note !== undefined) rest[key] = { ...now, values, note };
        } else if (!refused && now?.kind === 'task' && sent.kind === 'task' && now.value !== sent.value) {
          rest[key] = now;
        }
        update(rest);
        if (!isHere.current) savedAfterLeaving = true;

        if (refused) {
          toast.error(refused, { duration: 6000 });
          router.refresh();
        }
      }
      toast.dismiss(UNSAVED);
    } catch (error) {
      if (isOldVersion(error)) {
        // The app was updated while this page was open. Load the new one, which
        // finds the unsaved changes and sends them.
        isReloading.current = true;
        await forgetToday();
        window.location.reload();
        return;
      }
      const isSignedOut = error instanceof NotSavedYet && error.isSignedOut;
      toast.error(
        <span>
          {isSignedOut ? 'You have been signed out.' : 'Not saved yet.'}{' '}
          <button
            type="button"
            className="underline underline-offset-4"
            onClick={() => {
              if (!isSignedOut) return retry.current();
              isReloading.current = true;
              window.location.assign('/login?redirect=/dashboard/today');
            }}
          >
            {isSignedOut ? 'Log in to save this' : 'Try again'}
          </button>
        </span>,
        { id: UNSAVED, duration: Infinity }
      );
      timer.current = setTimeout(() => retry.current(), RETRY_DELAY);
    } finally {
      isBusy.current = false;
      finish();
    }
  }, [router, send, update]);

  const retry = useRef(flush);
  useEffect(() => {
    retry.current = flush;
  }, [flush]);

  // Taps go out together after a moment. Typing waits until it pauses.
  const schedule = useCallback(
    (isTyping: boolean) => {
      if (timer.current && !isTyping) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, isTyping ? TYPING_DELAY : TAP_DELAY);
    },
    [flush]
  );

  useEffect(() => {
    isHere.current = true;
    sending.then(() => {
      if (!savedAfterLeaving) return;
      savedAfterLeaving = false;
      router.refresh();
    });

    const left = readUnsaved<Edit>();
    if (Object.keys(left).length) {
      update({ ...left, ...pending.current });
      flush();
    }

    const hasUnsaved = () => Object.keys(pending.current).length > 0;
    const onHide = () => {
      if (document.visibilityState === 'hidden' && hasUnsaved()) flush();
    };
    const onOnline = () => {
      if (hasUnsaved()) flush();
    };
    const onLeave = (event: BeforeUnloadEvent) => {
      if (hasUnsaved() && !isReloading.current) event.preventDefault();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('online', onOnline);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('beforeunload', onLeave);
      isHere.current = false;
      if (hasUnsaved()) flush();
    };
  }, [flush, router, update]);

  const day = (participationId: string, date: string): Day => {
    const key = dayKey(participationId, date);
    const fromPage = stored.days[key];
    const fromSave = savedDays[key];
    const base = fromSave && (!fromPage || fromSave.at >= fromPage.at) ? fromSave : fromPage;
    const edit = edits[key];
    return {
      at: base?.at || 0,
      values: { ...base?.values, ...(edit?.kind === 'day' && edit.values) },
      note: (edit?.kind === 'day' ? edit.note : undefined) ?? base?.note ?? '',
    };
  };

  const changeDay = (participationId: string, date: string, part: { values?: Values; note?: string }, isTyping = false) => {
    const key = dayKey(participationId, date);
    const old = pending.current[key];
    const before = old?.kind === 'day' ? old : undefined;
    update({
      ...pending.current,
      [key]: {
        kind: 'day',
        participationId,
        date,
        values: { ...before?.values, ...part.values },
        note: part.note ?? before?.note,
      },
    });
    schedule(isTyping);
  };

  return {
    valuesOf: (participationId: string, date: string) => day(participationId, date).values,
    noteOf: (participationId: string, date: string) => day(participationId, date).note,
    /** Give a task a value on a day, or null to clear it. */
    setValues: (participationId: string, date: string, values: Values, isTyping?: boolean) =>
      changeDay(participationId, date, { values }, isTyping),
    setNote: (participationId: string, date: string, note: string) =>
      changeDay(participationId, date, { note }, true),

    /** Value of a weekly, monthly or one-time task, or undefined. */
    taskValue: (participationId: string, taskId: string, period: string) => {
      const key = taskKey(participationId, taskId, period);
      const edit = edits[key];
      const value = edit?.kind === 'task' ? edit.value : key in savedTasks ? savedTasks[key] : stored.tasks[key];
      return value ?? undefined;
    },
    setTask: (participationId: string, task: LongTask, value: any, isTyping = false) => {
      const key = taskKey(participationId, task.id, task.period);
      update({ ...pending.current, [key]: { kind: 'task', participationId, task, value } });
      schedule(isTyping);
    },

    streakOf: (participationId: string) => streaks[participationId],
  };
}
