'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { drawPath } from '@/lib/motion';
import { cn } from '@/lib/utils';
import type { ComposerStep, StepId, StepState } from './composer-state';

const EASE = [0.22, 1, 0.36, 1] as const;

const SPOKEN: Record<StepState, string> = {
  complete: 'done',
  current: 'to do now',
  optional: 'optional',
  upcoming: 'not yet',
};

function StepMark({ state, number }: { state: StepState; number: number }) {
  const reduced = useReducedMotion();
  return (
    <motion.span
      key={state}
      aria-hidden="true"
      initial={reduced ? false : { scale: 0.86, opacity: 0.6 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: 0.22, ease: EASE }}
      className={cn(
        'relative z-10 grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold tabular-nums transition-colors duration-200',
        state === 'complete' && 'bg-brand text-brand-foreground shadow-glow',
        state === 'current' && 'bg-card text-brand ring-2 ring-brand',
        state === 'optional' && 'border-2 border-dashed border-brand/45 bg-card text-brand',
        state === 'upcoming' && 'border border-border bg-muted/70 text-muted-foreground',
      )}
    >
      {state === 'complete' ? (
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <motion.path
            d="M5 12.5l4.5 4.5L19 7.5"
            variants={drawPath}
            custom={1}
            initial={reduced ? 'show' : 'hidden'}
            animate="show"
          />
        </svg>
      ) : (
        number
      )}
    </motion.span>
  );
}

/**
 * Write, Images, Send. Each step ticks with a drawn check when it is done, and
 * the rule between steps fills as the writer moves along. Tapping a step
 * scrolls to its section.
 */
export function ComposerStepper({
  steps,
  onSelect,
  className,
}: {
  steps: ComposerStep[];
  onSelect: (id: StepId) => void;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const firstCurrent = steps.findIndex((step) => step.state === 'current');

  return (
    <nav aria-label="Steps to send this note" className={className}>
      <ol className="grid grid-cols-3">
        {steps.map((step, index) => {
          const passed = step.state === 'complete' || step.state === 'optional';
          return (
            <li key={step.id} className="relative min-w-0">
              {index < steps.length - 1 && (
                <span
                  aria-hidden="true"
                  className="absolute left-[calc(50%+1.75rem)] right-[calc(-50%+1.75rem)] top-[1.625rem] h-0.5 overflow-hidden rounded-full bg-border"
                >
                  <motion.span
                    className="block h-full w-full origin-left bg-brand"
                    initial={false}
                    animate={{ scaleX: passed ? 1 : 0 }}
                    transition={{ duration: reduced ? 0 : 0.45, ease: EASE }}
                  />
                </span>
              )}
              <button
                type="button"
                onClick={() => onSelect(step.id)}
                aria-current={index === firstCurrent ? 'step' : undefined}
                className="group flex min-h-11 w-full min-w-0 flex-col items-center gap-1.5 rounded-xl px-1 py-1.5 text-center transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <StepMark state={step.state} number={index + 1} />
                <span
                  className={cn(
                    'text-sm font-medium',
                    step.state === 'upcoming' ? 'text-muted-foreground' : 'text-foreground',
                  )}
                >
                  {step.label}
                </span>
                <span className="max-w-full truncate text-2xs text-muted-foreground">
                  {step.hint}
                </span>
                <span className="sr-only">, {SPOKEN[step.state]}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
