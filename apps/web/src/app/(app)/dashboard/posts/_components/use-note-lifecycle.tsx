'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { NoteStatus } from '@emni/shared';
import {
  deleteNote,
  duplicateNote,
  errorHint,
  errorMessage,
  isAbortError,
  queueNote,
} from '@/lib/api';
import { queryKeys, queueKeys } from '@/lib/query-keys';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { NotePreviewDialog, type NoteRef } from './note-preview-dialog';

export interface LifecycleNote extends NoteRef {
  status: NoteStatus;
  hiddenAt?: string | null;
}

export interface NoteLifecycleHandlers {
  preview: (note: LifecycleNote) => void;
  remove: (note: LifecycleNote) => void;
  queue: (note: LifecycleNote) => void;
  duplicate: (note: LifecycleNote) => void;
}

function deleteLine(note: LifecycleNote): string {
  if (note.status === 'PUBLISHED' && !note.hiddenAt) {
    return `“${note.title}” leaves your desk and readers will no longer find it. This cannot be undone.`;
  }
  if (note.status === 'QUEUED') {
    return `“${note.title}” leaves the waiting room and your desk. This cannot be undone.`;
  }
  return `“${note.title}” and its images leave your desk for good. This cannot be undone.`;
}

/**
 * What a writer can do with a note after it is written: preview it, delete it
 * (with a confirm), put it in the waiting room, or start a new draft from it.
 * Returns the handlers plus the dialogs to render once on the page.
 */
export function useNoteLifecycle(options: { onDeleted?: (noteId: string) => void } = {}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [previewNote, setPreviewNote] = useState<LifecycleNote | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LifecycleNote | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { onDeleted } = options;

  const refresh = () => {
    for (const queryKey of [['notes'], queueKeys.all, queryKeys.dashboardOverview]) {
      void queryClient
        .invalidateQueries({ queryKey }, { cancelRefetch: false })
        .catch(() => undefined);
    }
  };
  const onError = (error: unknown) => {
    if (isAbortError(error)) return;
    toast.error(errorMessage(error), { description: errorHint(error) });
  };

  const remove = useMutation({
    mutationFn: (note: LifecycleNote) => deleteNote(note.id),
    onSuccess: (notice, note) => {
      setDeleteOpen(false);
      toast.success(notice?.text ?? `“${note.title}” is deleted.`);
      onDeleted?.(note.id);
    },
    onError,
    onSettled: refresh,
  });

  const queue = useMutation({
    mutationFn: (note: LifecycleNote) => queueNote(note.id),
    onSuccess: (notice, note) => {
      toast.success(notice?.text ?? `“${note.title}” is in the waiting room.`, {
        action: { label: 'Open it', onClick: () => router.push('/dashboard/queue') },
      });
    },
    onError,
    onSettled: refresh,
  });

  const duplicate = useMutation({
    mutationFn: (note: LifecycleNote) => duplicateNote(note.id),
    onSuccess: ({ note: draft, notice }) => {
      toast.success(notice?.text ?? 'A fresh draft was made from that note.');
      router.push(`/dashboard/notes/${draft.id}/edit`);
    },
    onError,
    onSettled: refresh,
  });

  const { mutate: queueMutate } = queue;
  const { mutate: duplicateMutate } = duplicate;
  const handlers = useMemo<NoteLifecycleHandlers>(
    () => ({
      preview: (note) => {
        setPreviewNote(note);
        setPreviewOpen(true);
      },
      remove: (note) => {
        setDeleteTarget(note);
        setDeleteOpen(true);
      },
      queue: (note) => queueMutate(note),
      duplicate: (note) => duplicateMutate(note),
    }),
    [queueMutate, duplicateMutate],
  );

  const dialogs = (
    <>
      <NotePreviewDialog note={previewNote} open={previewOpen} onOpenChange={setPreviewOpen} />
      <ConfirmDialog
        open={deleteOpen && Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!remove.isPending) setDeleteOpen(open);
        }}
        title="Delete this note?"
        description={deleteTarget ? deleteLine(deleteTarget) : ''}
        confirmLabel="Delete note"
        cancelLabel="Keep it"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (deleteTarget) remove.mutate(deleteTarget);
        }}
      />
    </>
  );

  return {
    handlers,
    dialogs,
    /** Note ids with work in flight, so their buttons can show progress. */
    busy: {
      queueId: queue.isPending ? (queue.variables?.id ?? null) : null,
      duplicateId: duplicate.isPending ? (duplicate.variables?.id ?? null) : null,
    },
  };
}
