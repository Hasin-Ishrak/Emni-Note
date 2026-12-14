'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { FilePen, PenLine, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { NoteSummaryDto } from '@emni/shared';
import { deleteNote, errorHint, errorMessage, getMyNotesPage } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { CountUp } from '@/components/motion/count-up';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export const unfinishedKey = ['notes', 'mine', 'unfinished'] as const;

/** The placeholder autosave gives a note that has no title yet. */
const UNTITLED = 'Untitled note';

/**
 * Half written notes, saved quietly by the composer when the writer left.
 * They never join the line on their own: Continue writing opens the composer,
 * where Post sends them.
 */
export function UnfinishedNotes({ readOnly }: { readOnly: boolean }) {
  const queryClient = useQueryClient();
  const [pendingDelete, setPendingDelete] = useState<NoteSummaryDto | null>(null);

  const query = useQuery({
    queryKey: unfinishedKey,
    queryFn: ({ signal }) =>
      getMyNotesPage({ status: 'DRAFT', sort: 'updatedAt.desc', perPage: 20, page: 1 }, signal),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteNote(id),
    onSuccess: (notice) => {
      toast.success(notice?.text ?? 'Note deleted.');
      setPendingDelete(null);
      void queryClient.invalidateQueries({ queryKey: ['notes'] });
    },
    onError: (error) => toast.error(errorMessage(error), { description: errorHint(error) }),
  });

  const notes = query.data?.data ?? [];
  const total = query.data?.pageInfo.total ?? 0;
  if (query.isSuccess && notes.length === 0) return null;

  return (
    <section
      aria-labelledby="unfinished-title"
      className="mb-6 rounded-2xl border border-border/70 bg-card/60 p-4 sm:p-5"
    >
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-signal-soft text-signal">
            <FilePen className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2 id="unfinished-title" className="font-serif text-lg font-medium leading-tight">
              Unfinished notes
            </h2>
            <p className="text-xs text-muted-foreground">
              Saved as you wrote. They stay here until you post them.
            </p>
          </div>
        </div>
        {query.isSuccess && (
          <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium tabular-nums text-muted-foreground">
            <CountUp value={total} />
          </span>
        )}
      </header>

      {query.isPending ? (
        <div className="mt-4 space-y-2">
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60 bg-background/40">
          <AnimatePresence initial={false}>
            {notes.map((note, index) => {
              const untitled = note.title === UNTITLED;
              return (
                <motion.li
                  key={note.id}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: index * 0.03 } }}
                  exit={{ opacity: 0, height: 0 }}
                  className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p
                      className={
                        untitled
                          ? 'truncate font-medium italic text-muted-foreground'
                          : 'truncate font-medium'
                      }
                    >
                      {untitled ? 'No title yet' : note.title}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {note.excerpt ? `${note.excerpt} · ` : ''}Saved {relativeTime(note.updatedAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button asChild size="sm" disabled={readOnly}>
                      <Link
                        href={`/dashboard/notes/${note.id}/edit`}
                        tabIndex={readOnly ? -1 : undefined}
                        aria-disabled={readOnly || undefined}
                      >
                        <PenLine className="size-4" aria-hidden="true" />
                        Continue writing
                      </Link>
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Delete ${untitled ? 'this unfinished note' : note.title}`}
                      disabled={readOnly}
                      onClick={() => setPendingDelete(note)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setPendingDelete(null);
        }}
        title="Delete this unfinished note?"
        description="It is gone for good, together with anything you wrote in it."
        confirmLabel="Delete"
        cancelLabel="Keep it"
        destructive
        pending={remove.isPending}
        onConfirm={() => pendingDelete && remove.mutate(pendingDelete.id)}
      />
    </section>
  );
}
