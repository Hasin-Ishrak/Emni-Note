'use client';

import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BookOpen, LayoutList, Newspaper } from 'lucide-react';
import type { NoteSummaryDto } from '@emni/shared';
import { NoteArticle, type NoteArticleProps } from '@/components/notes/note-article';
import { NoteCard } from '@/components/note-card';
import { cn } from '@/lib/utils';
import { SegmentedControl } from './segmented-control';

export type PreviewMode = 'article' | 'feed';

const MODES = [
  { value: 'article', label: 'Full page', icon: Newspaper },
  { value: 'feed', label: 'In the feed', icon: LayoutList },
] as const;

export type PreviewArticle = Omit<
  NoteArticleProps,
  'headingId' | 'headingLevel' | 'actions' | 'children' | 'ref' | 'className'
>;

interface NotePreviewProps {
  mode: PreviewMode;
  onModeChange: (mode: PreviewMode) => void;
  article: PreviewArticle;
  card: NoteSummaryDto;
  /** The heading for the panel (an h2, or a sheet title). */
  heading: ReactNode;
  /** Shown at the end of the header row, for example a close button. */
  headerAside?: ReactNode;
  /** Classes for the scrolling body. */
  bodyClassName?: string;
  /** Show the "Live" pill (the composer updates as you type). */
  live?: boolean;
  /** Show the empty state when there is nothing written yet. */
  empty?: boolean;
  headingId?: string;
}

/**
 * The note exactly as readers meet it: the full page (the same NoteArticle the
 * public page renders) or its card in the reading feed. Updates as you type.
 */
export function NotePreview({
  mode,
  onModeChange,
  article,
  card,
  heading,
  headerAside,
  bodyClassName,
  empty = false,
  headingId = 'note-preview-heading',
  live = true,
}: NotePreviewProps) {
  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
        <div className="flex items-center gap-2">
          {heading}
          {live && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2 py-0.5 text-2xs font-medium text-brand">
              <span className="size-1.5 rounded-full bg-brand" aria-hidden="true" />
              Updates as you type
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <SegmentedControl
            label="Preview as"
            labelHidden
            value={mode}
            onChange={onModeChange}
            options={MODES}
          />
          {headerAside}
        </div>
      </div>

      <div className={cn('min-h-0', bodyClassName)}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={empty ? 'empty' : mode}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            {empty ? (
              <div className="flex min-h-[22rem] flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-background/60 px-6 py-12 text-center">
                <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand ring-1 ring-brand/15">
                  <BookOpen className="size-5" aria-hidden="true" />
                </span>
                <p className="mt-4 font-serif text-xl font-medium">Your note will appear here</p>
                <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
                  Start with a title. This page fills in as you write, just as readers will see it.
                </p>
              </div>
            ) : mode === 'article' ? (
              <div className="rounded-2xl border border-border/70 bg-background px-5 py-8 shadow-soft sm:px-8 sm:py-10">
                <NoteArticle
                  {...article}
                  headingLevel={2}
                  headingId={`${headingId}article`}
                  emptyBody={
                    <p className="font-serif text-lg italic text-muted-foreground/70">
                      Your words will appear here.
                    </p>
                  }
                />
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-border bg-background/60 p-3 sm:p-5">
                <div inert className="mx-auto max-w-2xl">
                  <NoteCard note={card} />
                </div>
                <p className="mt-3 px-1 text-center text-xs text-muted-foreground">
                  Readers see this card in the feed and tap it to open the full page.
                </p>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
