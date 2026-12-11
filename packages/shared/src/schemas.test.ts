import { describe, expect, it } from 'vitest';
import { listMyNotesQuerySchema, moveQueueItemSchema, registerAttachmentSchema } from './schemas';

describe('round 2 query and body schemas', () => {
  it('reads status and category lists from commas or repeated keys', () => {
    const parsed = listMyNotesQuerySchema.parse({ status: 'FAILED,DRAFT', category: ['DAILY'], hidden: 'false' });
    expect(parsed.status).toEqual(['FAILED', 'DRAFT']);
    expect(parsed.category).toEqual(['DAILY']);
    expect(parsed.hidden).toBe(false);
    expect(parsed.page).toBe(1);
    expect(() => listMyNotesQuerySchema.parse({ status: 'NOPE' })).toThrow();
  });

  it('accepts exactly one kind of queue move', () => {
    expect(moveQueueItemSchema.parse({ to: 'top' })).toEqual({ to: 'top' });
    expect(moveQueueItemSchema.parse({ beforeNoteId: null })).toEqual({ beforeNoteId: null });
    expect(() => moveQueueItemSchema.parse({ to: 'sideways' })).toThrow();
    expect(() => moveQueueItemSchema.parse({})).toThrow();
  });

  it('only registers uploads from emni/tmp', () => {
    expect(registerAttachmentSchema.parse({ publicId: 'emni/tmp/a_b-1' }).publicId).toBe('emni/tmp/a_b-1');
    expect(() => registerAttachmentSchema.parse({ publicId: 'emni/notes/x/a' })).toThrow();
    expect(registerAttachmentSchema.parse({ publicId: 'emni/tmp/sub/a.b' }).publicId).toBe('emni/tmp/sub/a.b');
    for (const publicId of [
      'emni/tmp/../notes/x/a',
      'emni/tmp/..',
      'emni/tmp/./a',
      'emni/tmp//a',
      'emni/tmp/a/',
      'emni/tmp/a/../../other',
    ]) {
      expect(() => registerAttachmentSchema.parse({ publicId }), publicId).toThrow();
    }
  });
});
