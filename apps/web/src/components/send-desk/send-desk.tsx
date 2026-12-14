'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, Check, ChevronUp, Hourglass, RotateCcw, X } from 'lucide-react';
import { gsap, pulse, useMotion } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { describeMediaErrorParts, isRetryableMediaError } from '@/components/media/media-errors';
import { ProgressRing } from '@/components/media/progress-ring';
import {
  SEND_DESK_STATE_LABELS,
  chipWindow,
  isDoneState,
  summarizeSendDesk,
  type SendDeskItem,
  type SendDeskItemState,
} from './send-desk-summary';

export type { SendDeskItem, SendDeskItemState, SendDeskItemError } from './send-desk-summary';
export { summarizeSendDesk, SEND_DESK_STATE_LABELS } from './send-desk-summary';

export interface SendDeskProps {
  items: SendDeskItem[];
  /** Whether the card list is expanded above the pill. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRetry: (id: string) => void;
  /** Hide the whole desk (for example once the batch is finished). */
  onDismiss: () => void;
  /** The account is banned: Retry is replaced by a short note. */
  readOnly?: boolean;
  className?: string;
}

/**
 * The floating "Post all" desk. Collapsed it is a small pill, bottom right, where
 * post chips glide one by one into a little desk glyph. Expanded it lists every
 * note with its state, the reason for any failure, and Retry.
 */
