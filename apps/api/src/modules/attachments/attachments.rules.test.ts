import { describe, expect, it } from 'vitest';
import { attachmentRemovalVerdict, isClaimableTmpAsset } from './attachments.rules';

describe('isClaimableTmpAsset', () => {
  it('accepts the exact emni/tmp asset that was named', () => {
    expect(isClaimableTmpAsset('emni/tmp/abc', 'emni/tmp/abc')).toBe(true);
  });

  it('refuses a different asset, ids outside emni/tmp, and dot segments', () => {
    expect(isClaimableTmpAsset('emni/tmp/../notes/n1/a', 'emni/notes/n1/a')).toBe(false);
    expect(isClaimableTmpAsset('emni/tmp/../notes/n1/a', 'emni/tmp/../notes/n1/a')).toBe(false);
    expect(isClaimableTmpAsset('emni/notes/n1/a', 'emni/notes/n1/a')).toBe(false);
    expect(isClaimableTmpAsset('emni/tmp/a', 'emni/tmp/b')).toBe(false);
    expect(isClaimableTmpAsset('emni/tmp//a', 'emni/tmp//a')).toBe(false);
  });
});

describe('attachmentRemovalVerdict', () => {
  const author = { id: 'u1', role: 'AUTHOR' as const };

  it('lets writers remove images from their own editable notes only', () => {
    for (const status of ['DRAFT', 'REJECTED', 'FAILED'] as const) {
      expect(attachmentRemovalVerdict(author, { authorId: 'u1', status })).toBe('OK');
    }
    for (const status of ['PENDING_REVIEW', 'APPROVED', 'PUBLISHED', 'QUEUED', 'PUBLISHING'] as const) {
      expect(attachmentRemovalVerdict(author, { authorId: 'u1', status })).toBe('INVALID_TRANSITION');
    }
    expect(attachmentRemovalVerdict(author, { authorId: 'u2', status: 'DRAFT' })).toBe('NOTE_NOT_OWNED');
  });

  it('lets moderators and admins act on any note that is not sending', () => {
    for (const role of ['MODERATOR', 'ADMIN'] as const) {
      const user = { id: 'm1', role };
      expect(attachmentRemovalVerdict(user, { authorId: 'u2', status: 'PUBLISHED' })).toBe('OK');
      expect(attachmentRemovalVerdict(user, { authorId: 'u2', status: 'PUBLISHING' })).toBe('INVALID_TRANSITION');
    }
    expect(attachmentRemovalVerdict({ id: 'v1', role: 'VIEWER' }, { authorId: 'u2', status: 'DRAFT' })).toBe(
      'NOTE_NOT_OWNED',
    );
  });
});
