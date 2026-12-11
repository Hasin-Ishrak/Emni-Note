'use client';

import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageOff, ImagePlus, Loader2, Lock } from 'lucide-react';
import { toast } from 'sonner';
import type { AttachmentDto, NoteStatus } from '@emni/shared';
import {
  addNoteAttachment,
  errorHint,
  errorMessage,
  getNoteAttachments,
  isApiError,
  removeNoteAttachment,
  signMediaUpload,
} from '@/lib/api';
import { ImageUploader, type UploadedImage, type UploadSignature } from '@/components/media/image-uploader';
import { MEDIA_LIMITS, describeMediaErrorParts } from '@/components/media/media-errors';
import { Button } from '@/components/ui/button';

/** Statuses in which the API lets a writer change a note's images. */
export const IMAGE_EDITABLE: NoteStatus[] = ['DRAFT', 'REJECTED', 'FAILED'];

export const attachmentsKey = (noteId: string) => ['notes', 'attachments', noteId] as const;

class MediaCodeError extends Error {
  constructor(readonly code: string, message?: string) {
    super(message ?? code);
  }
}

function Frame({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section
      aria-labelledby="note-images-title"
      className="rounded-2xl border border-border/70 bg-card/50 p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="note-images-title" className="font-serif text-lg font-medium tracking-tight">
            Images
          </h2>
          <p className="text-xs text-muted-foreground">
            Up to {MEDIA_LIMITS.maxFiles}, shown beneath the note as a small gallery.
          </p>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/**
 * The editor's images section. A brand new note has no id yet, so it offers to
 * save the draft first; images can change only while the note is on the desk.
 */
export function NoteImages({
  noteId,
  status,
  onSaveFirst,
  saving,
}: {
  noteId?: string;
  status?: NoteStatus;
  onSaveFirst: () => void;
  saving: boolean;
}) {
  const queryClient = useQueryClient();
  const [unavailable, setUnavailable] = useState(false);

  const attachments = useQuery({
    queryKey: attachmentsKey(noteId ?? 'new'),
    queryFn: ({ signal }) => getNoteAttachments(noteId as string, signal),
    enabled: Boolean(noteId),
  });

  const refresh = useCallback(async () => {
    if (!noteId) return;
    await queryClient.invalidateQueries({ queryKey: attachmentsKey(noteId) });
    void queryClient.invalidateQueries({ queryKey: ['notes', 'mine', 'detail', noteId] });
  }, [noteId, queryClient]);

  const getSignature = useCallback(async (): Promise<UploadSignature> => {
    try {
      return await signMediaUpload();
    } catch (error) {
      const code = isApiError(error) ? error.code : 'STORAGE_UNAVAILABLE';
      if (code === 'MEDIA_NOT_CONFIGURED') setUnavailable(true);
      throw new MediaCodeError(code, errorMessage(error));
    }
  }, []);

  const onUploaded = useCallback(
    async (result: UploadedImage) => {
      if (!noteId) throw new MediaCodeError('ATTACHMENT_UPLOAD_INCOMPLETE');
      try {
        await addNoteAttachment(noteId, {
          publicId: result.publicId,
          originalName: result.originalName,
        });
      } catch (error) {
        // ApiError carries `code`, which the uploader turns into a friendly reason.
        throw isApiError(error) ? error : new MediaCodeError('ATTACHMENT_UPLOAD_INCOMPLETE');
      }
      await refresh();
    },
    [noteId, refresh],
  );

  const onRemove = useCallback(
    (attachmentId: string) => {
      if (!noteId) return;
      const previous = queryClient.getQueryData<AttachmentDto[]>(attachmentsKey(noteId));
      queryClient.setQueryData<AttachmentDto[]>(
        attachmentsKey(noteId),
        (items) => items?.filter((item) => item.id !== attachmentId) ?? [],
      );
      removeNoteAttachment(noteId, attachmentId)
        .then((notice) => toast.success(notice?.text ?? 'Image removed.'))
        .catch((error: unknown) => {
          queryClient.setQueryData(attachmentsKey(noteId), previous);
          toast.error(errorMessage(error), { description: errorHint(error) });
        })
        .finally(() => void refresh());
    },
    [noteId, queryClient, refresh],
  );

  if (!noteId) {
    return (
      <Frame>
        <div className="flex flex-col gap-3 rounded-xl border border-dashed border-foreground/15 px-4 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
              <ImagePlus className="size-5" aria-hidden="true" />
            </span>
            <p className="text-sm text-muted-foreground">
              Save the draft to add images. It takes a moment, and your words stay right here.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={onSaveFirst} disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            Save draft first
          </Button>
        </div>
      </Frame>
    );
  }

  if (unavailable) {
    const parts = describeMediaErrorParts('MEDIA_NOT_CONFIGURED');
    return (
      <Frame>
        <div className="flex items-center gap-3 rounded-xl bg-muted/60 px-4 py-4">
          <ImageOff className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">
            {parts.reason} {parts.hint}
          </p>
        </div>
      </Frame>
    );
  }

  const editable = !status || IMAGE_EDITABLE.includes(status);
  const items = attachments.data ?? [];

  return (
    <Frame
      aside={
        !editable ? (
          <span className="inline-flex items-center gap-1.5 text-2xs text-muted-foreground">
            <Lock className="size-3" aria-hidden="true" />
            Settled while the note is out of your hands
          </span>
        ) : null
      }
    >
      {attachments.isPending ? (
        <div className="h-[4.5rem] animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />
      ) : (
        <ImageUploader
          value={items}
          max={MEDIA_LIMITS.maxFiles}
          disabled={!editable}
          getSignature={getSignature}
          onUploaded={onUploaded}
          onRemove={onRemove}
        />
      )}
      {!editable && (
        <p className="mt-3 text-xs text-muted-foreground">
          Images can change while a note is a draft, sent back, or did not send. Take it out of
          the waiting room to change them.
        </p>
      )}
    </Frame>
  );
}
