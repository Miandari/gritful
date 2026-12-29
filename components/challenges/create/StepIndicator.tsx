import { cn } from '@/lib/utils';

const STEPS = ['Basics', 'Tasks', 'Settings', 'Review'];

/** Four dots on a line: filled up to where you are, hollow for what is left. */
export function StepIndicator({ currentStep }: { currentStep: number }) {
  return (
    <ol aria-label="Steps" className="mx-auto flex w-full max-w-lg px-4 py-6">
      {STEPS.map((name, i) => {
        const step = i + 1;
        return (
          <li
            key={name}
            aria-current={step === currentStep ? 'step' : undefined}
            className={cn(
              'relative flex flex-1 flex-col items-center gap-2 text-sm',
              step === currentStep ? 'font-medium' : 'text-muted-foreground',
              // the line back to the step before
              i > 0 && 'before:absolute before:top-[7px] before:right-[calc(50%+14px)] before:left-[calc(-50%+14px)] before:h-0.5',
              i > 0 && (step <= currentStep ? 'before:bg-primary' : 'before:bg-border')
            )}
          >
            <span
              className={cn(
                'size-4 rounded-full border-2',
                step <= currentStep ? 'border-primary bg-primary' : 'border-input'
              )}
            />
            {name}
          </li>
        );
      })}
    </ol>
  );
}
