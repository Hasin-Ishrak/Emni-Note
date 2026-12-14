import { describe, expect, it } from 'vitest';
import { NOTE_STATUSES } from '@emni/shared';
import { canJoinQueue } from './queue.rules';

describe('canJoinQueue', () => {
  it('lets drafts and failed sends into the waiting room', () => {
    expect(canJoinQueue('DRAFT')).toBe(true);
    expect(canJoinQueue('FAILED')).toBe(true);
  });

  it('keeps declined, waiting, sending, pending and live notes out', () => {
    for (const status of ['REJECTED', 'QUEUED', 'PUBLISHING', 'PENDING_REVIEW', 'PUBLISHED'] as const) {
      expect(canJoinQueue(status)).toBe(false);
    }
    expect(NOTE_STATUSES.filter(canJoinQueue)).toEqual(['DRAFT', 'FAILED']);
  });
});