export function SendDesk({
  items,
  open,
  onOpenChange,
  onRetry,
  onDismiss,
  readOnly = false,
  className,
}: SendDeskProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const panelId = useId();
  const scope = useRef<HTMLDivElement>(null);
  const ghostLayer = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const previous = useRef(new Map<string, SendDeskItemState>());
  const [focusId, setFocusId] = useState<string | null>(null);

  const summary = summarizeSendDesk(items);
  const { start, end, current } = chipWindow(items);
  const chips = items.slice(start, end);
  const moreAhead = items.length - end;
  const signature = items.map((item) => `${item.id}:${item.state}`).join('|');

  useMotion(
    ({ reduced }) => {
      const root = scope.current;
      if (!root) return;

      // Work out which chips changed since the last run.
      const before = previous.current;
      const landed: string[] = [];
      const failedNow: string[] = [];
      for (const item of items) {
        const was = before.get(item.id);
        if (!was || was === item.state) continue;
        if (isDoneState(item.state) && !isDoneState(was)) landed.push(item.id);
        if (item.state === 'failed') failedNow.push(item.id);
      }
      previous.current = new Map(items.map((item) => [item.id, item.state]));

      pulse(root.querySelectorAll('[data-chip-state="sending"] [data-chip-body]'), {
        reduced,
        scale: 1.14,
        duration: 0.8,
      });

      const findChip = (id: string) =>
        root.querySelector<HTMLElement>(`[data-chip-id="${CSS.escape(id)}"]`);
      const glyph = root.querySelector<HTMLElement>('[data-desk-glyph]');
      const layer = ghostLayer.current;
      const timeline = gsap.timeline();

      landed.forEach((id, index) => {
        const chip = findChip(id);
        if (!chip) return;
        const mark = chip.querySelector<HTMLElement>('[data-chip-body]') ?? chip;

        if (reduced || !glyph || !layer) {
          timeline.fromTo(mark, { autoAlpha: 0.2 }, { autoAlpha: 1, duration: 0.3 }, index * 0.08);
          return;
        }

        // A small paper ghost leaves the chip and drops into the desk.
        const layerBox = layer.getBoundingClientRect();
        const chipBox = chip.getBoundingClientRect();
        const glyphBox = glyph.getBoundingClientRect();
        const ghost = document.createElement('span');
        ghost.className =
          'absolute block h-4 w-3 rounded-[3px] border border-brand/50 bg-brand shadow-sm';
        ghost.style.left = `${chipBox.left - layerBox.left + chipBox.width / 2 - 6}px`;
        ghost.style.top = `${chipBox.top - layerBox.top + chipBox.height / 2 - 8}px`;
        layer.appendChild(ghost);

        const dx = glyphBox.left + glyphBox.width / 2 - (chipBox.left + chipBox.width / 2);
        const dy = glyphBox.top + glyphBox.height / 2 - (chipBox.top + chipBox.height / 2);
        const at = index * 0.32;

        timeline
          .to(
            ghost,
            {
              keyframes: [
                { x: dx * 0.5, y: dy - 16, rotate: 8, duration: 0.26, ease: 'power1.out' },
                {
                  x: dx,
                  y: dy + 2,
                  rotate: 0,
                  scale: 0.4,
                  autoAlpha: 0,
                  duration: 0.3,
                  ease: 'power2.in',
                },
              ],
              onComplete: () => ghost.remove(),
            },
            at,
          )
          .fromTo(
            mark,
            { scale: 0.3, rotate: -40, autoAlpha: 0 },
            { scale: 1, rotate: 0, autoAlpha: 1, duration: 0.42, ease: 'back.out(2.2)' },
            at + 0.08,
          )
          .fromTo(
            glyph,
            { scale: 1, y: 0 },
            { scale: 1.12, y: 1, duration: 0.12, yoyo: true, repeat: 1, ease: 'power1.inOut' },
            at + 0.5,
          );
      });

      failedNow.forEach((id, index) => {
        const chip = findChip(id);
        if (!chip) return;
        if (reduced) {
          timeline.fromTo(chip, { autoAlpha: 0.2 }, { autoAlpha: 1, duration: 0.3 }, index * 0.08);
          return;
        }
        timeline.fromTo(
          chip,
          { x: -3 },
          { x: 0, duration: 0.6, ease: 'elastic.out(1, 0.3)' },
          index * 0.08,
        );
      });

      return () => {
        if (layer) layer.replaceChildren();
      };
    },
    { scope, dependencies: [signature] },
  );

  // When a failed chip opens the list, bring that row into view and focus it.
  useEffect(() => {
    if (!open || !focusId) return;
    const frame = requestAnimationFrame(() => {
      const row = listRef.current?.querySelector<HTMLElement>(
        `[data-row-id="${CSS.escape(focusId)}"]`,
      );
      row?.scrollIntoView({ block: 'nearest' });
      row?.focus();
      setFocusId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [open, focusId]);

  if (items.length === 0) return null;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      onOpenChange(false);
      toggleRef.current?.focus();
    }
  };

  const openAt = (id: string) => {
    setFocusId(id);
    onOpenChange(true);
  };

  const enter = reduceMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, y: 12, scale: 0.98 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: 8, scale: 0.98 },
      };

  return (
    <div
      ref={scope}
      onKeyDown={onKeyDown}
      className={cn(
        'fixed bottom-4 right-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2',
        'pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)]',
        className,
      )}
    >
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {summary.line}
      </p>

      <AnimatePresence initial={false}>
        {open && (
          <motion.section
            key="panel"
            id={panelId}
            aria-label="Post all"
            {...enter}
            transition={{ duration: reduceMotion ? 0.12 : 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="w-[22rem] max-w-full origin-bottom-right overflow-hidden rounded-2xl border bg-popover/95 text-popover-foreground shadow-lift backdrop-blur supports-[backdrop-filter]:bg-popover/85"
          >
            <header className="flex items-start gap-3 border-b px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="rule-label">Post all</p>
                <p className="mt-0.5 font-serif text-lg leading-tight tracking-tight">
                  {summary.line}
                </p>
                {summary.total > 1 && (
                  <p className="mt-1 text-xs text-muted-foreground tabular">
                    {summary.done} of {summary.total} sent
                    {summary.failed > 0
                      ? `, ${summary.failed} ${summary.failed === 1 ? 'needs' : 'need'} a look`
                      : ''}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Close the sending desk"
                className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" aria-hidden />
              </button>
            </header>

            <ol
              ref={listRef}
              className="max-h-[min(60vh,26rem)] space-y-1 overflow-y-auto p-2"
              aria-label="Notes in this batch"
            >
              {items.map((item) => (
                <SendDeskRow key={item.id} item={item} onRetry={onRetry} readOnly={readOnly} />
              ))}
            </ol>
          </motion.section>
        )}
      </AnimatePresence>

      <motion.div
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0.12 : 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex items-center gap-2 rounded-full border bg-popover/95 py-1.5 pl-3 pr-1.5 text-popover-foreground shadow-lift backdrop-blur supports-[backdrop-filter]:bg-popover/85"
      >
        <div
          ref={ghostLayer}
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-visible"
        />

        <ol className="flex items-center gap-1.5" aria-label="Batch at a glance">
          {chips.map((item, offset) => (
            <Chip
              key={item.id}
              item={item}
              isCurrent={start + offset === current && !summary.finished}
              onOpen={() => openAt(item.id)}
            />
          ))}
          {moreAhead > 0 && (
            <li className="text-2xs tabular-nums text-muted-foreground">
              <span aria-hidden>+{moreAhead}</span>
              <span className="sr-only">{moreAhead} more waiting</span>
            </li>
          )}
        </ol>

        <DeskGlyph finished={summary.finished} failed={summary.failed > 0} />

        <button
          ref={toggleRef}
          type="button"
          onClick={() => onOpenChange(!open)}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex items-center gap-1.5 rounded-full py-1.5 pl-1 pr-2.5 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="tabular whitespace-nowrap">{summary.line}</span>
          <ChevronUp
            aria-hidden
            className={cn(
              'size-4 text-muted-foreground transition-transform duration-200',
              !open && 'rotate-180',
            )}
          />
          <span className="sr-only">{open ? 'Hide the list' : 'Show the list'}</span>
        </button>

        {summary.finished && !open && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close the sending desk"
            className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        )}
      </motion.div>
    </div>
  );
}

function Chip({
  item,
  isCurrent,
  onOpen,
}: {
  item: SendDeskItem;
  isCurrent: boolean;
  onOpen: () => void;
}) {
  const label = `${item.title}, ${SEND_DESK_STATE_LABELS[item.state].toLowerCase()}`;

  if (item.state === 'failed') {
    return (
      <li data-chip-id={item.id} data-chip-state={item.state} className="flex">
        <button
          type="button"
          onClick={onOpen}
          aria-label={`${item.title} did not send. Show why`}
          title={`${item.title} did not send`}
          className="grid size-5 place-items-center rounded-full bg-signal text-signal-foreground shadow-sm ring-2 ring-signal/25 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-ring"
        >
          <span data-chip-body className="grid place-items-center">
            <AlertCircle className="size-3" aria-hidden />
          </span>
        </button>
      </li>
    );
  }

  return (
    <li
      data-chip-id={item.id}
      data-chip-state={item.state}
      className="grid size-5 place-items-center"
      title={label}
    >
      <span className="sr-only">{label}</span>
      {isDoneState(item.state) ? (
        <span
          data-chip-body
          aria-hidden
          className={cn(
            'grid size-[1.125rem] place-items-center rounded-full',
            item.state === 'sent'
              ? 'bg-brand text-brand-foreground'
              : 'bg-brand-soft text-brand ring-1 ring-brand/40',
          )}
        >
          <Check className="size-3" strokeWidth={3} />
        </span>
      ) : (
        <span
          data-chip-body
          aria-hidden
          className={cn(
            'flex h-4 w-3 flex-col justify-center gap-[2px] rounded-[3px] border px-[2px] transition-colors duration-300',
            item.state === 'sending' || isCurrent
              ? 'border-brand/60 bg-brand shadow-[0_0_0_3px_hsl(var(--brand)/0.18)]'
              : 'border-foreground/25 bg-card',
          )}
        >
          <span
            className={cn(
              'h-px rounded',
              item.state === 'sending' ? 'bg-brand-foreground/70' : 'bg-foreground/25',
            )}
          />
          <span
            className={cn(
              'h-px w-2/3 rounded',
              item.state === 'sending' ? 'bg-brand-foreground/70' : 'bg-foreground/25',
            )}
          />
        </span>
      )}
    </li>
  );
}

function DeskGlyph({ finished, failed }: { finished: boolean; failed: boolean }) {
  return (
    <span
      data-desk-glyph
      aria-hidden
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-full transition-colors duration-300',
        finished && failed ? 'bg-signal-soft text-signal' : 'bg-brand-soft text-brand',
      )}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-[18px]"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5.5 12.5 7 6.5h10l1.5 6" />
        <path d="M3.5 12.5h5a1.5 1.5 0 0 0 1.5 1.5h4a1.5 1.5 0 0 0 1.5 -1.5h5v5a1.5 1.5 0 0 1 -1.5 1.5h-14a1.5 1.5 0 0 1 -1.5 -1.5z" />
        <path d="M9.5 9.5h5" opacity={0.6} />
      </svg>
    </span>
  );
}

