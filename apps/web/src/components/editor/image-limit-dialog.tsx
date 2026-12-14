'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { CountUp } from '@/components/motion/count-up';
import type { PhotoCandidate } from '@/components/media/use-staged-images';
import { cn } from '@/lib/utils';
import { canConfirmChoice, limitDialogCopy, toggleChoice } from './image-limit';

export interface LimitRequest {
  /** Changes for every new pick, so the dialog starts fresh. */
  id: number;
  candidates: PhotoCandidate[];
  slots: number;
}

/**
 * Opens when a pick would take the note past its image limit. The writer
 * chooses up to `slots` of the new photos; closing without choosing keeps the
 * first ones (the parent handles that through `onResolve(null)`).
 */
export function ImageLimitDialog({
  request,
  max,
  onResolve,
}: {
  request: LimitRequest | null;
  max: number;
  /** The chosen ids, or null when the dialog was closed without choosing. */
  onResolve: (chosen: string[] | null) => void;
}) {
  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) onResolve(null);
      }}
    >
      {request && (
        <DialogContent className="max-w-2xl motion-reduce:animate-none">
          <LimitBody key={request.id} request={request} max={max} onResolve={onResolve} />
        </DialogContent>
      )}
    </Dialog>
  );
}

function LimitBody({
  request,
  max,
  onResolve,
}: {
  request: LimitRequest;
  max: number;
  onResolve: (chosen: string[] | null) => void;
}) {
  const [chosen, setChosen] = useState<string[]>([]);
  const { candidates, slots } = request;
  const copy = limitDialogCopy(candidates.length, slots, max);
  const full = chosen.length >= slots;
  const ready = canConfirmChoice(chosen.length, slots);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{copy.title}</DialogTitle>
        <DialogDescription>{copy.description}</DialogDescription>
      </DialogHeader>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium" role="status" aria-live="polite">
          <CountUp value={chosen.length} duration={0.3} /> of {slots} chosen
        </p>
        <p className={cn('text-xs text-muted-foreground', !full && 'invisible')} aria-hidden={!full}>
          Unselect one to choose another.
        </p>
      </div>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Photos you picked">
        {candidates.map((candidate) => {
          const selected = chosen.includes(candidate.localId);
          const blocked = !selected && full;
          return (
            <li key={candidate.localId}>
              <motion.button
                type="button"
                role="checkbox"
                aria-checked={selected}
                aria-disabled={blocked || undefined}
                whileTap={blocked ? undefined : { scale: 0.97 }}
                transition={{ duration: 0.15 }}
                onClick={() => {
                  if (blocked) return;
                  setChosen((previous) => toggleChoice(previous, candidate.localId, slots));
                }}
                className={cn(
                  'relative block w-full overflow-hidden rounded-xl border bg-muted text-left transition-[box-shadow,opacity,border-color] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                  selected
                    ? 'border-brand ring-2 ring-brand ring-offset-2 ring-offset-background'
                    : 'border-border hover:border-foreground/30',
                  blocked && 'cursor-not-allowed opacity-45',
                )}
              >
                <img
                  src={candidate.previewUrl}
                  alt=""
                  decoding="async"
                  className="aspect-[4/3] w-full object-cover"
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute right-2 top-2 grid size-7 place-items-center rounded-full border-2 shadow-soft transition-colors duration-150',
                    selected
                      ? 'border-brand bg-brand text-brand-foreground'
                      : 'border-card bg-card/70 text-transparent',
                  )}
                >
                  <Check className="size-4" strokeWidth={3} />
                </span>
                <span className="block truncate border-t border-border/70 bg-card px-3 py-2 text-xs text-muted-foreground">
                  {candidate.name}
                </span>
              </motion.button>
            </li>
          );
        })}
      </ul>

      <DialogFooter>
        <Button variant="outline" onClick={() => onResolve(null)}>
          {copy.fallback}
        </Button>
        <Button
          onClick={() => ready && onResolve(chosen)}
          disabled={!ready}
          className="disabled:opacity-45"
        >
          {copy.confirm(chosen.length)}
        </Button>
      </DialogFooter>
    </>
  );
}
