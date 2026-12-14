import { MAX_NOTE_IMAGES, errors } from '@emni/shared';

/**
 * Friendly, file aware failure lines for images and sending.
 *
 *   describeMediaError('ATTACHMENT_TOO_LARGE', 'holiday.png')
 *   // "holiday.png was not sent. It is larger than 5 MB. Try a smaller image."
 *
 * Copy rule: no underscores, hyphens or dashes in any sentence below. The file
 * name itself is the writer's own text and is shown as it is.
 */

export const MEDIA_ERROR_CODES = [
  'ATTACHMENT_TOO_LARGE',
  'ATTACHMENT_TYPE_NOT_ALLOWED',
  'ATTACHMENT_LIMIT_REACHED',
  'ATTACHMENT_UPLOAD_INCOMPLETE',
  'MEDIA_NOT_CONFIGURED',
  'STORAGE_UNAVAILABLE',
  'STORAGE_AUTH_FAILED',
  'STORAGE_RATE_LIMITED',
  'NOTE_CONTENT_INVALID',
  'PUBLISH_TIMEOUT',
  'INVALID_CURRENT_PASSWORD',
] as const;

export type MediaErrorCode = (typeof MEDIA_ERROR_CODES)[number];

/** Image rules, kept in step with spec item 9. */
export const MEDIA_LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  maxFiles: MAX_NOTE_IMAGES,
  mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as readonly string[],
  extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] as readonly string[],
} as const;

interface MediaLine {
  /** What happened, said after the subject ("was not sent."). */
  outcome: 'not sent' | 'not added' | 'not finished';
  reason: string;
  hint: string;
  /** Whether trying the same thing again can help. */
  retryable: boolean;
  /** Errors about the note as a whole, not one file. */
  noteLevel?: boolean;
}

const LINES: Record<MediaErrorCode, MediaLine> = {
  ATTACHMENT_TOO_LARGE: {
    outcome: 'not sent',
    reason: 'It is larger than 5 MB.',
    hint: 'Try a smaller image.',
    retryable: false,
  },
  ATTACHMENT_TYPE_NOT_ALLOWED: {
    outcome: 'not sent',
    reason: 'Only JPG, PNG, WebP and GIF images can be added.',
    hint: 'Save it in one of those and add it again.',
    retryable: false,
  },
  ATTACHMENT_LIMIT_REACHED: {
    outcome: 'not added',
    reason: `A note can hold up to ${MAX_NOTE_IMAGES} images.`,
    hint: 'Remove one before adding another.',
    retryable: true,
  },
  ATTACHMENT_UPLOAD_INCOMPLETE: {
    outcome: 'not finished',
    reason: 'The upload stopped before the end.',
    hint: 'Add it again and wait for it to finish.',
    retryable: true,
  },
  MEDIA_NOT_CONFIGURED: {
    outcome: 'not sent',
    reason: 'Images are not available on this desk yet.',
    hint: 'Send the note without images for now.',
    retryable: false,
  },
  STORAGE_UNAVAILABLE: {
    outcome: 'not sent',
    reason: 'Image storage is not answering right now.',
    hint: 'Wait a moment, then retry.',
    retryable: true,
  },
  STORAGE_AUTH_FAILED: {
    outcome: 'not sent',
    reason: 'Image storage turned us away. Your note is safe.',
    hint: 'An admin needs to check the image storage settings.',
    retryable: true,
  },
  STORAGE_RATE_LIMITED: {
    outcome: 'not sent',
    reason: 'Image storage asked us to slow down.',
    hint: 'Give it a minute, then retry.',
    retryable: true,
  },
  NOTE_CONTENT_INVALID: {
    outcome: 'not sent',
    reason: 'Something in the text needs a small fix.',
    hint: 'Open the note, tidy the text, and send it again.',
    retryable: true,
    noteLevel: true,
  },
  PUBLISH_TIMEOUT: {
    outcome: 'not sent',
    reason: 'It took too long to send.',
    hint: 'Retry it in a moment.',
    retryable: true,
    noteLevel: true,
  },
  INVALID_CURRENT_PASSWORD: {
    outcome: 'not sent',
    reason: 'That current password does not match. Your password is unchanged.',
    hint: 'Type your current password again, slowly.',
    retryable: true,
    noteLevel: true,
  },
};