function SendDeskRow({
  item,
  onRetry,
  readOnly,
}: {
  item: SendDeskItem;
  onRetry: (id: string) => void;
  readOnly: boolean;
}) {
  const failed = item.state === 'failed';
  const parts = failed ? describeMediaErrorParts(item.error?.code, item.error?.fileName) : null;
  const canRetry = failed && !readOnly && isRetryableMediaError(item.error?.code);
  const progress =
    item.state === 'sending' && typeof item.progress === 'number'
      ? Math.round(Math.min(Math.max(item.progress, 0), 100))
      : undefined;

  return (
    <li
      data-row-id={item.id}
      tabIndex={-1}
      className={cn(
        'flex gap-3 rounded-xl px-2.5 py-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        item.state === 'sending' && 'bg-brand-soft/60',
        failed && 'bg-signal-soft/70',
      )}
    >
      <span className="mt-0.5 grid size-5 shrink-0 place-items-center">
        <RowMark item={item} progress={progress} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <p className="min-w-0 flex-1 truncate text-sm font-medium" title={item.title}>
            {item.title}
          </p>
          <span
            className={cn(
              'shrink-0 text-2xs tabular-nums',
              failed
                ? 'text-signal'
                : item.state === 'sending'
                  ? 'text-brand'
                  : 'text-muted-foreground',
            )}
          >
            {item.state === 'sending' && progress !== undefined
              ? `${SEND_DESK_STATE_LABELS.sending} ${progress}%`
              : SEND_DESK_STATE_LABELS[item.state]}
          </span>
        </div>
        {parts && (
          <div className="mt-1 flex items-end gap-2">
            <p className="min-w-0 flex-1 text-xs leading-snug text-foreground/80">
              <span className="font-medium text-signal">{parts.title}</span> {parts.reason}{' '}
              {parts.hint}
            </p>
            {canRetry && (
              <button
                type="button"
                onClick={() => onRetry(item.id)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-signal/40 bg-card px-2 py-1 text-xs font-medium text-signal transition-colors hover:border-signal hover:bg-signal-soft"
              >
                <RotateCcw className="size-3" aria-hidden />
                Retry
                <span className="sr-only">{item.title}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

function RowMark({ item, progress }: { item: SendDeskItem; progress?: number }) {
  switch (item.state) {
    case 'sending':
      return <ProgressRing value={progress} size={18} stroke={2.5} label="" decorative />;
    case 'sent':
      return (
        <span className="grid size-[1.125rem] place-items-center rounded-full bg-brand text-brand-foreground">
          <Check className="size-3" strokeWidth={3} aria-hidden />
        </span>
      );
    case 'review':
      return (
        <span className="grid size-[1.125rem] place-items-center rounded-full bg-brand-soft text-brand ring-1 ring-brand/40">
          <Hourglass className="size-2.5" aria-hidden />
        </span>
      );
    case 'failed':
      return (
        <span className="grid size-[1.125rem] place-items-center rounded-full bg-signal text-signal-foreground">
          <AlertCircle className="size-3" aria-hidden />
        </span>
      );
    default:
      return (
        <span aria-hidden className="block size-2.5 rounded-full border border-foreground/30" />
      );
  }
}
