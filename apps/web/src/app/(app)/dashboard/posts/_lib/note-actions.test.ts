import { describe, expect, it } from 'vitest';
import type { NoteLockReason, NoteStatus } from '@emni/shared';
import { noteActions, type NoteActionInput } from './note-actions';

const note = (
  status: NoteStatus,
  lock: { editable: boolean; lockReason: NoteLockReason | null },
  extra: Partial<NoteActionInput> = {},
): NoteActionInput => ({
  status,
  editable: lock.editable,
  lockReason: lock.lockReason,
  reviewStartedAt: null,
  hiddenAt: null,
  ...extra,
});

const open = { editable: true, lockReason: null };
const locked = (lockReason: NoteLockReason) => ({ editable: false, lockReason });

describe('noteActions', () => {
  it('lets a draft be edited, queued and deleted, but not copied', () => {
    const actions = noteActions(note('DRAFT', open));
    expect(actions).toMatchObject({
      edit: true,
      polish: false,
      queue: true,
      duplicate: false,
      delete: true,
      openLive: false,
      lock: null,
    });
  });

  it('treats a note that did not send like a draft', () => {
    expect(noteActions(note('FAILED', open))).toMatchObject({ edit: true, queue: true });
  });

  it('keeps a waiting note locked until it is taken out of the waiting room', () => {
    const actions = noteActions(note('QUEUED', locked('QUEUED')));
    expect(actions).toMatchObject({ edit: false, queue: false, delete: true, lock: 'QUEUED' });
  });

  it('never deletes or edits a note while it is being sent', () => {
    const actions = noteActions(note('PUBLISHING', locked('PUBLISHING')));
    expect(actions).toMatchObject({ edit: false, delete: false, lock: 'PUBLISHING' });
  });

  it('lets a pending note be polished until a moderator opens it', () => {
    const waiting = noteActions(note('PENDING_REVIEW', open));
    expect(waiting).toMatchObject({ edit: true, polish: true, inReview: false, queue: false });

    const opened = noteActions(
      note('PENDING_REVIEW', locked('IN_REVIEW'), { reviewStartedAt: '2026-12-14T09:00:00Z' }),
    );
    expect(opened).toMatchObject({ edit: false, polish: false, inReview: true, lock: 'IN_REVIEW' });
  });

  it('trusts a fresh claim even before the note list catches up', () => {
    const actions = noteActions(
      note('PENDING_REVIEW', open, { reviewStartedAt: '2026-12-14T09:00:00Z' }),
    );
    expect(actions).toMatchObject({ edit: false, inReview: true, lock: 'IN_REVIEW' });
  });

  it('offers a new draft from reviewed and live notes, never re queueing them', () => {
    const declined = noteActions(note('REJECTED', locked('REVIEWED')));
    expect(declined).toMatchObject({
      edit: false,
      duplicate: true,
      queue: false,
      lock: 'REVIEWED',
    });

    const live = noteActions(note('PUBLISHED', locked('PUBLISHED')));
    expect(live).toMatchObject({
      edit: false,
      duplicate: true,
      openLive: true,
      queue: false,
      delete: true,
      lock: 'PUBLISHED',
    });
  });

  it('keeps a hidden note readable and deletable, but off the live page', () => {
    const hidden = noteActions(
      note('PUBLISHED', locked('HIDDEN'), { hiddenAt: '2026-12-12T09:00:00Z' }),
    );
    expect(hidden).toMatchObject({ edit: false, openLive: false, delete: true, lock: 'HIDDEN' });
  });

  it('pauses every write for a banned writer, but keeps reading', () => {
    const fromServer = noteActions(note('DRAFT', locked('BANNED')));
    expect(fromServer).toMatchObject({
      edit: false,
      readOnly: true,
      lock: 'BANNED',
      preview: true,
    });

    const fromLiveBan = noteActions(note('DRAFT', open), { banned: true });
    expect(fromLiveBan).toMatchObject({ edit: false, readOnly: true, lock: 'BANNED', queue: true });
  });
});
