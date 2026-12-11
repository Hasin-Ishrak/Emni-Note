/**
 * Pure drip feed and queue order rules. The queue service feeds them rows from
 * Postgres; keeping them free of I/O makes the ordering easy to test.
 */

export type QueueMove =
  | { to: 'top' | 'bottom' | 'up' | 'down' }
  | { beforeNoteId: string | null };

export class QueueMoveError extends Error {
  constructor(readonly reason: 'NOT_IN_QUEUE' | 'TARGET_NOT_IN_QUEUE') {
    super(reason);
    this.name = 'QueueMoveError';
  }
}

/** Returns the new order of waiting note ids after moving one of them. */
export function applyQueueMove(order: readonly string[], noteId: string, move: QueueMove): string[] {
  const index = order.indexOf(noteId);
  if (index === -1) throw new QueueMoveError('NOT_IN_QUEUE');
  const rest = order.filter((id) => id !== noteId);

  if ('beforeNoteId' in move) {
    if (move.beforeNoteId === null) return [...rest, noteId];
    if (move.beforeNoteId === noteId) return [...order];
    const target = rest.indexOf(move.beforeNoteId);
    if (target === -1) throw new QueueMoveError('TARGET_NOT_IN_QUEUE');
    return [...rest.slice(0, target), noteId, ...rest.slice(target)];
  }

  switch (move.to) {
    case 'top':
      return [noteId, ...rest];
    case 'bottom':
      return [...rest, noteId];
    case 'up': {
      const at = Math.max(0, index - 1);
      return [...rest.slice(0, at), noteId, ...rest.slice(at)];
    }
    case 'down': {
      const at = Math.min(rest.length, index + 1);
      return [...rest.slice(0, at), noteId, ...rest.slice(at)];
    }
  }
}

/** An unfinished run of one author inside a Post all batch. */
export interface DripRun {
  runId: string;
  noteId: string;
  /** The note's queue position; null sorts last. */
  position: number | null;
  createdAt: Date;
  /** Set once the run was handed to BullMQ. */
  dispatchedAt: Date | null;
}

export type DripDecision =
  | { action: 'busy'; runId: string; noteId: string }
  | { action: 'idle' }
  | { action: 'dispatch'; runId: string; noteId: string };

/**
 * One by one per author: if a run is already with the worker the author is busy;
 * otherwise the waiting run with the lowest queue position goes next (ties: oldest run).
 */
export function pickNextRun(runs: readonly DripRun[]): DripDecision {
  const inFlight = runs.find((run) => run.dispatchedAt !== null);
  if (inFlight) return { action: 'busy', runId: inFlight.runId, noteId: inFlight.noteId };
  if (runs.length === 0) return { action: 'idle' };

  const next = [...runs].sort((left, right) => {
    const a = left.position ?? Number.MAX_SAFE_INTEGER;
    const b = right.position ?? Number.MAX_SAFE_INTEGER;
    if (a !== b) return a - b;
    return left.createdAt.getTime() - right.createdAt.getTime();
  })[0];
  return next ? { action: 'dispatch', runId: next.runId, noteId: next.noteId } : { action: 'idle' };
}

/**
 * Recovery check for one author. A chain is stalled when it still has waiting runs but
 * nothing live in BullMQ: either no run is dispatched, or the dispatched run's job is
 * gone (missing, completed, or failed) while the run never finished.
 */
export function isChainStalled(input: {
  waitingRuns: number;
  dispatchedRun: boolean;
  dispatchedJobState: string | null;
}): boolean {
  if (input.dispatchedRun) {
    return !LIVE_BULL_STATES.has(input.dispatchedJobState ?? 'missing');
  }
  return input.waitingRuns > 0;
}

/**
 * Recovery may put a run back to waiting only while its note is still in the queue
 * (QUEUED or PUBLISHING) and the run never finished. Read both under the author lock:
 * a worker that just published the note must not see it turned back into QUEUED.
 */
export function canRequeueRun(input: {
  noteStatus: string | null;
  runFound: boolean;
  runFinishedAt: Date | null;
}): boolean {
  if (input.noteStatus !== 'QUEUED' && input.noteStatus !== 'PUBLISHING') return false;
  return input.runFound && input.runFinishedAt === null;
}

/**
 * Stuck send check for a PUBLISHING note already past the publish timeout. Jobs that
 * are only waiting (behind the rate limiter, `waiting`/`prioritized`) or resting
 * between retries (`delayed`) are healthy and must be left alone. A missing, failed
 * or completed job while the run is open is stuck, and so is a job still `active`
 * this long after it started (far beyond the per job timeout).
 */
export function isStuckPublishJob(state: string | null): boolean {
  if (state === null) return true;
  if (state === 'active') return true;
  return !LIVE_BULL_STATES.has(state);
}

export const LIVE_BULL_STATES: ReadonlySet<string> = new Set([
  'waiting',
  'active',
  'delayed',
  'prioritized',
  'waiting-children',
]);
