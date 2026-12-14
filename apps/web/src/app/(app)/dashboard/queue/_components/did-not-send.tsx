'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Loader2, PenLine, RotateCcw } from 'lucide-react';
import type { QueueBatchDto } from '@emni/shared';
import { getNotes } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { READ_ONLY_COPY } from '@/lib/labels';
import { WhyDisabled } from '@/components/account/why-disabled';
import { describeMediaErrorParts } from '@/components/media/media-errors';
import { Button } from '@/components/ui/button';

/** Original file name of the image that stopped a note, from the latest batch. */
export function attachmentNameFor(batch: QueueBatchDto | null, noteId: string): string | null {
  return batch?.items.find((item) => item.noteId === noteId)?.attachmentName ?? null;
}

/**
 * Notes whose last send did not go through. They have left the waiting room, so
 * they live here with the reason and a Retry that puts them back in line.
 */
export function DidNotSend({
  batch,
  onRetry,
  retryingId,
  readOnly = false,
}: {
  batch: QueueBatchDto | null;
  onRetry: (noteId: string) => void;
  retryingId: string | null;
  /** The account can only read: Edit and Retry show disabled with the reason. */
  readOnly?: boolean;
}) {
  const writeReason = readOnly ? READ_ONLY_COPY.write : null;
  const failed = useQuery({
    queryKey: ['notes', 'mine', { status: 'FAILED', limit: 20 }],
    queryFn: ({ signal }) => getNotes({ status: 'FAILED', limit: 20 }, signal),
  });

  const items = failed.data?.items ?? [];
  if (items.length === 0) return null;

  return (
    <section
      aria-labelledby="did-not-send-title"
      className="mt-8 rounded-2xl border border-signal/35 bg-signal-soft/40 p-4 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-signal-soft text-signal">
          <AlertCircle className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="did-not-send-title" className="font-serif text-xl font-medium tracking-tight">
            A few did not make it out
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Nothing is lost. Read the reason, fix what it asks, then send it again.
          </p>
        </div>
      </div>

      <ul className="mt-4 divide-y divide-signal/20 rounded-xl border border-signal/25 bg-card/80">
        {items.map((note) => {
          const parts = describeMediaErrorParts(
            note.lastErrorCode,
            attachmentNameFor(batch, note.id),
          );
          const retrying = retryingId === note.id;
          return (
            <li
              key={note.id}
              className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate font-serif text-base font-medium" title={note.title}>
                  {note.title}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-signal">
                  <span className="font-medium">{parts.title}</span> {parts.reason} {parts.hint}
                </p>
                <p className="mt-0.5 text-2xs text-muted-foreground">
                  Last tried {formatDateTime(note.updatedAt)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {readOnly ? (
                  <WhyDisabled reason={writeReason}>
                    <Button variant="ghost" size="sm" disabled>
                      <PenLine className="size-4" aria-hidden="true" />
                      Edit
                    </Button>
                  </WhyDisabled>
                ) : (
                  <Button asChild variant="ghost" size="sm">
                    <Link href={`/dashboard/notes/${note.id}/edit`}>
                      <PenLine className="size-4" aria-hidden="true" />
                      Edit
                    </Link>
                  </Button>
                )}
                <WhyDisabled reason={writeReason}>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onRetry(note.id)}
                    disabled={retrying || readOnly}
                    aria-label={`Retry ${note.title}`}
                  >
                    {retrying ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <RotateCcw className="size-4" aria-hidden="true" />
                    )}
                    Retry
                  </Button>
                </WhyDisabled>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
