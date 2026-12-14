'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Ban,
  BookOpenCheck,
  CopyPlus,
  ExternalLink,
  EyeOff,
  Globe,
  Hourglass,
  Lock,
  Send,
  Trash2,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import type { AttachmentDto, NoteDto, NoteLockReason, NoteSummaryDto } from '@emni/shared';
import { deleteNote, duplicateNote, errorHint, errorMessage } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { StatusBadge } from '@/components/status-badge';
import { lockCopy, type LockTone } from './lock-copy';
import { NotePreview, type PreviewArticle, type PreviewMode } from './note-preview';

const ICONS: Record<NoteLockReason | 'NONE', LucideIcon> = {
  QUEUED: Hourglass,
  PUBLISHING: Send,
  IN_REVIEW: BookOpenCheck,
  REVIEWED: Undo2,
  PUBLISHED: Globe,
  HIDDEN: EyeOff,
  BANNED: Ban,
  NONE: Lock,
};

const TONES: Record<LockTone, { box: string; icon: string }> = {
  info: { box: 'border-border bg-muted/40', icon: 'bg-brand-soft text-brand' },
  attention: { box: 'border-signal/40 bg-signal-soft/50', icon: 'bg-signal-soft text-signal' },
  live: { box: 'border-brand/30 bg-brand-soft/40', icon: 'bg-brand text-brand-foreground' },
  quiet: { box: 'border-border bg-card', icon: 'bg-muted text-muted-foreground' },
};

interface LockedNoteViewProps {
  note: NoteDto;
  reason: NoteLockReason | null;
  attachments: AttachmentDto[];
  article: PreviewArticle;
  card: NoteSummaryDto;
}

/**
 * What a writer sees once a note is out of their hands: the note itself, read
 * only, with a calm banner saying why and the few actions that still fit.
 */
export function LockedNoteView({ note, reason, article, card }: LockedNoteViewProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<PreviewMode>('article');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const copy = lockCopy(reason);
  const Icon = ICONS[reason ?? 'NONE'];
  const tone = TONES[copy.tone];
  const review = note.reviews.at(-1);

  const markStale = () => {
    void queryClient.invalidateQueries({ queryKey: ['notes'], refetchType: 'none' });
    void queryClient.invalidateQueries({ queryKey: queryKeys.queue, refetchType: 'none' });
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboardOverview });
  };

  const deleteMutation = useMutation({
    mutationFn: () => deleteNote(note.id),
    onSuccess: (notice) => {
      setConfirmDelete(false);
      markStale();
      toast.success(notice?.text ?? 'Note deleted.');
      router.push('/dashboard/posts');
    },
    onError: (error) => toast.error(errorMessage(error), { description: errorHint(error) }),
  });

  const duplicateMutation = useMutation({
    mutationFn: () => duplicateNote(note.id),
    onSuccess: ({ note: fresh, notice }) => {
      queryClient.setQueryData(queryKeys.note(fresh.id), fresh);
      markStale();
      toast.success(notice?.text ?? 'A fresh draft was made from that note.');
      router.push(`/dashboard/notes/${fresh.id}/edit`);
    },
    onError: (error) => toast.error(errorMessage(error), { description: errorHint(error) }),
  });

  return (
    <div className="mx-auto w-full max-w-4xl">
      <h1 className="sr-only">{note.title}</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="ghost">
            <Link href="/dashboard">
              <ArrowLeft aria-hidden="true" />
              Your desk
            </Link>
          </Button>
          <StatusBadge status={note.status} hiddenAt={note.hiddenAt} />
        </div>
      </div>

      <div role="status" className={cn('mt-5 rounded-2xl border px-5 py-5 sm:px-6', tone.box)}>
        <div className="flex items-start gap-4">
          <span className={cn('grid size-11 shrink-0 place-items-center rounded-full', tone.icon)}>
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-serif text-xl font-medium tracking-tight">{copy.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{copy.body}</p>

            {copy.detail === 'review' && (
              <figure className="mt-4 border-l-2 border-signal pl-4">
                <blockquote className="font-serif text-base italic leading-relaxed [overflow-wrap:anywhere]">
                  {review?.message?.trim() || 'No message was left with it.'}
                </blockquote>
                {review && (
                  <figcaption className="mt-1.5 text-xs text-muted-foreground">
                    From {review.admin.name}, {formatDate(review.createdAt)}
                  </figcaption>
                )}
              </figure>
            )}
            {copy.detail === 'hidden' && (
              <p className="mt-4 border-l-2 border-signal pl-4 text-sm leading-relaxed [overflow-wrap:anywhere]">
                {note.hiddenReason?.trim() || 'No reason was left.'}
              </p>
            )}

            {(copy.actions.duplicate ||
              copy.actions.liveLink ||
              copy.actions.queueLink ||
              copy.actions.delete) && (
              <div className="mt-5 flex flex-wrap items-center gap-2">
                {copy.actions.duplicate && (
                  <Button
                    onClick={() => duplicateMutation.mutate()}
                    disabled={duplicateMutation.isPending}
                  >
                    <CopyPlus aria-hidden="true" />
                    {duplicateMutation.isPending ? 'Making a draft…' : 'Start a new draft from this'}
                  </Button>
                )}
                {copy.actions.liveLink && (
                  <Button asChild variant="outline">
                    <Link href={`/notes/${note.id}`}>
                      <ExternalLink aria-hidden="true" />
                      View live
                    </Link>
                  </Button>
                )}
                {copy.actions.queueLink && (
                  <Button asChild variant="outline">
                    <Link href="/dashboard/queue">
                      <Hourglass aria-hidden="true" />
                      Open the waiting room
                    </Link>
                  </Button>
                )}
                {copy.actions.delete && (
                  <Button
                    variant="ghost"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive sm:ml-auto"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 aria-hidden="true" />
                    Delete
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-8">
        <NotePreview
          mode={mode}
          onModeChange={setMode}
          article={article}
          card={card}
          headingId="locked-preview"
          live={false}
          heading={<h2 className="text-sm font-medium text-muted-foreground">Preview</h2>}
        />
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this note?"
        description="It leaves your desk for good, along with its images. This cannot be undone."
        confirmLabel="Delete note"
        cancelLabel="Keep it"
        destructive
        pending={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate()}
      />
    </div>
  );
}
