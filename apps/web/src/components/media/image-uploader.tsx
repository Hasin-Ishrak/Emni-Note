'use client';

import { useId, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, Check, CircleDot, ImagePlus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ProgressRing } from './progress-ring';
import { MEDIA_LIMITS, describeMediaErrorParts, isRetryableMediaError } from './media-errors';
import type { StagedImage } from './use-staged-images';

export type { UploadSignature, UploadedImage } from './upload';
export type { StagedImage } from './use-staged-images';

/** An image already attached to the note (registered with the API). */
export interface Attachment {
  id: string;
  url: string;
  originalName?: string | null;
  width?: number | null;
  height?: number | null;
  bytes?: number | null;
  format?: string | null;
  status?: 'UPLOADED' | 'VERIFIED' | 'FAILED' | string;
  errorCode?: string | null;
}

export interface ImageUploaderProps {
  /** Images already saved with the note. */
  saved: Attachment[];
  /** Photos picked here but not saved yet. */
  staged: StagedImage[];
  /** Most images a note may hold. */
  max?: number;
  /** Nothing new can be picked right now (for example while photos are saving). */
  pickDisabled?: boolean;
  /** Only show what is there: no picking, no removing. */
  readOnly?: boolean;
  onPick: (files: File[]) => void;
  onRemoveSaved?: (id: string) => void;
  onRemoveStaged?: (localId: string) => void;
  className?: string;
}

const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif';
const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Drag and drop or click to pick. Picking only stages photos as local
 * previews; the parent decides when to save them. JPG, PNG, WebP or GIF,
 * 5 MB each.
 */
