'use client';

import { useId, useRef, type KeyboardEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  /** Keep the label for screen readers only. */
  labelHidden?: boolean;
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentOption<T>[];
  disabled?: boolean;
  className?: string;
}

/**
 * A small radio group drawn as one pill: one tap to switch, arrow keys to move.
 * The highlight glides between options (instantly with reduced motion).
 */
export function SegmentedControl<T extends string>({
  label,
  labelHidden = false,
  value,
  onChange,
  options,
  disabled = false,
  className,
}: SegmentedControlProps<T>) {
  const id = useId();
  const labelId = `${id}label`;
  const reduced = useReducedMotion();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  const select = (index: number) => {
    const next = (index + options.length) % options.length;
    const option = options[next];
    if (!option) return;
    onChange(option.value);
    refs.current[next]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        event.preventDefault();
        select(current + 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        event.preventDefault();
        select(current - 1);
        break;
      case 'Home':
        event.preventDefault();
        select(0);
        break;
      case 'End':
        event.preventDefault();
        select(options.length - 1);
        break;
      default:
    }
  };

  return (
    <div className={cn('flex min-w-0 items-center gap-3', className)}>
      <span
        id={labelId}
        className={cn('shrink-0 text-xs font-medium text-muted-foreground', labelHidden && 'sr-only')}
      >
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-disabled={disabled || undefined}
        onKeyDown={onKeyDown}
        className={cn(
          'relative inline-flex min-w-0 rounded-xl border border-border/80 bg-muted/60 p-1',
          disabled && 'opacity-60',
        )}
      >
        {options.map((option, index) => {
          const checked = index === current;
          const Icon = option.icon;
          return (
            <button
              key={option.value}
              ref={(node) => {
                refs.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              disabled={disabled}
              onClick={() => onChange(option.value)}
              className={cn(
                'relative inline-flex min-h-11 min-w-0 items-center justify-center rounded-lg px-3.5 text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed',
                checked ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {checked && (
                <motion.span
                  layoutId={`${id}pill`}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-lg bg-card shadow-soft ring-1 ring-border/80"
                  transition={
                    reduced ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 40 }
                  }
                />
              )}
              <span className="relative z-10 inline-flex min-w-0 items-center gap-2">
                {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
                <span className="truncate">{option.label}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
