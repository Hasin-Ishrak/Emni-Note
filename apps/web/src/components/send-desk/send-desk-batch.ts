import type { NoteProgressEvent, QueueBatchDto } from '@emni/shared';
import type { SendDeskItem } from './send-desk-summary';

/** How long a finished batch stays on screen after a reload. */
export const FINISHED_DESK_TTL_MS = 30 * 60 * 1000;

/** What the writer dismissed, so the desk stays away until something new happens. */
export interface DeskDismissal {
  batchId: string;
  /** Whether the batch was still running when it was dismissed. */
  running: boolean;
  finishedAt: string | null;
}

/**
 * Maps the API batch to desk chips. Done notes become "review" or "sent" from the
 * final note status; failed ones carry the error code and the image that stopped
 * them; cancelled notes (taken out of the waiting room) are left out.
 */
export function batchToDeskItems(
  batch: QueueBatchDto,
  progress: Readonly<Record<string, NoteProgressEvent | undefined>> = {},
): SendDeskItem[] {
  return [...batch.items]
    .sort((a, b) => a.order - b.order)
    .filter((item) => item.state !== 'cancelled')
    .map((item): SendDeskItem => {
      const base = { id: item.noteId, title: item.title || 'Untitled note' };
      switch (item.state) {
        case 'sending': {
          const live = progress[item.noteId];
          const value =
            live && live.status === 'PUBLISHING' && (!live.batchId || live.batchId === batch.batchId)
              ? Math.max(0, Math.min(100, Math.round(live.progress)))
              : undefined;
          return { ...base, state: 'sending', ...(value !== undefined ? { progress: value } : {}) };
        }
        case 'done':
          return { ...base, state: item.noteStatus === 'PENDING_REVIEW' ? 'review' : 'sent' };
        case 'failed':
          return {
            ...base,
            state: 'failed',
            error: { code: item.errorCode ?? 'INTERNAL', fileName: item.attachmentName },
          };
        default:
          return { ...base, state: 'waiting' };
      }
    });
}

/**
 * Whether the desk should float on screen. A running batch always shows unless the
 * writer dismissed it while it ran. A finished batch shows for a while after it ends,
 * unless dismissed; a batch that starts running again after a finished dismissal
 * (a retry) comes back.
 */
export function shouldShowDesk(
  batch: QueueBatchDto,
  dismissal: DeskDismissal | null,
  now: number = Date.now(),
): boolean {
  if (dismissal && dismissal.batchId === batch.batchId) {
    if (dismissal.running) return false;
    if (!batch.running && batch.finishedAt === dismissal.finishedAt) return false;
  }
  if (batch.running) return true;
  if (!batch.finishedAt) return false;
  const finished = new Date(batch.finishedAt).getTime();
  if (Number.isNaN(finished)) return false;
  return now - finished < FINISHED_DESK_TTL_MS;
}
