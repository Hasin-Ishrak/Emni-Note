import { describe, expect, it } from 'vitest';
import { COPY_FORBIDDEN_PATTERN } from '@emni/shared';
import {
  canConfirmChoice,
  fullMessage,
  keptFirstMessage,
  limitDialogCopy,
  planPick,
  resolveChoice,
  slotsLeft,
  toggleChoice,
} from './image-limit';

const picks = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ localId: `p${index + 1}` }));

describe('slotsLeft', () => {
  it('counts saved and staged photos against the limit', () => {
    expect(slotsLeft({ saved: 0, staged: 0, max: 3 })).toBe(3);
    expect(slotsLeft({ saved: 1, staged: 1, max: 3 })).toBe(1);
    expect(slotsLeft({ saved: 3, staged: 0, max: 3 })).toBe(0);
  });

  it('never goes below zero', () => {
    expect(slotsLeft({ saved: 2, staged: 4, max: 3 })).toBe(0);
  });
});

describe('planPick', () => {
  it('stages everything when it fits', () => {
    const plan = planPick(picks(2), { saved: 1, staged: 0, max: 3 });
    expect(plan).toEqual({ kind: 'fits', keep: picks(2) });
  });

  it('refuses when the note is already full', () => {
    const plan = planPick(picks(1), { saved: 2, staged: 1, max: 3 });
    expect(plan.kind).toBe('full');
  });

  it('asks to choose when the pick goes over the limit', () => {
    const plan = planPick(picks(5), { saved: 1, staged: 0, max: 3 });
    expect(plan).toEqual({ kind: 'choose', slots: 2, picked: picks(5) });
  });

  it('treats an empty pick as a no op', () => {
    expect(planPick([], { saved: 3, staged: 0, max: 3 })).toEqual({ kind: 'fits', keep: [] });
  });
});

describe('resolveChoice', () => {
  it('keeps exactly the chosen photos, in pick order', () => {
    const { keep, drop } = resolveChoice(picks(5), ['p4', 'p2'], 2);
    expect(keep.map((item) => item.localId)).toEqual(['p2', 'p4']);
    expect(drop.map((item) => item.localId)).toEqual(['p1', 'p3', 'p5']);
  });

  it('keeps the first slots when the dialog is dismissed', () => {
    const { keep, drop } = resolveChoice(picks(4), null, 3);
    expect(keep.map((item) => item.localId)).toEqual(['p1', 'p2', 'p3']);
    expect(drop.map((item) => item.localId)).toEqual(['p4']);
  });

  it('treats an empty choice like a dismissal', () => {
    const { keep } = resolveChoice(picks(4), [], 2);
    expect(keep.map((item) => item.localId)).toEqual(['p1', 'p2']);
  });

  it('never keeps more than the slots, even if more were chosen', () => {
    const { keep, drop } = resolveChoice(picks(4), ['p1', 'p2', 'p3'], 2);
    expect(keep).toHaveLength(2);
    expect(drop).toHaveLength(2);
  });

  it('works out a full worked example: 1 saved, 1 staged, 4 picked, max 3', () => {
    const counts = { saved: 1, staged: 1, max: 3 };
    const plan = planPick(picks(4), counts);
    expect(plan.kind).toBe('choose');
    if (plan.kind !== 'choose') return;
    const { keep } = resolveChoice(plan.picked, ['p3'], plan.slots);
    expect(keep.map((item) => item.localId)).toEqual(['p3']);
  });
});

describe('toggleChoice and canConfirmChoice', () => {
  it('adds until the slots are full, then ignores more', () => {
    let chosen: string[] = [];
    chosen = toggleChoice(chosen, 'a', 2);
    chosen = toggleChoice(chosen, 'b', 2);
    chosen = toggleChoice(chosen, 'c', 2);
    expect(chosen).toEqual(['a', 'b']);
    chosen = toggleChoice(chosen, 'a', 2);
    expect(chosen).toEqual(['b']);
  });

  it('confirms only between 1 and the slots', () => {
    expect(canConfirmChoice(0, 2)).toBe(false);
    expect(canConfirmChoice(1, 2)).toBe(true);
    expect(canConfirmChoice(2, 2)).toBe(true);
    expect(canConfirmChoice(3, 2)).toBe(false);
  });
});

describe('copy', () => {
  it('reads naturally and keeps the copy rule', () => {
    const copy = limitDialogCopy(5, 2, 3);
    expect(copy.title).toBe('Choose up to 2 photos to keep');
    expect(copy.counter(2)).toBe('2 of 2 chosen');
    expect(copy.confirm(1)).toBe('Keep 1 photo');
    expect(keptFirstMessage(2)).toBe('Kept the first 2. The rest were let go.');
    const lines = [
      copy.title,
      copy.description,
      copy.counter(1),
      copy.confirm(0),
      copy.confirm(2),
      copy.fallback,
      limitDialogCopy(4, 1, 3).title,
      limitDialogCopy(4, 3, 3).description,
      limitDialogCopy(4, 1, 3).fallback,
      keptFirstMessage(1),
      keptFirstMessage(3),
      fullMessage(3),
    ];
    for (const line of lines) expect(line).not.toMatch(COPY_FORBIDDEN_PATTERN);
  });
});
