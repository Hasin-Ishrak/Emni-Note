import { describe, expect, it } from 'vitest';
import {
  QueueMoveError,
  applyQueueMove,
  canRequeueRun,
  isChainStalled,
  isStuckPublishJob,
  pickNextRun,
  type DripRun,
} from './drip';

const order = ['a', 'b', 'c', 'd'];

describe('applyQueueMove', () => {
  it('moves to the top and the bottom', () => {
    expect(applyQueueMove(order, 'c', { to: 'top' })).toEqual(['c', 'a', 'b', 'd']);
    expect(applyQueueMove(order, 'b', { to: 'bottom' })).toEqual(['a', 'c', 'd', 'b']);
  });

  it('moves one step up and down, and stops at the ends', () => {
    expect(applyQueueMove(order, 'c', { to: 'up' })).toEqual(['a', 'c', 'b', 'd']);
    expect(applyQueueMove(order, 'b', { to: 'down' })).toEqual(['a', 'c', 'b', 'd']);
    expect(applyQueueMove(order, 'a', { to: 'up' })).toEqual(order);
    expect(applyQueueMove(order, 'd', { to: 'down' })).toEqual(order);
  });

  it('places a note before another one, or last when the target is null', () => {
    expect(applyQueueMove(order, 'd', { beforeNoteId: 'b' })).toEqual(['a', 'd', 'b', 'c']);
    expect(applyQueueMove(order, 'a', { beforeNoteId: 'd' })).toEqual(['b', 'c', 'a', 'd']);
    expect(applyQueueMove(order, 'a', { beforeNoteId: null })).toEqual(['b', 'c', 'd', 'a']);
    expect(applyQueueMove(order, 'b', { beforeNoteId: 'b' })).toEqual(order);
  });

  it('keeps every id exactly once', () => {
    const moved = applyQueueMove(order, 'b', { beforeNoteId: 'd' });
    expect([...moved].sort()).toEqual([...order].sort());
  });

  it('refuses notes that are not waiting', () => {
    expect(() => applyQueueMove(order, 'x', { to: 'top' })).toThrow(QueueMoveError);
    expect(() => applyQueueMove(order, 'a', { beforeNoteId: 'x' })).toThrow(QueueMoveError);
  });
});

function run(partial: Partial<DripRun> & { runId: string }): DripRun {
  return {
    noteId: `note-${partial.runId}`,
    position: null,
    createdAt: new Date('2026-12-11T10:00:00Z'),
    dispatchedAt: null,
    ...partial,
  };
}

describe('pickNextRun', () => {
  it('is idle without runs', () => {
    expect(pickNextRun([])).toEqual({ action: 'idle' });
  });

  it('waits while a run is with the worker, so notes go strictly one by one', () => {
    const decision = pickNextRun([
      run({ runId: '1', position: 1 }),
      run({ runId: '2', position: 2, dispatchedAt: new Date() }),
    ]);
    expect(decision).toEqual({ action: 'busy', runId: '2', noteId: 'note-2' });
  });

  it('dispatches the lowest queue position first', () => {
    const decision = pickNextRun([
      run({ runId: '1', position: 3 }),
      run({ runId: '2', position: 1 }),
      run({ runId: '3', position: 2 }),
    ]);
    expect(decision).toEqual({ action: 'dispatch', runId: '2', noteId: 'note-2' });
  });

  it('sorts missing positions last and breaks ties by age', () => {
    const decision = pickNextRun([
      run({ runId: '1', position: null, createdAt: new Date('2026-12-11T09:00:00Z') }),
      run({ runId: '2', position: 4, createdAt: new Date('2026-12-11T11:00:00Z') }),
      run({ runId: '3', position: 4, createdAt: new Date('2026-12-11T10:00:00Z') }),
    ]);
    expect(decision).toEqual({ action: 'dispatch', runId: '3', noteId: 'note-3' });
  });

  it('follows a reorder made while the batch runs', () => {
    const runs = [run({ runId: 'a', position: 1 }), run({ runId: 'b', position: 2 })];
    expect(pickNextRun(runs)).toMatchObject({ runId: 'a' });
    runs[0]!.position = 3;
    expect(pickNextRun(runs)).toMatchObject({ runId: 'b' });
  });
});

describe('isChainStalled', () => {
  it('flags waiting runs with nothing dispatched', () => {
    expect(isChainStalled({ waitingRuns: 2, dispatchedRun: false, dispatchedJobState: null })).toBe(true);
    expect(isChainStalled({ waitingRuns: 0, dispatchedRun: false, dispatchedJobState: null })).toBe(false);
  });

  it('flags a dispatched run whose BullMQ job is gone', () => {
    expect(isChainStalled({ waitingRuns: 1, dispatchedRun: true, dispatchedJobState: null })).toBe(true);
    expect(isChainStalled({ waitingRuns: 1, dispatchedRun: true, dispatchedJobState: 'failed' })).toBe(true);
    expect(isChainStalled({ waitingRuns: 1, dispatchedRun: true, dispatchedJobState: 'completed' })).toBe(true);
  });

  it('leaves live jobs alone', () => {
    for (const state of ['waiting', 'active', 'delayed', 'prioritized']) {
      expect(isChainStalled({ waitingRuns: 3, dispatchedRun: true, dispatchedJobState: state })).toBe(false);
    }
  });
});

describe('canRequeueRun', () => {
  it('requeues only an unfinished run of a note still in the queue', () => {
    expect(canRequeueRun({ noteStatus: 'PUBLISHING', runFound: true, runFinishedAt: null })).toBe(true);
    expect(canRequeueRun({ noteStatus: 'QUEUED', runFound: true, runFinishedAt: null })).toBe(true);
  });

  it('never turns a just published or removed note back into QUEUED', () => {
    for (const noteStatus of ['PUBLISHED', 'PENDING_REVIEW', 'FAILED', 'DRAFT', null]) {
      expect(canRequeueRun({ noteStatus, runFound: true, runFinishedAt: null })).toBe(false);
    }
    expect(canRequeueRun({ noteStatus: 'PUBLISHING', runFound: true, runFinishedAt: new Date() })).toBe(false);
    expect(canRequeueRun({ noteStatus: 'PUBLISHING', runFound: false, runFinishedAt: null })).toBe(false);
  });
});

describe('isStuckPublishJob', () => {
  it('leaves jobs waiting behind the limiter or between retries alone', () => {
    for (const state of ['waiting', 'prioritized', 'delayed', 'waiting-children']) {
      expect(isStuckPublishJob(state)).toBe(false);
    }
  });

  it('flags missing, failed, completed, and long running active jobs', () => {
    for (const state of [null, 'failed', 'completed', 'unknown', 'active']) {
      expect(isStuckPublishJob(state)).toBe(true);
    }
  });
});
