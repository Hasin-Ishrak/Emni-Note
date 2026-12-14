import { describe, expect, it } from 'vitest';
import { COPY_FORBIDDEN_PATTERN, NOTE_STATUSES } from '@emni/shared';
import {
  deriveSteps,
  imagesGate,
  leaveCopy,
  saveGate,
  savedLabel,
  sendGate,
  sentReason,
  titleProblem,
  type ComposerFacts,
} from './composer-state';

const base: ComposerFacts = {
  hasId: false,
  status: null,
  title: '',
  hasBody: false,
  dirty: false,
  saving: false,
  savedImages: 0,
  stagedImages: 0,
  uploading: false,
};

const facts = (patch: Partial<ComposerFacts>): ComposerFacts => ({ ...base, ...patch });
const states = (value: ComposerFacts) => deriveSteps(value).map((step) => step.state);

describe('saveGate', () => {
  it('stays faded until the title and body are valid', () => {
    expect(saveGate(facts({ title: 'Hi', hasBody: true, dirty: true })).enabled).toBe(false);
    expect(saveGate(facts({ title: 'Hello', hasBody: false, dirty: true })).enabled).toBe(false);
  });

  it('stays faded when nothing changed', () => {
    const gate = saveGate(facts({ hasId: true, title: 'Hello', hasBody: true, dirty: false }));
    expect(gate).toEqual({ enabled: false, reason: 'Everything is saved.' });
  });

  it('lights up for valid, changed text', () => {
    expect(saveGate(facts({ title: 'Hello', hasBody: true, dirty: true }))).toEqual({
      enabled: true,
      reason: null,
    });
  });

  it('ignores spaces around the title', () => {
    expect(titleProblem('  ab  ')).not.toBeNull();
    expect(titleProblem('  abc  ')).toBeNull();
  });
});

describe('imagesGate', () => {
  it('is locked until the first save', () => {
    expect(imagesGate({ hasId: false, status: null })).toEqual({
      enabled: false,
      reason: 'Save your draft first, then add images.',
    });
  });

  it('opens for drafts and notes that did not send only', () => {
    expect(imagesGate({ hasId: true, status: 'DRAFT' }).enabled).toBe(true);
    expect(imagesGate({ hasId: true, status: 'FAILED' }).enabled).toBe(true);
    expect(imagesGate({ hasId: true, status: 'PENDING_REVIEW' }).enabled).toBe(false);
    expect(imagesGate({ hasId: true, status: 'REJECTED' }).enabled).toBe(false);
  });
});

describe('sendGate', () => {
  const ready = facts({ hasId: true, status: 'DRAFT', title: 'Hello', hasBody: true });

  it('opens for a saved, clean draft', () => {
    expect(sendGate(ready).enabled).toBe(true);
  });

  it('explains each thing that blocks it', () => {
    expect(sendGate({ ...ready, hasId: false }).reason).toBe('Save your draft first.');
    expect(sendGate({ ...ready, dirty: true }).reason).toBe('Save your latest changes first.');
    expect(sendGate({ ...ready, stagedImages: 1 }).reason).toBe(
      'Save or remove the photos you added first.',
    );
    expect(sendGate({ ...ready, stagedImages: 1, uploading: true }).reason).toBe(
      'Wait for your photos to finish saving.',
    );
    expect(sendGate({ ...ready, status: 'PENDING_REVIEW' }).reason).toBe(
      'Already sent. It is waiting for a moderator.',
    );
  });

  it('lets only drafts and failed notes join the waiting room', () => {
    for (const status of NOTE_STATUSES) {
      const enabled = sendGate({ ...ready, status }).enabled;
      expect(enabled, status).toBe(status === 'DRAFT' || status === 'FAILED');
    }
  });
});

describe('deriveSteps', () => {
  it('starts on Write with Images and Send ahead', () => {
    expect(states(base)).toEqual(['current', 'upcoming', 'upcoming']);
  });

  it('ticks Write after the first save and leaves Images optional', () => {
    const saved = facts({ hasId: true, status: 'DRAFT', title: 'Hello', hasBody: true });
    expect(states(saved)).toEqual(['complete', 'optional', 'current']);
  });

  it('asks for the photos to be saved before Send', () => {
    const staged = facts({
      hasId: true,
      status: 'DRAFT',
      title: 'Hello',
      hasBody: true,
      stagedImages: 2,
    });
    expect(states(staged)).toEqual(['complete', 'current', 'upcoming']);
  });

  it('ticks Images once photos are saved', () => {
    const withPhotos = facts({
      hasId: true,
      status: 'DRAFT',
      title: 'Hello',
      hasBody: true,
      savedImages: 2,
    });
    const steps = deriveSteps(withPhotos);
    expect(steps.map((step) => step.state)).toEqual(['complete', 'complete', 'current']);
    expect(steps[1]?.hint).toBe('2 photos saved');
  });

  it('shows a note waiting for review as sent', () => {
    const pending = facts({ hasId: true, status: 'PENDING_REVIEW', title: 'Hello', hasBody: true });
    const steps = deriveSteps(pending);
    expect(steps[2]).toMatchObject({ state: 'complete', hint: 'Waiting for review' });
  });

  it('goes back to Write when the text changes again', () => {
    const edited = facts({
      hasId: true,
      status: 'DRAFT',
      title: 'Hello',
      hasBody: true,
      dirty: true,
    });
    expect(states(edited)).toEqual(['current', 'optional', 'upcoming']);
  });
});

describe('copy', () => {
  it('keeps every line free of underscores and dashes', () => {
    const lines: string[] = [
      leaveCopy({ dirty: true, staged: 0 }),
      leaveCopy({ dirty: false, staged: 1 }),
      leaveCopy({ dirty: false, staged: 2 }),
      leaveCopy({ dirty: true, staged: 2 }),
      ...NOTE_STATUSES.map(sentReason),
      titleProblem('') ?? '',
      titleProblem('a') ?? '',
      titleProblem('a'.repeat(201)) ?? '',
    ];
    const samples: ComposerFacts[] = [
      base,
      facts({ hasId: true, status: 'DRAFT', title: 'Hello', hasBody: true }),
      facts({ hasId: true, status: 'DRAFT', title: 'Hello', hasBody: true, stagedImages: 1 }),
      facts({ hasId: true, status: 'DRAFT', title: 'Hello', hasBody: true, uploading: true }),
      facts({ hasId: true, status: 'PENDING_REVIEW', title: 'Hello', hasBody: true }),
      facts({ hasId: true, status: 'FAILED', title: 'Hello', hasBody: true, savedImages: 1 }),
    ];
    for (const sample of samples) {
      lines.push(saveGate(sample).reason ?? '', sendGate(sample).reason ?? '');
      lines.push(imagesGate(sample).reason ?? '');
      for (const step of deriveSteps(sample)) lines.push(step.label, step.hint);
    }
    for (const line of lines) expect(line).not.toMatch(COPY_FORBIDDEN_PATTERN);
  });
});

describe('savedLabel', () => {
  const now = new Date('2026-12-11T15:00:00').getTime();

  it('reads like a person would say it', () => {
    expect(savedLabel(now - 10_000, now)).toBe('Saved just now');
    expect(savedLabel(now - 2 * 60_000, now)).toBe('Saved 2 min ago');
    expect(savedLabel(new Date('2026-12-11T09:05:00'), now)).toBe('Saved at 09:05');
    expect(savedLabel(new Date('2026-12-01T09:05:00'), now)).toBe('Saved 1 Dec 2026');
  });
});
