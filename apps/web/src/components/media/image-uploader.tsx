'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { AlertCircle, ImagePlus, RotateCcw, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ProgressRing } from './progress-ring';
import {
  MEDIA_LIMITS,
  describeMediaErrorParts,
  isRetryableMediaError,
  mapUploadHttpError,
  validateImageFile,
} from './media-errors';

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

/** What /media/sign returns. */
export interface UploadSignature {
  cloudName: string;
  apiKey: string;
  timestamp: number | string;
  signature: string;
  folder: string;
  uploadPreset: string;
}

/** A finished direct upload, ready to register with POST /notes/:id/attachments. */
export interface UploadedImage {
  publicId: string;
  secureUrl: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
  originalName: string;
}

export interface ImageUploaderProps {
  value: Attachment[];
  /** Most images a note may hold. Defaults to 3. */
  max?: number;
  disabled?: boolean;
  getSignature: () => Promise<UploadSignature>;
  /**
   * Called after the file reached storage. Return a promise (for example the
   * register call); if it rejects with an error carrying `code`, the tile shows
   * that reason with Retry. Resolve once `value` includes the new attachment.
   */
  onUploaded: (result: UploadedImage) => void | Promise<unknown>;
  onRemove: (id: string) => void;
  className?: string;
}

type PendingStatus = 'uploading' | 'saving' | 'error';

interface PendingUpload {
  localId: string;
  file: File;
  previewUrl: string;
  progress: number;
  status: PendingStatus;
  errorCode?: string;
}

const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif';

class UploadFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

function codeFromError(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code) return code;
  }
  return 'ATTACHMENT_UPLOAD_INCOMPLETE';
}

