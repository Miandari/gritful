import { describeTask } from '@/lib/today/describe';
import type { Task } from '@/lib/today/tasks';
import { getDeadlineText } from '@/lib/utils/deadlines';

/** What a challenge asks for, in words. */
export function TaskList({ tasks }: { tasks: Task[] }) {
  return (
    <ul className="divide-y">
      {tasks.map((task) => (
        <li key={task.id} className="flex flex-wrap justify-between gap-x-4 py-2.5">
          <span>
            {task.name}
            <span className="block text-sm text-muted-foreground">
              {[describeTask(task), task.deadline && getDeadlineText(task.deadline).toLowerCase()].filter(Boolean).join(', ')}
            </span>
          </span>
          <span className="text-sm text-muted-foreground">
            {task.points || 1} {(task.points || 1) === 1 ? 'point' : 'points'}
          </span>
        </li>
      ))}
    </ul>
  );
}
