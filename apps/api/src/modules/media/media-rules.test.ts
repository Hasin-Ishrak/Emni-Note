import { describe, expect, it } from 'vitest';
import { MAX_ATTACHMENT_BYTES, noteAssetPublicId, validateAsset } from './media-rules';

describe('validateAsset', () => {
  it.each(['jpg', 'jpeg', 'png', 'webp', 'gif', 'PNG'])('accepts %s', (format) => {
    expect(validateAsset({ format, bytes: 1000 }, 0)).toEqual({ ok: true });
  });

  it.each(['bmp', 'svg', 'pdf', 'heic', '', null])('rejects format %s', (format) => {
    expect(validateAsset({ format, bytes: 1000 }, 0)).toEqual({ ok: false, code: 'ATTACHMENT_TYPE_NOT_ALLOWED' });
  });

  it('allows exactly 5 MB and rejects anything larger', () => {
    expect(validateAsset({ format: 'png', bytes: MAX_ATTACHMENT_BYTES }, 0)).toEqual({ ok: true });
    expect(validateAsset({ format: 'png', bytes: MAX_ATTACHMENT_BYTES + 1 }, 0)).toEqual({
      ok: false,
      code: 'ATTACHMENT_TOO_LARGE',
    });
  });

  it('allows up to 3 attachments per note', () => {
    expect(validateAsset({ format: 'png', bytes: 10 }, 2)).toEqual({ ok: true });
    expect(validateAsset({ format: 'png', bytes: 10 }, 3)).toEqual({ ok: false, code: 'ATTACHMENT_LIMIT_REACHED' });
  });
});

describe('noteAssetPublicId', () => {
  it('moves the basename into the note folder', () => {
    expect(noteAssetPublicId('note-1', 'emni/tmp/abc123')).toBe('emni/notes/note-1/abc123');
  });
});
