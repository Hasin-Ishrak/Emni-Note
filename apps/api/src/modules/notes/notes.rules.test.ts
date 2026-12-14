import { describe, expect, it } from 'vitest';
import { NOTE_STATUSES, REVIEW_CLAIM_TTL_MS, type NoteStatus } from '@emni/shared';
import { claimExpiresAt, editRefusalCode, isClaimActive, noteLock, type LockableNote } from './notes.rules';

const now = new Date('2026-12-14T10:00:00.000Z');
const ago = (ms: number) => new Date(now.getTime() - ms);
const note = (status: NoteStatus, extra: Partial<LockableNote> = {}): LockableNote => ({
  status,
  hiddenAt: null,
  reviewStartedAt: null,
  ...extra,
});
const ok = { authorBanned: false, now };

describe('isClaimActive', () => {
  it('holds for the claim TTL and lapses after it', () => {
    expect(isClaimActive(null, now)).toBe(false);
    expect(isClaimActive(now, now)).toBe(true);
    expect(isClaimActive(ago(REVIEW_CLAIM_TTL_MS - 1), now)).toBe(true);
    expect(isClaimActive(ago(REVIEW_CLAIM_TTL_MS), now)).toBe(false);
    expect(isClaimActive(ago(REVIEW_CLAIM_TTL_MS + 60_000), now)).toBe(false);
  });

  it('treats a start time slightly in the future as active', () => {
    expect(isClaimActive(new Date(now.getTime() + 2_000), now)).toBe(true);
  });

  it('expires exactly one TTL after it started', () => {
    expect(claimExpiresAt(now).getTime() - now.getTime()).toBe(REVIEW_CLAIM_TTL_MS);
  });
});

describe('noteLock', () => {
  it('leaves drafts and failed sends editable', () => {
    for (const status of ['DRAFT', 'FAILED'] as const) {
      expect(noteLock(note(status), ok)).toEqual({ editable: true, lockReason: null, reviewStartedAt: null });
    }
  });

  it('locks notes in the waiting room or being sent', () => {
    expect(noteLock(note('QUEUED'), ok)).toMatchObject({ editable: false, lockReason: 'QUEUED' });
    expect(noteLock(note('PUBLISHING'), ok)).toMatchObject({ editable: false, lockReason: 'PUBLISHING' });
  });

  it('keeps a pending note editable until a moderator opens it', () => {
    expect(noteLock(note('PENDING_REVIEW'), ok)).toEqual({
      editable: true,
      lockReason: null,
      reviewStartedAt: null,
    });
  });

  it('locks a pending note while a claim is active and reports when it started', () => {
    const startedAt = ago(60_000);
    expect(noteLock(note('PENDING_REVIEW', { reviewStartedAt: startedAt }), ok)).toEqual({
      editable: false,
      lockReason: 'IN_REVIEW',
      reviewStartedAt: startedAt.toISOString(),
    });
  });

  it('frees a pending note once the claim has lapsed and hides the stale start time', () => {
    const stale = ago(REVIEW_CLAIM_TTL_MS + 1);
    expect(noteLock(note('PENDING_REVIEW', { reviewStartedAt: stale }), ok)).toEqual({
      editable: true,
      lockReason: null,
      reviewStartedAt: null,
    });
  });

  it('locks published and declined notes for good', () => {
    expect(noteLock(note('PUBLISHED'), ok)).toMatchObject({ editable: false, lockReason: 'PUBLISHED' });
    expect(noteLock(note('REJECTED'), ok)).toMatchObject({ editable: false, lockReason: 'REVIEWED' });
  });

  it('reports a leftover claim start only for pending notes', () => {
    expect(noteLock(note('PUBLISHED', { reviewStartedAt: ago(1_000) }), ok).reviewStartedAt).toBeNull();
    expect(noteLock(note('DRAFT', { reviewStartedAt: ago(1_000) }), ok)).toEqual({
      editable: true,
      lockReason: null,
      reviewStartedAt: null,
    });
  });

  it('puts hidden before the status', () => {
    expect(noteLock(note('PUBLISHED', { hiddenAt: ago(1_000) }), ok)).toMatchObject({
      editable: false,
      lockReason: 'HIDDEN',
    });
    // Defensive: hidden wins even on a status that is normally editable.
    expect(noteLock(note('DRAFT', { hiddenAt: ago(1_000) }), ok).lockReason).toBe('HIDDEN');
  });

  it('puts a banned writer before everything else', () => {
    const banned = { authorBanned: true, now };
    for (const status of NOTE_STATUSES) {
      expect(noteLock(note(status), banned)).toMatchObject({ editable: false, lockReason: 'BANNED' });
    }
    expect(noteLock(note('PUBLISHED', { hiddenAt: ago(1) }), banned).lockReason).toBe('BANNED');
    const claimed = noteLock(note('PENDING_REVIEW', { reviewStartedAt: ago(1_000) }), banned);
    expect(claimed.lockReason).toBe('BANNED');
    expect(claimed.reviewStartedAt).toBe(ago(1_000).toISOString());
  });

  it('gives every status an answer', () => {
    for (const status of NOTE_STATUSES) {
      const lock = noteLock(note(status), ok);
      expect(lock.editable).toBe(lock.lockReason === null);
    }
  });
});

describe('editRefusalCode', () => {
  it('maps each lock reason to the error a refused edit returns', () => {
    expect(editRefusalCode('IN_REVIEW')).toBe('NOTE_IN_REVIEW');
    expect(editRefusalCode('PUBLISHED')).toBe('NOTE_LOCKED');
    expect(editRefusalCode('REVIEWED')).toBe('NOTE_LOCKED');
    expect(editRefusalCode('HIDDEN')).toBe('NOTE_LOCKED');
    expect(editRefusalCode('QUEUED')).toBe('INVALID_TRANSITION');
    expect(editRefusalCode('PUBLISHING')).toBe('INVALID_TRANSITION');
    expect(editRefusalCode('BANNED')).toBe('USER_BANNED');
  });
});
