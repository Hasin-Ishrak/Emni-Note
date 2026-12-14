'use client';

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { cn } from '@/lib/utils';
import { TITLE_MAX, TITLE_MIN } from './composer-state';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

interface TitleFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Enter moves on to the text instead of adding a line break. */
  onEnter?: () => void;
  /** A server or submit error; replaces the hint while shown. */
  error?: string | null;
  disabled?: boolean;
  id?: string;
}

/**
 * The note's title as a real field: a soft framed box with the text centered
 * both ways. It grows with long titles instead of scrolling, and its line
 * height leaves room for the serif descenders.
 */
export function TitleField({
  value,
  onChange,
  onEnter,
  error,
  disabled = false,
  id = 'note-title',
}: TitleFieldProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const hintId = useId();
  const counterId = useId();
  const [touched, setTouched] = useState(false);

  const length = value.length;
  const trimmed = value.trim().length;
  const localProblem =
    touched && trimmed > 0 && trimmed < TITLE_MIN
      ? `A title needs at least ${TITLE_MIN} characters.`
      : null;
  const problem = error ?? localProblem;
  const nearLimit = length >= TITLE_MAX - 20;

  /** Sizes the box to its text, so it never scrolls or clips. */
  const fit = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = 'auto';
    const borders = element.offsetHeight - element.clientHeight;
    element.style.height = `${element.scrollHeight + borders}px`;
  }, []);

  useIsoLayoutEffect(() => {
    fit();
  }, [value, fit]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    // The serif face may arrive after first paint and change the line height.
    void document.fonts?.ready.then(() => fit());
    if (typeof ResizeObserver === 'undefined') return;
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      fit();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [fit]);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onEnter?.();
    }
  };

  return (
    <div>
      <label htmlFor={id} className="sr-only">
        Note title
      </label>
      <textarea
        ref={ref}
        id={id}
        name="title"
        rows={1}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/[\r\n]+/g, ' '))}
        onKeyDown={onKeyDown}
        onBlur={() => setTouched(true)}
        maxLength={TITLE_MAX}
        placeholder="A working title…"
        autoComplete="off"
        spellCheck
        disabled={disabled}
        aria-invalid={problem ? true : undefined}
        aria-describedby={`${hintId} ${counterId}`}
        className={cn(
          'block w-full resize-none overflow-hidden rounded-2xl border bg-background/70 px-5 py-4 text-center font-serif text-[1.75rem] font-medium leading-[1.25] tracking-tight text-foreground shadow-[inset_0_1px_2px_hsl(var(--foreground)/0.05)] text-balance',
          'placeholder:font-normal placeholder:italic placeholder:text-muted-foreground/60',
          'transition-[border-color,box-shadow,background-color] duration-200 motion-reduce:transition-none',
          'hover:border-foreground/25 focus-visible:border-brand/60 focus-visible:bg-background focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/15',
          'disabled:cursor-not-allowed disabled:opacity-60',
          'sm:px-8 sm:py-5 sm:text-[2.2rem] lg:text-[2.5rem]',
          problem ? 'border-destructive/50' : 'border-border',
        )}
      />
      <div className="mt-2 flex items-start justify-between gap-4 px-2 text-xs">
        <p
          id={hintId}
          role={problem ? 'alert' : undefined}
          className={cn('min-w-0', problem ? 'text-destructive' : 'text-muted-foreground')}
        >
          {problem ?? `A clear title, between ${TITLE_MIN} and ${TITLE_MAX} characters.`}
        </p>
        <p
          id={counterId}
          className={cn(
            'shrink-0 tabular-nums transition-colors duration-200',
            nearLimit ? 'font-medium text-signal' : 'text-muted-foreground',
          )}
        >
          <span aria-hidden="true">
            {length} / {TITLE_MAX}
          </span>
          <span className="sr-only">
            {length} of {TITLE_MAX} characters used
          </span>
        </p>
      </div>
    </div>
  );
}
