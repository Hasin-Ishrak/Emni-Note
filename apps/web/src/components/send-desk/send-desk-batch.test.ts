import { describe, expect, it } from 'vitest';
import type { NoteProgressEvent, QueueBatchDto, QueueBatchItemDto } from '@emni/shared';
import { batchToDeskItems, shouldShowDesk } from './send-desk-batch';

const item = (over: Partial<QueueBatchItemDto>): QueueBatchItemDto => ({
  noteId: 'n1',
  title: 'Morning',
  order: 1,
  state: 'waiting',
  noteStatus: 'QUEUED',
  errorCode: null,
  attachmentName: null,
  attempts: 0,
  ...over,
});

const batch = (over: Partial<QueueBatchDto> = {}): QueueBatchDto => ({
  batchId: 'b1',
  running: true,
  total: 0,
  done: 0,
  failed: 0,
  waiting: 0,
  sending: 0,
  startedAt: '2026-12-11T10:00:00.000Z',
  finishedAt: null,
  items: [],
  ...over,
});

describe('batchToDeskItems', () => {
  it('maps states, keeps order and drops cancelled notes', () => {
    const result = batchToDeskItems(
      batch({
        items: [
          item({ noteId: 'c', order: 3, state: 'failed', errorCode: 'ATTACHMENT_TOO_LARGE', attachmentName: 'holiday.png' }),
          item({ noteId: 'a', order: 1, state: 'done', noteStatus: 'PENDING_REVIEW' }),
          item({ noteId: 'b', order: 2, state: 'done', noteStatus: 'PUBLISHED' }),
          item({ noteId: 'd', order: 4, state: 'cancelled' }),
          item({ noteId: 'e', order: 5, state: 'waiting' }),
        ],
      }),
    );
    expect(result.map((entry) => [entry.id, entry.state])).toEqual([
      ['a', 'review'],
      ['b', 'sent'],
      ['c', 'failed'],
      ['e', 'waiting'],
    ]);
    expect(result[2]?.error).toEqual({ code: 'ATTACHMENT_TOO_LARGE', fileName: 'holiday.png' });
  });

  it('reads progress for the note being sent', () => {
    const progress = {
      s: { noteId: 's', title: 'x', status: 'PUBLISHING', progress: 42.4, batchId: 'b1', at: '' } as NoteProgressEvent,
    };
    const [first] = batchToDeskItems(batch({ items: [item({ noteId: 's', state: 'sending' })] }), progress);
    expect(first?.progress).toBe(42);
  });
});

describe('shouldShowDesk', () => {
  const now = new Date('2026-12-11T10:10:00.000Z').getTime();

  it('shows a running batch', () => {
    expect(shouldShowDesk(batch(), null, now)).toBe(true);
  });

  it('hides a batch dismissed while it ran, even once it finishes', () => {
    const dismissal = { batchId: 'b1', running: true, finishedAt: null };
    expect(shouldShowDesk(batch(), dismissal, now)).toBe(false);
    expect(shouldShowDesk(batch({ running: false, finishedAt: '2026-12-11T10:05:00.000Z' }), dismissal, now)).toBe(false);
  });

  it('brings a finished, dismissed batch back when a retry starts it again', () => {
    const dismissal = { batchId: 'b1', running: false, finishedAt: '2026-12-11T10:05:00.000Z' };
    expect(shouldShowDesk(batch({ running: false, finishedAt: dismissal.finishedAt }), dismissal, now)).toBe(false);
    expect(shouldShowDesk(batch({ running: true }), dismissal, now)).toBe(true);
  });

  it('lets an old finished batch rest', () => {
    expect(shouldShowDesk(batch({ running: false, finishedAt: '2026-12-11T08:00:00.000Z' }), null, now)).toBe(false);
    expect(shouldShowDesk(batch({ running: false, finishedAt: '2026-12-11T10:00:00.000Z' }), null, now)).toBe(true);
  });

  it('shows a new batch after an old one was dismissed', () => {
    expect(shouldShowDesk(batch({ batchId: 'b2' }), { batchId: 'b1', running: true, finishedAt: null }, now)).toBe(true);
  });
});
