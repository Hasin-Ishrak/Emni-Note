import { describe, expect, it } from 'vitest';
import { COPY_FORBIDDEN_PATTERN, NOTE_LOCK_REASONS } from '@emni/shared';
import {
  NOTE_IN_REVIEW_LINE,
  NOTE_POLISH_HINT,
  READ_ONLY_COPY,
  lockReasonDescription,
  lockReasonLabel,
} from './labels';

describe('lock reason labels', () => {
  it('names every lock reason without leaking the raw value', () => {
    for (const reason of NOTE_LOCK_REASONS) {
      const label = lockReasonLabel(reason);
      expect(label).not.toBe('');
      expect(label).not.toBe(reason);
      expect(label).not.toMatch(/[A-Z]{2,}/);
    }
  });

  it('explains every lock reason in one calm sentence', () => {
    for (const reason of NOTE_LOCK_REASONS) {
      const description = lockReasonDescription(reason);
      expect(description).toMatch(/^[A-Z].*\.$/);
      expect(description).not.toContain(reason);
    }
  });

  it('keeps underscores, hyphens and dashes out of every line', () => {
    const lines = [
      ...NOTE_LOCK_REASONS.map(lockReasonLabel),
      ...NOTE_LOCK_REASONS.map(lockReasonDescription),
      NOTE_IN_REVIEW_LINE,
      NOTE_POLISH_HINT,
      ...Object.values(READ_ONLY_COPY),
    ];
    for (const line of lines) expect(line).not.toMatch(COPY_FORBIDDEN_PATTERN);
  });

  it('says nothing for an editable note, and stays humane for an unknown reason', () => {
    expect(lockReasonLabel(null)).toBe('');
    expect(lockReasonDescription(undefined)).toBe('');
    expect(lockReasonLabel('SOME_NEW_REASON')).toBe('Some new reason');
    expect(lockReasonDescription('SOME_NEW_REASON')).not.toMatch(COPY_FORBIDDEN_PATTERN);
  });
});