export function isMediaErrorCode(code: unknown): code is MediaErrorCode {
  return typeof code === 'string' && (MEDIA_ERROR_CODES as readonly string[]).includes(code);
}

export function isRetryableMediaError(code: string | null | undefined): boolean {
  if (!code) return true;
  if (isMediaErrorCode(code)) return LINES[code].retryable;
  return true;
}

export interface MediaErrorParts {
  /** "holiday.png was not sent." */
  title: string;
  /** "It is larger than 5 MB." */
  reason: string;
  /** "Try a smaller image." */
  hint: string;
  retryable: boolean;
}

function outcomeText(outcome: MediaLine['outcome']): string {
  switch (outcome) {
    case 'not added':
      return 'was not added.';
    case 'not finished':
      return 'did not finish uploading.';
    default:
      return 'was not sent.';
  }
}

/** The same line as describeMediaError, split so the UI can style each part. */
export function describeMediaErrorParts(
  code: string | null | undefined,
  fileName?: string | null,
): MediaErrorParts {
  const name = fileName?.trim();

  if (code === 'INVALID_CURRENT_PASSWORD') {
    const line = LINES.INVALID_CURRENT_PASSWORD;
    return { title: 'Your password was not changed.', reason: line.reason, hint: line.hint, retryable: true };
  }

  if (isMediaErrorCode(code)) {
    const line = LINES[code];
    const subject = line.noteLevel ? 'This note' : name || 'This image';
    // A note level failure caused while handling a file still names the file.
    const title =
      line.noteLevel && name ? `${name} was not sent.` : `${subject} ${outcomeText(line.outcome)}`;
    return { title, reason: line.reason, hint: line.hint, retryable: line.retryable };
  }

  // Any other known code: fall back to the shared wording.
  const shared = code && code in errors ? errors[code as keyof typeof errors] : null;
  const subject = name || 'This note';
  if (shared) {
    return { title: `${subject} was not sent.`, reason: shared.user, hint: shared.hint, retryable: true };
  }
  return {
    title: `${subject} was not sent.`,
    reason: 'Something slipped on our side.',
    hint: 'Please try again.',
    retryable: true,
  };
}

/**
 * One calm sentence group for a failed image or note.
 * "holiday.png was not sent. It is larger than 5 MB. Try a smaller image."
 */
export function describeMediaError(code: string | null | undefined, fileName?: string | null): string {
  const parts = describeMediaErrorParts(code, fileName);
  return `${parts.title} ${parts.reason} ${parts.hint}`;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** Client side check before any upload starts. Returns an error code or null. */
export function validateImageFile(
  file: Pick<File, 'name' | 'size' | 'type'>,
  slotsLeft: number,
): MediaErrorCode | null {
  const typeOk = file.type
    ? MEDIA_LIMITS.mimeTypes.includes(file.type)
    : MEDIA_LIMITS.extensions.includes(extensionOf(file.name));
  if (!typeOk) return 'ATTACHMENT_TYPE_NOT_ALLOWED';
  if (file.size > MEDIA_LIMITS.maxBytes) return 'ATTACHMENT_TOO_LARGE';
  if (slotsLeft <= 0) return 'ATTACHMENT_LIMIT_REACHED';
  return null;
}

/** Maps a failed direct upload (HTTP status plus Cloudinary message) to a code. */
export function mapUploadHttpError(status: number, message?: string | null): MediaErrorCode {
  const text = (message ?? '').toLowerCase();
  if (status === 0) return 'STORAGE_UNAVAILABLE';
  if (status === 401 || status === 403) return 'STORAGE_AUTH_FAILED';
  if (status === 420 || status === 429) return 'STORAGE_RATE_LIMITED';
  if (status === 413 || /too large|file size/.test(text)) return 'ATTACHMENT_TOO_LARGE';
  if (/invalid image|unsupported|not allowed|format/.test(text)) return 'ATTACHMENT_TYPE_NOT_ALLOWED';
  if (/signature|api key|api_key|timestamp/.test(text)) return 'STORAGE_AUTH_FAILED';
  if (status >= 500) return 'STORAGE_UNAVAILABLE';
  return 'ATTACHMENT_UPLOAD_INCOMPLETE';
}
