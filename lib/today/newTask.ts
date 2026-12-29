import { generateMetricId, type MetricFormData } from '@/lib/validations/challenge';
import type { Task } from '@/lib/today/tasks';

export type Kind = 'boolean' | 'duration' | 'number' | 'text' | 'choice' | 'file';
export type HowOften = 'daily' | 'weekly' | 'monthly' | 'onetime';

/** A task while someone is still writing it. Numbers stay text until they are done typing. */
export interface NewTask {
  id: string;
  name: string;
  kind: Kind;
  howOften: HowOften;
  isOptional: boolean;
  goal: string;
  isLimit: boolean;
  unit: string;
  options: string;
  /** Rules that came with a ready-made challenge and have no field here. */
  rest: Partial<MetricFormData>;
}

export const KINDS: { value: Kind; label: string }[] = [
  { value: 'boolean', label: 'Done or not' },
  { value: 'duration', label: 'Minutes' },
  { value: 'number', label: 'A number' },
  { value: 'text', label: 'A few words' },
  { value: 'choice', label: 'Pick one' },
  { value: 'file', label: 'A photo' },
];
export const HOW_OFTEN: { value: HowOften; label: string }[] = [
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
  { value: 'onetime', label: 'Once' },
];

// Ten, so that the 4% for each day in a row amounts to something.
const POINTS = 10;

export const newTask = (name: string): NewTask => ({
  id: generateMetricId(),
  name,
  kind: 'boolean',
  howOften: 'daily',
  isOptional: false,
  goal: '',
  isLimit: false,
  unit: '',
  options: '',
  rest: {},
});

export const fromTemplate = (metric: Omit<MetricFormData, 'id' | 'order' | 'frequency'>): NewTask => ({
  ...newTask(metric.name),
  kind: metric.type as Kind,
  isOptional: !metric.required,
  goal: metric.threshold === undefined ? '' : String(metric.threshold),
  isLimit: metric.threshold_type === 'max',
  unit: metric.config?.units || '',
  options: metric.config?.options?.join(', ') || '',
  rest: metric,
});

const goalNumber = (task: NewTask) => parseFloat(task.goal.replace(',', '.'));
export const optionsOf = (task: NewTask) => [...new Set(task.options.split(',').map((o) => o.trim()).filter(Boolean))];

/** What is still missing, in words, or null when the task can be used. */
export function problemWith(task: NewTask): string | null {
  if (!task.name.trim()) return 'Give this task a name.';
  if (task.kind === 'choice' && optionsOf(task).length < 2) return 'Write at least two options, with a comma between them.';
  if (task.kind === 'number' || task.kind === 'duration') {
    if (task.goal.trim() && !(goalNumber(task) > 0)) return 'The goal has to be a number above zero.';
    if (task.isLimit && !task.goal.trim()) return 'Say how much is the most.';
  }
  return null;
}

export function toMetric(task: NewTask, order: number): MetricFormData {
  const isAmount = task.kind === 'number' || task.kind === 'duration';
  const hasGoal = isAmount && task.goal.trim() !== '';
  const isSameKind = task.rest.type === task.kind;
  const { threshold: _, threshold_type: __, tiers: ___, ...rest } = task.rest;

  return {
    points: POINTS,
    ...rest,
    id: task.id,
    order,
    name: task.name.trim(),
    type: task.kind,
    required: !task.isOptional,
    frequency: task.howOften,
    // Reminders and one-time tasks look at when a task was made
    ...(task.howOften === 'onetime' && { created_at: new Date().toISOString() }),
    // Partial credit needs a goal to be part of
    scoring_mode: isSameKind && hasGoal && !task.isLimit ? task.rest.scoring_mode : 'binary',
    ...(hasGoal && { threshold: goalNumber(task), threshold_type: task.isLimit ? ('max' as const) : ('min' as const) }),
    config: {
      ...(isSameKind ? task.rest.config : {}),
      ...(isAmount && { min: 0 }),
      ...(task.kind === 'number' && task.unit.trim() && { units: task.unit.trim() }),
      ...(task.kind === 'choice' && { options: optionsOf(task) }),
    },
  };
}

export const asTask = (task: NewTask) => toMetric(task, 0) as unknown as Task;
