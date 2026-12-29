import { formatAmount, goalOf, isLimit, unitOf, type Task } from './tasks';

const HOW_OFTEN: Record<string, string> = { weekly: 'every week', monthly: 'every month', onetime: 'once' };

/** What a task asks for, in words: "7 hours, every day". */
export function describeTask(task: Task): string {
  const goal = goalOf(task);
  const amount =
    goal === undefined ? null : `${isLimit(task) ? 'at most ' : ''}${formatAmount(goal)} ${unitOf(task)}`.trim();
  return [amount, HOW_OFTEN[task.frequency || ''] || 'every day', !task.required && 'if you like'].filter(Boolean).join(', ');
}
