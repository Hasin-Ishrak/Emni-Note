import { describe, expect, it } from 'vitest';
import { COPY_FORBIDDEN_PATTERN, NOTE_LOCK_REASONS } from '@emni/shared';
import { lockCopy, lockedWhileEditingMessage, reasonFromStatus, resolveLock } from './lock-copy';

describe('resolveLock', () => {
  it('trusts the server flag first', () => {
    expect(resolveLock({ editable: true, lockReason: null, status: 'QUEUED' })).toEqual({
      locked: false,
      reason: null,
    });
    expect(resolveLock({ editable: false, lockReason: 'IN_REVIEW', status: 'PENDING_REVIEW' })).toEqual({
      locked: true,
      reason: 'IN_REVIEW',
    });
  });

  it('fills a missing reason from the status', () => {
    expect(resolveLock({ editable: false, lockReason: null, status: 'REJECTED' }).reason).toBe(
      'REVIEWED',
    );
    expect(
      resolveLock({ editable: false, lockReason: null, status: 'PUBLISHED', hiddenAt: '2026-12-01' })
        .reason,
    ).toBe('HIDDEN');
  });

  it('works out older payloads without the flag', () => {
    expect(resolveLock({ status: 'DRAFT' }).locked).toBe(false);
    expect(resolveLock({ status: 'PENDING_REVIEW' }).locked).toBe(false);
    expect(resolveLock({ status: 'PENDING_REVIEW', reviewStartedAt: '2026-12-11' })).toEqual({
      locked: true,
      reason: 'IN_REVIEW',
    });
    expect(resolveLock({ status: 'QUEUED' })).toEqual({ locked: true, reason: 'QUEUED' });
  });
});

describe('reasonFromStatus', () => {
  it('leaves editable statuses unlocked', () => {
    expect(reasonFromStatus({ status: 'DRAFT' })).toBeNull();
    expect(reasonFromStatus({ status: 'FAILED' })).toBeNull();
  });
});

describe('lockCopy', () => {
  it('uses the exact review line', () => {
    expect(lockCopy('IN_REVIEW').body).toBe(
      'A moderator is reading this note now. You can read it or delete it.',
    );
  });

  it('links the waiting room only for queued notes', () => {
    expect(lockCopy('QUEUED').actions.queueLink).toBe(true);
    expect(lockCopy('PUBLISHED').actions.queueLink).toBe(false);
  });

  it('offers a new draft for declined, live and hidden notes', () => {
    expect(lockCopy('REVIEWED').actions.duplicate).toBe(true);
    expect(lockCopy('PUBLISHED').actions.duplicate).toBe(true);
    expect(lockCopy('PUBLISHED').actions.liveLink).toBe(true);
    expect(lockCopy('HIDDEN').actions.duplicate).toBe(true);
    expect(lockCopy('IN_REVIEW').actions.duplicate).toBe(false);
    expect(lockCopy('BANNED').actions.duplicate).toBe(false);
  });

  it('shows the moderator message for declined notes and the reason for hidden ones', () => {
    expect(lockCopy('REVIEWED').detail).toBe('review');
    expect(lockCopy('HIDDEN').detail).toBe('hidden');
  });

  it('keeps every line free of underscores and dashes', () => {
    for (const reason of [...NOTE_LOCK_REASONS, null]) {
      const copy = lockCopy(reason);
      expect(copy.title).not.toMatch(COPY_FORBIDDEN_PATTERN);
      expect(copy.body).not.toMatch(COPY_FORBIDDEN_PATTERN);
      expect(lockedWhileEditingMessage(reason)).not.toMatch(COPY_FORBIDDEN_PATTERN);
    }
  });
});
