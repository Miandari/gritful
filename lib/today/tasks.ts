import { calculateMetricPoints, hasMetricValue, type MetricWithScoring } from '@/lib/utils/scoring';

export interface Task extends MetricWithScoring {
  starts_at?: string;
  ends_at?: string;
  deadline?: string;
  config: {
    max?: number;
    units?: string;
    options?: string[];
    allowMultiple?: boolean;
    maxLength?: number;
    placeholder?: string;
  };
}

/** Nothing yet, partly there, or done. */
export type Level = 0 | 0.5 | 1;

export const isAmount = (task: Task) => task.type === 'number' || task.type === 'duration';

/** "At most two coffees": less is better, and none at all is an answer. */
export const isLimit = (task: Task) => isAmount(task) && task.threshold_type === 'max';

export function levelOf(task: Task, value: any): Level {
  if (!hasMetricValue(value)) return 0;
  const points = calculateMetricPoints(task, value);
  if (!isAmount(task)) return points > 0 ? 1 : 0;
  if (isLimit(task)) return points > 0 ? 1 : 0.5;
  if (Number(value) <= 0) return 0;
  const goal = goalOf(task);
  return points > 0 && (goal === undefined || Number(value) >= goal) ? 1 : 0.5;
}

/** What it takes, or for a limit the most it may be. */
export function goalOf(task: Task): number | undefined {
  if (!isAmount(task)) return undefined;
  if (task.scoring_mode === 'tiered' && task.tiers?.length) {
    return Math.max(...task.tiers.map((tier) => tier.threshold));
  }
  // A scaled task without a goal is scored out of 100.
  return task.threshold ?? (task.scoring_mode === 'scaled' ? 100 : undefined);
}

export const unitOf = (task: Task) => (task.type === 'duration' ? 'min' : task.config?.units || '');

/**
 * The most anyone can log in a day. The task builder stores the limit of an
 * "at most" task as its maximum too, but going over it is worth recording.
 */
export const maxOf = (task: Task) =>
  Math.min((!isLimit(task) && task.config?.max) || Infinity, task.type === 'duration' ? 1440 : Infinity);

/** How much one press of plus or minus changes: about a tenth of the goal, in round numbers. */
export function stepOf(task: Task): number {
  if (/^h(ou)?rs?$/i.test(unitOf(task))) return 0.5;
  const tenth = (goalOf(task) || 0) / 10;
  if (task.type === 'duration' && tenth < 5) return 5;
  if (tenth <= 1.5) return 1;
  const size = 10 ** Math.floor(Math.log10(tenth));
  return [1, 2, 5, 10].map((n) => n * size).find((n) => n >= tenth) || size;
}

export const formatAmount = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

/** A title you read for weeks can be repeated. Yesterday's reflection can't. */
const isRepeatable = (task: Task, value: any) =>
  hasMetricValue(value) &&
  task.type !== 'file' &&
  (task.type !== 'text' || (String(value).length <= 60 && !String(value).includes('\n')));

/**
 * What one tap saves: the value from last time, or else the goal. Undefined
 * when only the person can say, so that the tap opens the field instead.
 */
export function suggestionFor(task: Task, previous: any): any {
  if (task.type === 'boolean') return true;
  if (isRepeatable(task, previous)) return previous;
  return isAmount(task) && !isLimit(task) ? goalOf(task) : undefined;
}

/** A day's values that make sense to repeat, for "As yesterday". */
export function repeatable(tasks: Task[], values: Record<string, any>): Record<string, any> {
  return Object.fromEntries(
    tasks.filter((task) => isRepeatable(task, values[task.id])).map((task) => [task.id, values[task.id]])
  );
}
