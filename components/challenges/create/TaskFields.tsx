'use client';

import { Input } from '@/components/ui/input';
import { HOW_OFTEN, KINDS, type NewTask } from '@/lib/today/newTask';
import { cn } from '@/lib/utils';

/** A row of choices where one is always picked. */
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'min-h-10 rounded-full border-[1.5px] px-4 text-[0.9375rem] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            option.value === value ? 'border-foreground bg-foreground text-background' : 'border-input hover:border-foreground'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const LINE = 'text-sm text-muted-foreground';

/** How one task works. Opens under its name; most tasks never need it. */
export function TaskFields({ task, onChange }: { task: NewTask; onChange: (change: Partial<NewTask>) => void }) {
  const isAmount = task.kind === 'number' || task.kind === 'duration';
  const unit = task.kind === 'duration' ? 'minutes' : task.unit || 'a day';

  return (
    <div className="space-y-5 pt-2 pb-5">
      <div className="space-y-2">
        <p className={LINE}>What to mark</p>
        <Choice label="What to mark" options={KINDS} value={task.kind} onChange={(kind) => onChange({ kind })} />
      </div>
      {task.kind === 'number' && (
        <label className="block space-y-2">
          <span className={LINE}>Of what?</span>
          <Input value={task.unit} maxLength={20} placeholder="glasses, pages, steps" onChange={(e) => onChange({ unit: e.target.value })} />
        </label>
      )}
      {isAmount && (
        <div className="space-y-2">
          <p className={LINE}>Goal, if there is one</p>
          <div className="flex flex-wrap items-center gap-3">
            <Choice
              label="Goal"
              options={[
                { value: 'min', label: 'At least' },
                { value: 'max', label: 'At most' },
              ]}
              value={task.isLimit ? 'max' : 'min'}
              onChange={(value) => onChange({ isLimit: value === 'max' })}
            />
            <label className="flex items-center gap-2">
              <span className="sr-only">Goal in {unit}</span>
              <Input
                inputMode="decimal"
                className="w-24 text-center"
                value={task.goal}
                placeholder={task.kind === 'duration' ? '30' : '8'}
                onChange={(e) => onChange({ goal: e.target.value })}
              />
              <span className="text-muted-foreground">{unit}</span>
            </label>
          </div>
        </div>
      )}
      {task.kind === 'choice' && (
        <label className="block space-y-2">
          <span className={LINE}>Options, with a comma between them</span>
          <Input value={task.options} placeholder="Good, Fine, Rough" onChange={(e) => onChange({ options: e.target.value })} />
        </label>
      )}
      <div className="space-y-2">
        <p className={LINE}>How often</p>
        <Choice label="How often" options={HOW_OFTEN} value={task.howOften} onChange={(howOften) => onChange({ howOften })} />
      </div>
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" checked={task.isOptional} onChange={(e) => onChange({ isOptional: e.target.checked })} />
        A day counts without it
      </label>
    </div>
  );
}
