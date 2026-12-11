import type { MediaErrorCode } from './media-errors';

export const ALLOWED_IMAGE_FORMATS = ['jpg', 'jpeg', 'png', 'webp', 'gif'] as const;
export type AllowedImageFormat = (typeof ALLOWED_IMAGE_FORMATS)[number];

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_NOTE = 3;

export const MEDIA_TMP_FOLDER = 'emni/tmp';
export const MEDIA_TMP_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Destination public id for a published attachment: emni/notes/{noteId}/{basename}. */
export function noteAssetPublicId(noteId: string, publicId: string): string {
  const basename = publicId.split('/').pop() ?? publicId;
  return `emni/notes/${noteId}/${basename}`;
}

export function isAllowedFormat(format: string | null | undefined): format is AllowedImageFormat {
  if (!format) return false;
  return (ALLOWED_IMAGE_FORMATS as readonly string[]).includes(format.toLowerCase());
}

export type AssetValidation =
  | { ok: true }
  | { ok: false; code: Extract<MediaErrorCode, 'ATTACHMENT_TOO_LARGE' | 'ATTACHMENT_TYPE_NOT_ALLOWED' | 'ATTACHMENT_LIMIT_REACHED'> };

/**
 * Pure check of an uploaded asset against the attachment rules.
 * `existingCount` is the number of attachments the note already has, not
 * counting this one.
 */
export function validateAsset(
  asset: { format: string | null | undefined; bytes: number },
  existingCount: number,
): AssetValidation {
  if (existingCount >= MAX_ATTACHMENTS_PER_NOTE) return { ok: false, code: 'ATTACHMENT_LIMIT_REACHED' };
  if (!isAllowedFormat(asset.format)) return { ok: false, code: 'ATTACHMENT_TYPE_NOT_ALLOWED' };
  if (!Number.isFinite(asset.bytes) || asset.bytes > MAX_ATTACHMENT_BYTES) {
    return { ok: false, code: 'ATTACHMENT_TOO_LARGE' };
  }
  return { ok: true };
}