export function ImageUploader({
  saved,
  staged,
  max = MEDIA_LIMITS.maxFiles,
  pickDisabled = false,
  readOnly = false,
  onPick,
  onRemoveSaved,
  onRemoveStaged,
  className,
}: ImageUploaderProps) {
  const inputId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const reduced = useReducedMotion();

  const used = saved.length + staged.length;
  const full = used >= max;
  const blocked = readOnly || pickDisabled || full;

  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    if (files.length > 0) onPick(files);
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (blocked) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    if (!dragging) setDragging(true);
  };

  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDragging(false);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (blocked) return;
    const files = event.dataTransfer.files ? Array.from(event.dataTransfer.files) : [];
    if (files.length > 0) onPick(files);
  };

  const tile = {
    layout: !reduced,
    initial: reduced ? { opacity: 0 } : { opacity: 0, scale: 0.92 },
    animate: { opacity: 1, scale: 1 },
    exit: reduced ? { opacity: 0 } : { opacity: 0, scale: 0.92 },
    transition: { duration: reduced ? 0.12 : 0.24, ease: EASE },
  };

  return (
    <div className={cn('space-y-4', className)}>
      {!readOnly && (
        <div
          onDragOver={onDragOver}
          onDragEnter={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          className={cn(
            'group relative rounded-xl border border-dashed border-foreground/20 bg-background/50 transition-[border-color,background-color] duration-200',
            dragging && 'border-brand bg-brand-soft/50',
            blocked && 'opacity-60',
          )}
        >
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept={ACCEPT}
            multiple
            className="sr-only"
            tabIndex={-1}
            disabled={blocked}
            onChange={onInputChange}
            aria-describedby={hintId}
          />
          <button
            type="button"
            disabled={blocked}
            onClick={() => inputRef.current?.click()}
            aria-describedby={hintId}
            className="flex min-h-[4.75rem] w-full items-center gap-4 rounded-xl px-4 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed sm:px-5"
          >
            <span
              aria-hidden="true"
              className={cn(
                'grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand ring-1 ring-brand/15 transition-transform duration-200 motion-reduce:transition-none',
                !blocked && 'group-hover:-translate-y-0.5 motion-reduce:group-hover:translate-y-0',
                dragging && 'scale-105 motion-reduce:scale-100',
              )}
            >
              <ImagePlus className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-foreground">
                {full
                  ? `This note has all ${max} images`
                  : dragging
                    ? 'Let go to add them'
                    : 'Add photos'}
              </span>
              <span id={hintId} className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                {full
                  ? 'Remove one to add another.'
                  : `Drop them here or choose from your device. JPG, PNG, WebP or GIF, up to 5 MB each. Nothing is saved until you press Save photos.`}
              </span>
            </span>
          </button>
        </div>
      )}

      {(saved.length > 0 || staged.length > 0) && (
        <ul className="relative grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Images for this note">
          <AnimatePresence initial={false} mode="popLayout">
            {saved.map((attachment) => (
              <motion.li key={attachment.id} {...tile}>
                <SavedTile
                  attachment={attachment}
                  removable={!readOnly && Boolean(onRemoveSaved) && !pickDisabled}
                  onRemove={() => onRemoveSaved?.(attachment.id)}
                />
              </motion.li>
            ))}
            {staged.map((item) => (
              <motion.li key={item.localId} {...tile}>
                <StagedTile item={item} onRemove={() => onRemoveStaged?.(item.localId)} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}

function TileFrame({
  children,
  failed,
  busy,
}: {
  children: React.ReactNode;
  failed?: boolean;
  busy?: boolean;
}) {
  return (
    <div
      aria-busy={busy || undefined}
      className={cn(
        'relative flex h-full flex-col overflow-hidden rounded-xl border bg-muted shadow-soft',
        failed ? 'border-signal/60' : 'border-border/80',
      )}
    >
      {children}
    </div>
  );
}

function Chip({ tone, children }: { tone: 'saved' | 'staged' | 'error'; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        'absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-medium shadow-soft backdrop-blur-sm',
        tone === 'saved' && 'bg-card/90 text-brand',
        tone === 'staged' && 'bg-signal-soft/95 text-signal',
        tone === 'error' && 'bg-signal text-signal-foreground',
      )}
    >
      {children}
    </span>
  );
}

function RemoveButton({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
    >
      <X className="size-4" aria-hidden="true" />
    </button>
  );
}

function SavedTile({
  attachment,
  removable,
  onRemove,
}: {
  attachment: Attachment;
  removable: boolean;
  onRemove: () => void;
}) {
  const name = attachment.originalName?.trim() || 'Image';
  const failed = attachment.status === 'FAILED';
  const parts = failed ? describeMediaErrorParts(attachment.errorCode, name) : null;

  return (
    <TileFrame failed={failed}>
      <div className="relative aspect-[4/3] w-full">
        <img
          src={attachment.url}
          alt={name}
          loading="lazy"
          decoding="async"
          width={attachment.width ?? undefined}
          height={attachment.height ?? undefined}
          className={cn('size-full object-cover', failed && 'opacity-50 grayscale')}
        />
        {failed ? (
          <Chip tone="error">
            <AlertCircle className="size-3" aria-hidden="true" />
            Not sent
          </Chip>
        ) : (
          <Chip tone="saved">
            <Check className="size-3" aria-hidden="true" />
            Saved
          </Chip>
        )}
      </div>
      <div className="flex items-center gap-1 border-t border-border/70 bg-card/95 pl-3">
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={name}>
          {name}
        </span>
        {removable && <RemoveButton label={`Remove ${name}`} onClick={onRemove} />}
      </div>
      {parts && (
        <p className="border-t border-signal/30 bg-signal-soft px-3 py-2 text-2xs leading-snug text-signal">
          {parts.reason} {parts.hint}
        </p>
      )}
    </TileFrame>
  );
}

function StagedTile({ item, onRemove }: { item: StagedImage; onRemove: () => void }) {
  const isError = item.status === 'error';
  const uploading = item.status === 'uploading';
  const saving = item.status === 'saving';
  const parts = isError ? describeMediaErrorParts(item.errorCode, item.name) : null;
  const retryable = isError && isRetryableMediaError(item.errorCode);

  return (
    <TileFrame failed={isError} busy={uploading || saving}>
      <div className="relative aspect-[4/3] w-full">
        <img
          src={item.previewUrl}
          alt={`${item.name}, not saved yet`}
          decoding="async"
          className={cn(
            'size-full object-cover transition-opacity duration-300 motion-reduce:transition-none',
            isError ? 'opacity-40 grayscale' : uploading || saving ? 'opacity-70' : 'opacity-100',
          )}
        />
        {isError ? (
          <Chip tone="error">
            <AlertCircle className="size-3" aria-hidden="true" />
            Not saved
          </Chip>
        ) : (
          !uploading &&
          !saving && (
            <Chip tone="staged">
              <CircleDot className="size-3" aria-hidden="true" />
              Not saved yet
            </Chip>
          )
        )}
        {(uploading || saving) && (
          <div className="absolute inset-0 grid place-items-center bg-background/30">
            <span className="flex flex-col items-center gap-1 rounded-2xl bg-card/90 px-3 py-2 shadow-soft">
              <ProgressRing
                value={saving ? undefined : item.progress}
                size={36}
                label={saving ? `Saving ${item.name}` : `Uploading ${item.name}`}
              />
              <span className="text-2xs tabular-nums text-muted-foreground" aria-hidden="true">
                {saving ? 'Saving' : `${item.progress}%`}
              </span>
            </span>
          </div>
        )}
      </div>
      <div className="flex items-center gap-1 border-t border-border/70 bg-card/95 pl-3">
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={item.name}>
          {item.name}
        </span>
        <RemoveButton
          label={uploading ? `Stop saving ${item.name}` : `Remove ${item.name}`}
          onClick={onRemove}
          disabled={saving}
        />
      </div>
      {parts && (
        <p className="border-t border-signal/30 bg-signal-soft px-3 py-2 text-2xs leading-snug text-signal">
          <span className="font-medium">{parts.title}</span> {parts.reason}{' '}
          {retryable ? 'Press Save photos to try again.' : parts.hint}
        </p>
      )}
    </TileFrame>
  );
}
