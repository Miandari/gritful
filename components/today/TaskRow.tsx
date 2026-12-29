'use client';

import { useRef, useState } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { FileUpload } from '@/components/ui/file-upload';
import { hasMetricValue } from '@/lib/utils/scoring';
import {
  formatAmount,
  goalOf,
  isAmount,
  isLimit,
  levelOf,
  maxOf,
  stepOf,
  suggestionFor,
  unitOf,
  type Level,
  type Task,
} from '@/lib/today/tasks';
import { cn } from '@/lib/utils';

interface TaskRowProps {
  task: Task;
  value: any;
  /** The last value before this day, offered again. */
  previous: any;
  /** A value, or null to clear it. */
  onChange: (value: any, isTyping?: boolean) => void;
  /** Said after the task's name by screen readers when the day is not today. */
  when?: string;
  /** A few quiet words, such as "This week". */
  aside?: string;
  isLocked?: boolean;
}

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

/** The circle that says something can be done here. Filled is done, half is part of the way. */
function Mark({ level }: { level: Level }) {
  return (
    <span
      className={cn(
        'flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-primary text-primary-foreground transition-colors',
        level === 1 && 'bg-primary',
        level === 0.5 && 'bg-linear-to-r from-primary from-50% to-transparent to-50%'
      )}
    >
      {level === 1 && <Check className="size-4" strokeWidth={3} />}
    </span>
  );
}

/**
 * One task on one day, the same row everywhere. A tap on the circle marks it
 * and a second tap takes the mark back. For an amount the row shows the exact
 * number a tap will save.
 */
export function TaskRow({ task, value, previous, onChange, when, aside, isLocked }: TaskRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null); // what is in the field while someone is in it
  const [cleared, setCleared] = useState<any>(undefined); // so a second tap brings back the same value
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);

  const level = levelOf(task, value);
  const hasValue = hasMetricValue(value) && !(isAmount(task) && level === 0);
  const suggestion = suggestionFor(task, previous);
  const fullName = when ? `${task.name}, ${when}` : task.name;
  const isText = task.type === 'text';

  const tap = () => {
    if (hasValue) {
      setCleared(value);
      setIsOpen(false);
      setDraft(null);
      onChange(null);
      return;
    }
    const next = cleared ?? suggestion;
    if (next !== undefined) onChange(next);
    else if (isText) field.current?.focus();
    else setIsOpen(true);
  };

  const button = (label?: React.ReactNode, rest?: React.ReactNode) => (
    <button
      type="button"
      disabled={isLocked}
      aria-pressed={level === 0.5 ? 'mixed' : level === 1}
      aria-label={label ? undefined : fullName}
      onClick={tap}
      className={cn(
        'flex min-h-12 touch-manipulation items-center gap-3.5 rounded-lg text-left disabled:cursor-default',
        label ? 'min-w-0 flex-1' : 'shrink-0',
        FOCUS
      )}
    >
      <Mark level={level} />
      {label}
      {rest && <span className="ml-auto shrink-0 pl-2 text-sm text-muted-foreground">{rest}</span>}
    </button>
  );

  const name = (note?: string) => (
    <span className="min-w-0 break-words">
      {task.name}
      {when && <span className="sr-only">, {when}</span>}
      {note && <span className="block text-sm text-muted-foreground">{note}</span>}
    </span>
  );

  if (isAmount(task) && (hasValue || isOpen)) {
    return (
      <li className="flex items-center gap-2">
        {button(name(aside))}
        <Stepper
          task={task}
          value={hasValue ? Number(value) : undefined}
          label={fullName}
          isLocked={isLocked}
          startsFocused={isOpen && !hasValue}
          onChange={onChange}
          onLeave={() => setIsOpen(false)}
        />
      </li>
    );
  }

  if (isText) {
    const limit = task.config?.maxLength;
    return (
      <li className="flex items-start gap-3.5">
        {button()}
        <label className="min-w-0 flex-1 pb-2">
          <span className="block pt-3 leading-tight">
            {task.name}
            {when && <span className="sr-only">, {when}</span>}
          </span>
          <textarea
            ref={field}
            rows={1}
            disabled={isLocked}
            maxLength={limit}
            value={draft ?? (value || '')}
            placeholder={suggestion ?? (task.config?.placeholder || 'Write a few words')}
            onFocus={() => setDraft(value || '')}
            onChange={(e) => {
              setDraft(e.target.value);
              onChange(e.target.value.trim() || null, true);
            }}
            onBlur={() => setDraft(null)}
            className="field-sizing-content block max-h-60 min-h-10 w-full resize-none rounded-none border-b-[1.5px] border-input bg-transparent py-2 outline-none placeholder:text-muted-foreground focus-visible:border-primary"
          />
        </label>
      </li>
    );
  }

  if (task.type === 'choice') {
    const many = Boolean(task.config?.allowMultiple);
    const chosen: string[] = Array.isArray(value) ? value : value ? [value] : [];
    const pick = (option: string) => {
      const isOn = chosen.includes(option);
      if (!many) return onChange(isOn ? null : option);
      const next = isOn ? chosen.filter((o) => o !== option) : [...chosen, option];
      onChange(next.length ? next : null);
    };
    return (
      <li>
        <div className="flex min-h-12 items-center gap-3.5">
          <Mark level={level} />
          {name(aside)}
        </div>
        <div role="group" aria-label={fullName} className="flex flex-wrap gap-2 pb-2 pl-[2.625rem]">
          {task.config?.options?.map((option) => (
            <button
              key={option}
              type="button"
              disabled={isLocked}
              aria-pressed={chosen.includes(option)}
              onClick={() => pick(option)}
              className={cn(
                'min-h-10 rounded-full border-[1.5px] px-4 text-[0.9375rem] transition-colors',
                chosen.includes(option) ? 'border-primary bg-primary text-primary-foreground' : 'border-input hover:border-foreground',
                FOCUS
              )}
            >
              {option}
            </button>
          ))}
        </div>
      </li>
    );
  }

  if (task.type === 'file') {
    return (
      <li>
        <div className="flex min-h-12 items-center gap-3.5">
          <Mark level={level} />
          {name(aside)}
          {!hasValue && !isOpen && (
            <button
              type="button"
              disabled={isLocked}
              onClick={() => setIsOpen(true)}
              className={cn('ml-auto min-h-11 shrink-0 rounded-lg underline decoration-1 underline-offset-4', FOCUS)}
            >
              Add a photo
            </button>
          )}
        </div>
        {(hasValue || isOpen) && (
          <div className="pb-2 pl-[2.625rem]">
            <FileUpload
              maxFiles={3}
              existingUrls={Array.isArray(value) ? value : []}
              disabled={isLocked}
              onUpload={(urls) => onChange(urls.length ? urls : null)}
            />
          </div>
        )}
      </li>
    );
  }

  const unit = unitOf(task);
  const offer = cleared ?? suggestion;
  const hint = !isAmount(task)
    ? null
    : offer !== undefined
      ? `${hasMetricValue(previous) || cleared !== undefined ? '' : 'Goal '}${formatAmount(Number(offer))} ${unit}`
      : isLimit(task)
        ? `At most ${formatAmount(goalOf(task) ?? 0)} ${unit}`
        : unit || 'How many?';

  return <li className="flex">{button(name(hint ? aside : undefined), hint || aside)}</li>;
}

