import { describe, expect, it } from 'vitest';
import { COPY_FORBIDDEN_PATTERN } from '@emni/shared';
import {
  MEDIA_ERROR_CODES,
  describeMediaError,
  mapUploadHttpError,
  validateImageFile,
} from './media-errors';

describe('describeMediaError', () => {
  it('names the file and says what to do', () => {
    expect(describeMediaError('ATTACHMENT_TOO_LARGE', 'holiday.png')).toBe(
      'holiday.png was not sent. It is larger than 5 MB. Try a smaller image.',
    );
  });

  it('keeps every line free of underscores and dashes', () => {
    for (const code of [...MEDIA_ERROR_CODES, 'SOMETHING_ELSE', undefined]) {
      expect(describeMediaError(code, 'photo.jpg')).not.toMatch(COPY_FORBIDDEN_PATTERN);
      expect(describeMediaError(code)).not.toMatch(COPY_FORBIDDEN_PATTERN);
    }
  });
});

describe('validateImageFile', () => {
  const file = (name: string, size: number, type: string) => ({ name, size, type });
  it('accepts a small png', () => {
    expect(validateImageFile(file('a.png', 1000, 'image/png'), 3)).toBeNull();
  });
  it('rejects other types, big files, and a full note', () => {
    expect(validateImageFile(file('a.pdf', 10, 'application/pdf'), 3)).toBe('ATTACHMENT_TYPE_NOT_ALLOWED');
    expect(validateImageFile(file('a.png', 6 * 1024 * 1024, 'image/png'), 3)).toBe('ATTACHMENT_TOO_LARGE');
    expect(validateImageFile(file('a.png', 10, 'image/png'), 0)).toBe('ATTACHMENT_LIMIT_REACHED');
  });
});

describe('mapUploadHttpError', () => {
  it('maps statuses to codes', () => {
    expect(mapUploadHttpError(0)).toBe('STORAGE_UNAVAILABLE');
    expect(mapUploadHttpError(401, 'Invalid Signature')).toBe('STORAGE_AUTH_FAILED');
    expect(mapUploadHttpError(420)).toBe('STORAGE_RATE_LIMITED');
    expect(mapUploadHttpError(400, 'File size too large. Got 9000000.')).toBe('ATTACHMENT_TOO_LARGE');
    expect(mapUploadHttpError(502)).toBe('STORAGE_UNAVAILABLE');
  });
});