function uploadToCloudinary(
  file: File,
  signature: UploadSignature,
  onProgress: (percent: number) => void,
  register: (xhr: XMLHttpRequest) => void,
): Promise<UploadedImage> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    register(xhr);
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${encodeURIComponent(signature.cloudName)}/image/upload`);
    xhr.responseType = 'json';

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      const body = (xhr.response ?? {}) as Record<string, unknown>;
      if (xhr.status >= 200 && xhr.status < 300 && typeof body.public_id === 'string') {
        resolve({
          publicId: body.public_id,
          secureUrl: String(body.secure_url ?? ''),
          format: String(body.format ?? ''),
          bytes: Number(body.bytes ?? file.size),
          width: Number(body.width ?? 0),
          height: Number(body.height ?? 0),
          originalName: file.name,
        });
        return;
      }
      const message =
        body.error && typeof body.error === 'object'
          ? String((body.error as { message?: unknown }).message ?? '')
          : '';
      reject(new UploadFailure(mapUploadHttpError(xhr.status, message)));
    };
    xhr.onerror = () => reject(new UploadFailure(mapUploadHttpError(0)));
    xhr.ontimeout = () => reject(new UploadFailure('STORAGE_UNAVAILABLE'));
    xhr.onabort = () => reject(new UploadFailure('ABORTED'));

    const form = new FormData();
    form.append('file', file);
    form.append('api_key', signature.apiKey);
    form.append('timestamp', String(signature.timestamp));
    form.append('signature', signature.signature);
    form.append('folder', signature.folder);
    form.append('upload_preset', signature.uploadPreset);
    xhr.send(form);
  });
}

let localCounter = 0;
function nextLocalId(): string {
  localCounter += 1;
  return `local${Date.now().toString(36)}${localCounter}`;
}

/**
 * Drag and drop or click to pick. Images only (JPG, PNG, WebP, GIF), 5 MB each,
 * up to `max` per note. Uploads straight to storage with per file progress.
 */
export function ImageUploader({
  value,
  max = MEDIA_LIMITS.maxFiles,
  disabled = false,
  getSignature,
  onUploaded,
  onRemove,
  className,
}: ImageUploaderProps) {
  const inputId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<PendingUpload[]>([]);
  const [dragging, setDragging] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const requests = useRef(new Map<string, XMLHttpRequest>());
  const previews = useRef(new Set<string>());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const xhrs = requests.current;
    const urls = previews.current;
    return () => {
      mounted.current = false;
      xhrs.forEach((xhr) => xhr.abort());
      xhrs.clear();
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const activeCount = pending.filter((item) => item.status !== 'error').length;
  const used = value.length + activeCount;
  const full = used >= max;
  const blocked = disabled || full;

  const patch = useCallback((localId: string, next: Partial<PendingUpload>) => {
    if (!mounted.current) return;
    setPending((items) => items.map((item) => (item.localId === localId ? { ...item, ...next } : item)));
  }, []);

  const drop = useCallback((localId: string) => {
    setPending((items) => {
      const item = items.find((entry) => entry.localId === localId);
      if (item) {
        URL.revokeObjectURL(item.previewUrl);
        previews.current.delete(item.previewUrl);
      }
      return items.filter((entry) => entry.localId !== localId);
    });
    const xhr = requests.current.get(localId);
    if (xhr) {
      xhr.abort();
      requests.current.delete(localId);
    }
  }, []);

  const fail = useCallback(
    (item: Pick<PendingUpload, 'localId' | 'file'>, code: string) => {
      patch(item.localId, { status: 'error', errorCode: code });
      const parts = describeMediaErrorParts(code, item.file.name);
      setAnnouncement(`${parts.title} ${parts.reason}`);
    },
    [patch],
  );

  const run = useCallback(
    async (item: Pick<PendingUpload, 'localId' | 'file'>) => {
      patch(item.localId, { status: 'uploading', progress: 0, errorCode: undefined });
      setAnnouncement(`Uploading ${item.file.name}.`);
      try {
        const signature = await getSignature();
        const result = await uploadToCloudinary(
          item.file,
          signature,
          (percent) => patch(item.localId, { progress: percent }),
          (xhr) => requests.current.set(item.localId, xhr),
        );
        requests.current.delete(item.localId);
        if (!mounted.current) return;
        patch(item.localId, { status: 'saving', progress: 100 });
        await onUploaded(result);
        if (!mounted.current) return;
        setAnnouncement(`${item.file.name} is attached.`);
        drop(item.localId);
      } catch (error) {
        requests.current.delete(item.localId);
        const code = codeFromError(error);
        if (code === 'ABORTED' || !mounted.current) return;
        fail(item, code);
      }
    },
    [drop, fail, getSignature, onUploaded, patch],
  );

  const addFiles = useCallback(
    (files: FileList | File[]) => {
      if (disabled) return;
      let slots = max - used;
      const created: PendingUpload[] = [];
      const toStart: PendingUpload[] = [];

      for (const file of Array.from(files)) {
        const code = validateImageFile(file, slots);
        const previewUrl = URL.createObjectURL(file);
        previews.current.add(previewUrl);
        const item: PendingUpload = {
          localId: nextLocalId(),
          file,
          previewUrl,
          progress: 0,
          status: code ? 'error' : 'uploading',
          errorCode: code ?? undefined,
        };
        created.push(item);
        if (!code) {
          slots -= 1;
          toStart.push(item);
        }
      }

      if (created.length === 0) return;
      setPending((items) => [...items, ...created]);
      const firstError = created.find((item) => item.errorCode);
      if (firstError?.errorCode) {
        const parts = describeMediaErrorParts(firstError.errorCode, firstError.file.name);
        setAnnouncement(`${parts.title} ${parts.reason}`);
      }
      toStart.forEach((item) => void run(item));
    },
    [disabled, max, run, used],
  );

  const retry = useCallback(
    (item: PendingUpload) => {
      const slots = max - used;
      const code = validateImageFile(item.file, slots);
      if (code) {
        fail(item, code);
        return;
      }
      void run(item);
    },
    [fail, max, run, used],
  );

  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) addFiles(event.target.files);
    event.target.value = '';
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
    if (event.dataTransfer.files?.length) addFiles(event.dataTransfer.files);
  };

  const hasTiles = value.length > 0 || pending.length > 0;
  const imageWord = max === 1 ? 'image' : 'images';

  return (
    <div className={cn('space-y-3', className)}>
      <div
        onDragOver={onDragOver}
        onDragEnter={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={cn(
          'group relative rounded-xl border border-dashed border-foreground/20 bg-card/60 transition-colors duration-200',
          dragging && 'border-brand bg-brand-soft/60',
          blocked && 'opacity-60',
        )}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={ACCEPT}
          multiple={max - used > 1}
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
          className="flex w-full items-center gap-4 rounded-xl px-4 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed"
        >
          <span
            aria-hidden
            className={cn(
              'grid size-10 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand transition-transform duration-200',
              !blocked && 'group-hover:-translate-y-0.5',
              dragging && 'scale-105',
            )}
          >
            <ImagePlus className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-foreground">
              {full
                ? `This note has all ${max} ${imageWord}`
                : dragging
                  ? 'Let go to add them'
                  : 'Add images'}
            </span>
            <span id={hintId} className="block text-xs text-muted-foreground">
              {full
                ? 'Remove one to add another.'
                : `Drop them here or choose from your device. JPG, PNG, WebP or GIF, up to 5 MB each, ${max} per note.`}
            </span>
          </span>
          <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground" aria-hidden>
            {Math.min(used, max)} of {max}
          </span>
        </button>
      </div>

      {hasTiles && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Images for this note">
          {value.map((attachment) => {
            const name = attachment.originalName || 'Image';
            const failed = attachment.status === 'FAILED';
            const parts = failed ? describeMediaErrorParts(attachment.errorCode, name) : null;
            return (
              <li
                key={attachment.id}
                className={cn(
                  'group/tile relative overflow-hidden rounded-lg border bg-muted shadow-soft',
                  failed && 'border-signal/60',
                )}
              >
                <div className="aspect-[4/3] w-full">
                  <img
                    src={attachment.url}
                    alt={name}
                    loading="lazy"
                    className={cn('size-full object-cover', failed && 'opacity-50 grayscale')}
                  />
                </div>
                <div className="flex items-center gap-2 border-t bg-card/95 px-2.5 py-1.5">
                  <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={name}>
                    {name}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemove(attachment.id)}
                    disabled={disabled}
                    aria-label={`Remove ${name}`}
                    className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </div>
                {parts && (
                  <p className="border-t border-signal/30 bg-signal-soft px-2.5 py-1.5 text-2xs text-signal">
                    {parts.reason} {parts.hint}
                  </p>
                )}
              </li>
            );
          })}

          {pending.map((item) => (
            <PendingTile
              key={item.localId}
              item={item}
              onRetry={() => retry(item)}
              onCancel={() => drop(item.localId)}
            />
          ))}
        </ul>
      )}

      <p className="sr-only" aria-live="polite" role="status">
        {announcement}
      </p>
    </div>
  );
}

function PendingTile({
  item,
  onRetry,
  onCancel,
}: {
  item: PendingUpload;
  onRetry: () => void;
  onCancel: () => void;
}) {
  const name = item.file.name;
  const isError = item.status === 'error';
  const parts = isError ? describeMediaErrorParts(item.errorCode, name) : null;
  const canRetry = isError && isRetryableMediaError(item.errorCode);

  return (
    <li
      className={cn(
        'relative overflow-hidden rounded-lg border bg-muted shadow-soft',
        isError && 'border-signal/60',
      )}
      aria-busy={!isError}
    >
      <div className="relative aspect-[4/3] w-full">
        <img
          src={item.previewUrl}
          alt=""
          className={cn(
            'size-full object-cover transition-opacity duration-300',
            isError ? 'opacity-40 grayscale' : 'opacity-70',
          )}
        />
        {!isError && (
          <div className="absolute inset-0 grid place-items-center bg-background/30 backdrop-blur-[1px]">
            <span className="grid place-items-center rounded-full bg-card/90 p-1.5 shadow-soft">
              <ProgressRing
                value={item.status === 'saving' ? undefined : item.progress}
                size={34}
                label={item.status === 'saving' ? `Saving ${name}` : `Uploading ${name}`}
              />
            </span>
          </div>
        )}
        {isError && (
          <span className="absolute left-2 top-2 grid size-6 place-items-center rounded-full bg-signal text-signal-foreground shadow-soft">
            <AlertCircle className="size-3.5" aria-hidden />
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 border-t bg-card/95 px-2.5 py-1.5">
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={name}>
          {isError ? name : item.status === 'saving' ? 'Saving' : `${item.progress}%`}
        </span>
        <button
          type="button"
          onClick={onCancel}
          aria-label={isError ? `Clear ${name}` : `Stop uploading ${name}`}
          className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>

      {parts && (
        <div className="space-y-1.5 border-t border-signal/30 bg-signal-soft px-2.5 py-2">
          <p className="text-2xs leading-snug text-signal">
            <span className="font-medium">{parts.title}</span> {parts.reason} {parts.hint}
          </p>
          {canRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-2xs font-medium text-signal underline decoration-signal/40 underline-offset-2 hover:decoration-signal"
            >
              <RotateCcw className="size-3" aria-hidden />
              Retry
            </button>
          )}
        </div>
      )}
    </li>
  );
}