interface StepperProps {
  task: Task;
  value: number | undefined;
  label: string;
  isLocked?: boolean;
  startsFocused: boolean;
  onChange: (value: any, isTyping?: boolean) => void;
  onLeave: () => void;
}

/** Less, the number, more. The number can be typed too. */
function Stepper({ task, value, label, isLocked, startsFocused, onChange, onLeave }: StepperProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const step = stepOf(task);
  const max = maxOf(task);
  const goal = goalOf(task);
  const unit = unitOf(task);
  const least = isLimit(task) ? 0 : 0.01;
  const shown = draft ?? (value === undefined ? '' : String(value));

  const move = (by: 1 | -1) => {
    const from = value ?? 0;
    // Never past the ends, and never up when someone asks for less.
    const next = by > 0 ? Math.min(max, from + step) : Math.max(isLimit(task) ? 0 : Math.min(step, from), from - step);
    setDraft(null);
    onChange(Math.round(next * 100) / 100);
  };

  const read = (text: string) => {
    const n = parseFloat(text.replace(',', '.'));
    return Number.isFinite(n) && n >= least && n <= max ? n : undefined;
  };

  const leave = () => {
    if (draft !== null && draft.trim() !== '' && read(draft) === undefined) {
      const typed = parseFloat(draft.replace(',', '.'));
      const kept = value === undefined ? 'Nothing was saved.' : `Kept ${formatAmount(value)} ${unit}.`;
      toast(typed > max ? `The most is ${formatAmount(max)} ${unit}. ${kept}` : kept, { duration: 5000 });
    }
    setDraft(null);
    onLeave();
  };

  const round = cn('flex size-11 touch-manipulation items-center justify-center rounded-full transition-colors hover:bg-muted disabled:opacity-40', FOCUS);

  return (
    <span className="flex shrink-0 items-center">
      <button type="button" className={round} aria-label={`Less, ${label}`} disabled={isLocked} onClick={() => move(-1)}>
        <Minus className="size-4.5" />
      </button>
      <label className="flex items-center gap-1 whitespace-nowrap text-[0.9375rem] text-muted-foreground">
        <input
          inputMode="decimal"
          autoComplete="off"
          autoFocus={startsFocused}
          disabled={isLocked}
          aria-label={`${label}${unit ? ` in ${unit}` : ''}`}
          value={shown}
          style={{ width: `${Math.max(2, shown.length) + 0.8}ch` }}
          onFocus={(e) => {
            setDraft(value === undefined ? '' : String(value));
            const input = e.currentTarget;
            setTimeout(() => input.select());
          }}
          onChange={(e) => {
            setDraft(e.target.value);
            const n = read(e.target.value);
            if (n !== undefined) onChange(n, true);
          }}
          onBlur={leave}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              move(e.key === 'ArrowUp' ? 1 : -1);
            }
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          className="h-11 rounded-md bg-transparent text-center text-base font-medium text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        {goal !== undefined && !isLimit(task) && value !== undefined && value < goal ? `of ${formatAmount(goal)}` : unit}
      </label>
      <button type="button" className={round} aria-label={`More, ${label}`} disabled={isLocked} onClick={() => move(1)}>
        <Plus className="size-4.5" />
      </button>
    </span>
  );
}
