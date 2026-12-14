'use client';

import { useQuery } from '@tanstack/react-query';
import { getNote } from '@/lib/api';
import { readingMinutes, wordCount } from '@/lib/format';
import { categoryLongLabel } from '@/lib/labels';
import { queryKeys } from '@/lib/query-keys';
import { NoteGallery } from '@/components/notes/note-gallery';
import { QueryError } from '@/components/query-error';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';

export interface NoteRef {
  id: string;
  title: string;
}

/**
 * Read only preview of one of the writer's notes, as a reader would see it.
 * Works for every note, locked or not: reading never needs permission.
 */
export function NotePreviewDialog({
  note,
  open,
  onOpenChange,
}: {
  note: NoteRef | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const detail = useQuery({
    queryKey: queryKeys.note(note?.id ?? 'none'),
    queryFn: ({ signal }) => getNote(note?.id ?? '', signal),
    enabled: open && Boolean(note),
  });
  const data = detail.data;

  return (
    <Dialog open={open && Boolean(note)} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl overscroll-contain">
        <DialogHeader>
          <p className="text-2xs text-muted-foreground">Preview, as readers will see it</p>
          <DialogTitle className="font-serif text-2xl font-medium leading-tight tracking-tight sm:text-3xl">
            {data?.title ?? note?.title}
          </DialogTitle>
          <DialogDescription>
            {data
              ? `${categoryLongLabel(data.category)}, ${readingMinutes(wordCount(data.content)) || 1} min read`
              : 'Opening the note…'}
          </DialogDescription>
        </DialogHeader>

        {detail.isPending && (
          <div className="space-y-3" aria-busy="true">
            {Array.from({ length: 7 }).map((_, index) => (
              <Skeleton key={index} className={index % 3 === 2 ? 'h-4 w-2/3' : 'h-4 w-full'} />
            ))}
          </div>
        )}
        {detail.isError && (
          <QueryError error={detail.error} onRetry={() => void detail.refetch()} compact />
        )}
        {data && (
          <div className="min-w-0 space-y-6">
            {data.content.trim() ? (
              <div
                className="prose-note max-w-prose [overflow-wrap:anywhere]"
                dangerouslySetInnerHTML={{ __html: data.content }}
              />
            ) : (
              <p className="text-sm text-muted-foreground">No words yet.</p>
            )}
            <NoteGallery images={data.attachments} title={data.title} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
