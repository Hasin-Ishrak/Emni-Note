import { describe, expect, it } from 'vitest';
import { COPY_FORBIDDEN_PATTERN, NOTE_STATUSES } from '@emni/shared';
import {
  UNTITLED,
  autosaveTitle,
  deriveSteps,
  imagesGate,
  leaveCopy,
  postGate,
  savedLabel,
  sentReason,
  shouldAutosave,
  titleProblem,
  updateGate,
  type ComposerFacts,
} from './composer-state';

const base: ComposerFacts = {
  status: null,
  title: '',
  hasBody: false,
  dirty: false,
  saving: false,
  posting: false,
  savedImages: 0,
  stagedImages: 0,
  uploading: false,
};

const facts = (patch: Partial<ComposerFacts>): ComposerFacts => ({ ...base, ...patch });
const states = (value: ComposerFacts) => deriveSteps(value).map((step) => step.state);
const ready = facts({ title: 'Hello', hasBody: true, dirty: true });

describe('imagesGate', () => {
  it('is open from the very start, before anything is saved', () => {
    expect(imagesGate(base).enabled).toBe(true);
  });

  it('stays open for drafts and notes that did not send only', () => {
    expect(imagesGate({ status: 'DRAFT' }).enabled).toBe(true);
    expect(imagesGate({ status: 'FAILED' }).enabled).toBe(true);
    for (const status of ['PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'QUEUED'] as const) {
      expect(imagesGate({ status }).enabled).toBe(false);
    }
  });
});

describe('postGate', () => {
  it('stays faded until there is a title and a few words', () => {
    expect(postGate(base).enabled).toBe(false);
    expect(postGate(facts({ title: 'Hello' })).enabled).toBe(false);
    expect(postGate(facts({ hasBody: true })).enabled).toBe(false);
    expect(postGate(facts({ title: 'Hi', hasBody: true })).reason).toMatch(/at least 3/);
  });

  it('needs no save and no photo step first', () => {
    expect(postGate(ready).enabled).toBe(true);
    expect(postGate({ ...ready, stagedImages: 2 }).enabled).toBe(true);
  });

  it('waits while posting or uploading', () => {
    expect(postGate({ ...ready, posting: true }).enabled).toBe(false);
    expect(postGate({ ...ready, uploading: true }).enabled).toBe(false);
  });

  it('is shut once the note has left the desk', () => {
    for (const status of NOTE_STATUSES) {
      const gate = postGate({ ...ready, status });
      expect(gate.enabled, status).toBe(status === 'DRAFT' || status === 'FAILED');
    }
  });
});

describe('updateGate', () => {
  it('lights up only for valid, changed text', () => {
    const pending = facts({ status: 'PENDING_REVIEW', title: 'Hello', hasBody: true });
    expect(updateGate(pending).enabled).toBe(false);
    expect(updateGate({ ...pending, dirty: true }).enabled).toBe(true);
    expect(updateGate({ ...pending, dirty: true, saving: true }).enabled).toBe(false);
  });
});

describe('autosave', () => {
  it('saves drafts quietly once the title and words are in place', () => {
    expect(shouldAutosave(base)).toBe(false);
    expect(shouldAutosave(facts({ dirty: true, title: 'H' }))).toBe(false);
    expect(shouldAutosave(facts({ dirty: true, title: 'Hello' }))).toBe(false);
    expect(shouldAutosave(facts({ dirty: true, hasBody: true }))).toBe(false);
    expect(shouldAutosave(facts({ dirty: false, title: 'Hello', hasBody: true }))).toBe(false);
    expect(shouldAutosave(facts({ dirty: true, title: 'Hello', hasBody: true }))).toBe(true);
  });

  it('never autosaves a note that has been posted', () => {
    for (const status of ['PENDING_REVIEW', 'QUEUED'] as const) {
      expect(shouldAutosave(facts({ status, dirty: true, title: 'Hello', hasBody: true }))).toBe(
        false,
      );
    }
  });

  it('uses a placeholder title until the real one is long enough', () => {
    expect(autosaveTitle('')).toBe(UNTITLED);
    expect(autosaveTitle(' Hi ')).toBe(UNTITLED);
    expect(autosaveTitle('  Morning walk ')).toBe('Morning walk');
  });
});

describe('deriveSteps', () => {
  it('starts on Write with Images optional', () => {
    expect(states(base)).toEqual(['current', 'optional', 'upcoming']);
  });

  it('is ready to post once the text is valid', () => {
    expect(states(ready)).toEqual(['complete', 'optional', 'current']);
    expect(states({ ...ready, stagedImages: 2 })).toEqual(['complete', 'complete', 'current']);
  });

  it('shows a note waiting for review as posted', () => {
    const steps = deriveSteps(facts({ status: 'PENDING_REVIEW', title: 'Hello', hasBody: true }));
    expect(steps[2]).toMatchObject({ state: 'complete', hint: 'Waiting for review' });
  });

  it('shows a note in the queue as complete in the waiting room', () => {
    const steps = deriveSteps(facts({ status: 'QUEUED', title: 'Hello', hasBody: true }));
    expect(steps[2]).toMatchObject({ state: 'complete', hint: 'In the waiting room' });
  });
});

describe('copy', () => {
  it('keeps every line free of underscores and dashes', () => {
    const lines: string[] = [
      leaveCopy({ staged: 1 }),
      leaveCopy({ staged: 2 }),
      UNTITLED,
      ...NOTE_STATUSES.map(sentReason),
      titleProblem('') ?? '',
      titleProblem('a') ?? '',
      titleProblem('a'.repeat(201)) ?? '',
    ];
    const samples: ComposerFacts[] = [
      base,
      ready,
      { ...ready, uploading: true },
      { ...ready, posting: true },
      facts({ status: 'PENDING_REVIEW', title: 'Hello', hasBody: true }),
      facts({ status: 'FAILED', title: 'Hello', hasBody: true, savedImages: 1 }),
    ];
    for (const sample of samples) {
      lines.push(postGate(sample).reason ?? '', updateGate(sample).reason ?? '');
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
