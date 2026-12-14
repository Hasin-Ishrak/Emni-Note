'use client';

import { useCallback, useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ImageOff, ImagePlus, Lock, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import type { AttachmentDto } from '@emni/shared';
import {
  addNoteAttachment,
  errorHint,
  errorMessage,
  isApiError,
  removeNoteAttachment,
  signMediaUpload,
} from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import { cn } from '@/lib/utils';
import { CountUp } from '@/components/motion/count-up';
import { ImageUploader, type UploadSignature } from '@/components/media/image-uploader';
import { describeMediaError, describeMediaErrorParts, validateImageFile } from '@/components/media/media-errors';
import type { StagedImages } from '@/components/media/use-staged-images';
import type { UploadedImage } from '@/components/media/upload';
import type { Gate } from './composer-state';
import { GatedButton } from './gated-button';
import { ImageLimitDialog, type LimitRequest } from './image-limit-dialog';
import { fullMessage, keptFirstMessage, planPick, resolveChoice, slotsLeft } from './image-limit';

export { IMAGE_EDITABLE } from './composer-state';

export const attachmentsKey = (noteId: string) => ['notes', 'attachments', noteId] as const;

class MediaCodeError extends Error {
  constructor(
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

interface Rejection {
  name: string;
  code: string;
}

function photos(count: number): string {
  return count === 1 ? '1 photo' : `${count} photos`;
}

interface NoteImagesProps {
  noteId?: string;
  /** From imagesGate: locked until the first save, settled once the note is sent. */
  gate: Gate;
  attachments: AttachmentDto[];
  loading: boolean;
  staged: StagedImages;
  max: number;
  /** Lets the composer react to lock and ban answers. */
  onWriteError?: (error: unknown) => void;
}

/**
 * The Images step. Locked and faded until the note has been saved. Picking or
 * dropping only stages local previews; "Save photos" uploads them with a ring
 * per photo. There is no draft button here on purpose.
 */
export function NoteImages({
  noteId,
  gate,
  attachments,
  loading,
  staged,
  max,
  onWriteError,
}: NoteImagesProps) {
  const queryClient = useQueryClient();
  const statusId = useId();
  const [unavailable, setUnavailable] = useState(false);
  const [rejections, setRejections] = useState<Rejection[]>([]);
  const [limitRequest, setLimitRequest] = useState<LimitRequest | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const locked = !noteId || !gate.enabled;
  const used = attachments.length + staged.items.length;

  const refresh = useCallback(async () => {
    if (!noteId) return;
    await queryClient.invalidateQueries({ queryKey: attachmentsKey(noteId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.note(noteId) });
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

  const register = useCallback(
    async (image: UploadedImage) => {
      if (!noteId) throw new MediaCodeError('ATTACHMENT_UPLOAD_INCOMPLETE');
      try {
        await addNoteAttachment(noteId, {
          publicId: image.publicId,
          originalName: image.originalName,
        });
      } catch (error) {
        onWriteError?.(error);
        // ApiError carries `code`, which the tile turns into a friendly reason.
        throw isApiError(error) ? error : new MediaCodeError('ATTACHMENT_UPLOAD_INCOMPLETE');
      }
      await refresh();
    },
    [noteId, onWriteError, refresh],
  );

  const handlePick = (files: File[]) => {
    if (locked || staged.busy) return;
    const rejected: Rejection[] = [];
    const valid: File[] = [];
    for (const file of files) {
      const code = validateImageFile(file, Number.POSITIVE_INFINITY);
      if (code) rejected.push({ name: file.name, code });
      else valid.push(file);
    }
    setRejections(rejected);
    if (rejected.length > 0) {
      setAnnouncement(rejected.map((item) => describeMediaError(item.code, item.name)).join(' '));
    }

    const plan = planPick(valid, { saved: attachments.length, staged: staged.items.length, max });
    if (plan.kind === 'full') {
      if (plan.drop.length > 0) toast.info(fullMessage(max));
      return;
    }
    if (plan.kind === 'fits') {
      if (plan.keep.length === 0) return;
      staged.stage(staged.createCandidates(plan.keep));
      setAnnouncement(`${photos(plan.keep.length)} ready to save.`);
      return;
    }
    setLimitRequest({
      id: Date.now(),
      candidates: staged.createCandidates(plan.picked),
      slots: plan.slots,
    });
  };

  const resolveLimit = (chosen: string[] | null) => {
    const request = limitRequest;
    if (!request) return;
    setLimitRequest(null);
    const { keep, drop } = resolveChoice(request.candidates, chosen, request.slots);
    staged.stage(keep);
    staged.release(drop);
    if (!chosen || chosen.length === 0) toast(keptFirstMessage(keep.length));
    setAnnouncement(`${photos(keep.length)} ready to save. The rest were let go.`);
  };

  const handleSave = async () => {
    const summary = await staged.uploadAll({ getSignature, register });
    if (summary.saved > 0) {
      const text = summary.saved === 1 ? 'Photo saved.' : `${summary.saved} photos saved.`;
      toast.success(text);
      setAnnouncement(text);
    }
    if (summary.failed > 0) {
      toast.error(
        summary.failed === 1 ? 'One photo was not saved.' : `${summary.failed} photos were not saved.`,
        { description: 'The note on each photo says why.' },
      );
    }
  };

  const handleRemoveSaved = (attachmentId: string) => {
    if (!noteId) return;
    const key = attachmentsKey(noteId);
    const previous = queryClient.getQueryData<AttachmentDto[]>(key);
    queryClient.setQueryData<AttachmentDto[]>(
      key,
      (items) => (items ?? attachments).filter((item) => item.id !== attachmentId),
    );
    removeNoteAttachment(noteId, attachmentId)
      .then((notice) => {
        toast.success(notice?.text ?? 'Image removed.');
        setAnnouncement('Image removed.');
      })
      .catch((error: unknown) => {
        queryClient.setQueryData(key, previous);
        onWriteError?.(error);
        toast.error(errorMessage(error), { description: errorHint(error) });
      })
      .finally(() => void refresh());
  };

  const saveGate: Gate = staged.ready > 0
    ? { enabled: true, reason: null }
    : {
        enabled: false,
        reason:
          staged.items.length > 0
            ? 'Remove the photos that could not be saved.'
            : 'Pick a photo first. Then save it here.',
      };

  const slots = slotsLeft({ saved: attachments.length, staged: staged.items.length, max });
  const helper = staged.busy
    ? 'Saving your photos…'
    : staged.ready > 0
      ? `${photos(staged.ready)} ready to save. Nothing leaves your device until you press Save photos.`
      : attachments.length > 0
        ? slots > 0
          ? `Your photos are saved. There is room for ${slots} more.`
          : 'Your photos are saved.'
        : `Pick up to ${max} photos. They stay here until you save them.`;

  const settled = Boolean(noteId) && !gate.enabled;

  return (
    <section
      id="compose-images"
      aria-labelledby="compose-images-title"
      aria-disabled={locked || undefined}
      className={cn(
        'scroll-mt-28 rounded-2xl border p-5 transition-[opacity,background-color,border-color] duration-300 motion-reduce:transition-none sm:p-6',
        locked
          ? 'border-dashed border-border bg-card/30'
          : 'border-border/80 bg-card/70 shadow-soft',
      )}
    >
      <header
        className={cn(
          'flex flex-wrap items-start justify-between gap-3',
          !noteId && 'opacity-60',
        )}
      >
        <div className="min-w-0">
          <h2
            id="compose-images-title"
            className="flex items-center gap-2 font-serif text-xl font-medium tracking-tight"
          >
            Images
            {locked && <Lock className="size-4 text-muted-foreground" aria-hidden="true" />}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Up to {max}, shown beneath your note as a small gallery.
          </p>
        </div>
        <p className="shrink-0 text-sm text-muted-foreground">
          <CountUp value={used} duration={0.4} /> of {max} images
        </p>
      </header>

      {!noteId ? (
        <div
          inert
          className="mt-5 flex items-center gap-4 rounded-xl border border-dashed border-foreground/15 bg-background/40 px-4 py-5 opacity-60"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
            <ImagePlus className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium">{gate.reason}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Your words stay right where they are.
            </p>
          </div>
        </div>
      ) : unavailable ? (
        <div className="mt-5 flex items-center gap-3 rounded-xl bg-muted/60 px-4 py-4">
          <ImageOff className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">
            {describeMediaErrorParts('MEDIA_NOT_CONFIGURED').reason}{' '}
            {describeMediaErrorParts('MEDIA_NOT_CONFIGURED').hint}
          </p>
        </div>
      ) : loading ? (
        <div className="mt-5 h-[4.75rem] animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />
      ) : settled ? (
        <div className="mt-5 space-y-3">
          {attachments.length > 0 && (
            <ImageUploader saved={attachments} staged={[]} max={max} readOnly onPick={() => undefined} />
          )}
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Lock className="size-3.5" aria-hidden="true" />
            {gate.reason}
          </p>
        </div>
      ) : (
        <div className="mt-5">
          <ImageUploader
            saved={attachments}
            staged={staged.items}
            max={max}
            pickDisabled={staged.busy}
            onPick={handlePick}
            onRemoveSaved={handleRemoveSaved}
            onRemoveStaged={staged.remove}
          />

          {rejections.length > 0 && (
            <div className="mt-4 rounded-xl border border-signal/35 bg-signal-soft/50 px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <ul className="min-w-0 space-y-1 text-xs leading-relaxed text-signal">
                  {rejections.map((item, index) => (
                    <li key={`${item.name}${index}`} className="[overflow-wrap:anywhere]">
                      {describeMediaError(item.code, item.name)}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => setRejections([])}
                  aria-label="Dismiss these notes"
                  className="-m-2 grid size-11 shrink-0 place-items-center rounded-lg text-signal hover:bg-signal-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          <footer className="mt-5 flex flex-col gap-3 border-t border-border/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p id={statusId} className="text-xs leading-relaxed text-muted-foreground">
              {helper}
            </p>
            <GatedButton
              gate={saveGate}
              pending={staged.busy}
              pendingLabel="Saving photos…"
              onClick={() => void handleSave()}
              describedBy={statusId}
              hint="Uploads the photos you added and keeps them with this note."
              icon={<Save aria-hidden="true" />}
              className="w-full sm:w-auto"
            >
              Save photos
            </GatedButton>
          </footer>
        </div>
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
      <ImageLimitDialog request={limitRequest} max={max} onResolve={resolveLimit} />
    </section>
  );
}
