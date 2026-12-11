import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import {
  QUEUE_SNAPSHOT_MAX_SLOTS,
  type BatchItemState,
  type ErrorCode,
  type NoteStatus,
  type QueueBatchDto,
  type QueueBatchItemDto,
  type QueueRowDto,
  type QueueSlotDto,
  type QueueSnapshotDto,
} from '@emni/shared';
import type { DatabaseService } from '../../database/database.module';
import { noteAttachments, notes, publishJobs } from '../../database/schema';

export const ACTIVE_QUEUE_STATUSES: NoteStatus[] = ['QUEUED', 'PUBLISHING'];

type Db = DatabaseService['db'];

export const attachmentCountColumn = sql<number>`(select count(*)::int from ${noteAttachments} where ${noteAttachments.noteId} = ${notes.id})`;

const inBatchColumn = sql<boolean>`exists (select 1 from ${publishJobs} where ${publishJobs.noteId} = ${notes.id} and ${publishJobs.batchId} is not null and ${publishJobs.finishedAt} is null)`;

/**
 * Every waiting and sending note of one author in queue order: sending notes first,
 * then waiting notes by queue position. `position` is the 1 based rank.
 */
export async function loadQueueRows(db: Db, authorId: string): Promise<QueueRowDto[]> {
  const rows = await db
    .select({
      noteId: notes.id,
      title: notes.title,
      category: notes.category,
      status: notes.status,
      queuePosition: notes.queuePosition,
      updatedAt: notes.updatedAt,
      lastErrorCode: notes.lastErrorCode,
      attachmentCount: attachmentCountColumn,
      inBatch: inBatchColumn,
    })
    .from(notes)
    .where(and(eq(notes.authorId, authorId), inArray(notes.status, ACTIVE_QUEUE_STATUSES)))
    .orderBy(
      sql`case when ${notes.status} = 'PUBLISHING' then 0 else 1 end`,
      sql`${notes.queuePosition} asc nulls last`,
      asc(notes.updatedAt),
      asc(notes.id),
    );

  return rows.map((row, index) => ({
    noteId: row.noteId,
    title: row.title,
    category: row.category,
    status: row.status as 'QUEUED' | 'PUBLISHING',
    position: index + 1,
    inBatch: Boolean(row.inBatch),
    attachmentCount: Number(row.attachmentCount),
    lastErrorCode: (row.lastErrorCode as ErrorCode | null) ?? null,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function loadQueueSnapshot(db: Db, authorId: string): Promise<QueueSnapshotDto> {
  const rows = await loadQueueRows(db, authorId);
  const slots: QueueSlotDto[] = rows.slice(0, QUEUE_SNAPSHOT_MAX_SLOTS).map((row) => ({
    position: row.position,
    noteId: row.noteId,
    title: row.title,
    status: row.status,
    category: row.category,
  }));
  const batch = await loadBatch(db, authorId);
  return {
    slots,
    used: rows.length,
    waiting: rows.filter((row) => row.status === 'QUEUED').length,
    sending: rows.filter((row) => row.status === 'PUBLISHING').length,
    capacity: slots.length,
    batch,
  };
}

function itemState(run: {
  status: string;
  dispatchedAt: Date | null;
  finishedAt: Date | null;
}): BatchItemState {
  if (run.finishedAt) {
    if (run.status === 'COMPLETED') return 'done';
    if (run.status === 'FAILED') return 'failed';
    return 'cancelled';
  }
  return run.dispatchedAt ? 'sending' : 'waiting';
}

const STATE_ORDER: Record<BatchItemState, number> = {
  done: 0,
  failed: 0,
  cancelled: 0,
  sending: 1,
  waiting: 2,
};

/** The author's latest Post all batch, or null when there never was one. */
export async function loadBatch(db: Db, authorId: string): Promise<QueueBatchDto | null> {
  const [latest] = await db
    .select({ batchId: publishJobs.batchId })
    .from(publishJobs)
    .innerJoin(notes, eq(notes.id, publishJobs.noteId))
    .where(and(eq(notes.authorId, authorId), isNotNull(publishJobs.batchId)))
    .orderBy(desc(publishJobs.createdAt))
    .limit(1);
  if (!latest?.batchId) return null;

  const runs = await db
    .select({
      noteId: publishJobs.noteId,
      title: notes.title,
      noteStatus: notes.status,
      queuePosition: notes.queuePosition,
      status: publishJobs.status,
      errorCode: publishJobs.errorCode,
      attachmentName: publishJobs.attachmentName,
      attempts: publishJobs.attempts,
      createdAt: publishJobs.createdAt,
      dispatchedAt: publishJobs.dispatchedAt,
      startedAt: publishJobs.startedAt,
      finishedAt: publishJobs.finishedAt,
    })
    .from(publishJobs)
    .innerJoin(notes, eq(notes.id, publishJobs.noteId))
    .where(eq(publishJobs.batchId, latest.batchId))
    .orderBy(asc(publishJobs.createdAt));

  const sorted = runs
    .map((run) => ({ run, state: itemState(run) }))
    .sort((left, right) => {
      const byState = STATE_ORDER[left.state] - STATE_ORDER[right.state];
      if (byState !== 0) return byState;
      if (left.state === 'waiting') {
        return (left.run.queuePosition ?? Number.MAX_SAFE_INTEGER) - (right.run.queuePosition ?? Number.MAX_SAFE_INTEGER);
      }
      const a = (left.run.startedAt ?? left.run.finishedAt ?? left.run.createdAt).getTime();
      const b = (right.run.startedAt ?? right.run.finishedAt ?? right.run.createdAt).getTime();
      return a - b;
    });

  const items: QueueBatchItemDto[] = sorted.map(({ run, state }, index) => ({
    noteId: run.noteId,
    title: run.title,
    order: index + 1,
    state,
    noteStatus: run.noteStatus,
    errorCode: (run.errorCode as ErrorCode | null) ?? null,
    attachmentName: run.attachmentName ?? null,
    attempts: run.attempts,
  }));

  const count = (state: BatchItemState) => items.filter((item) => item.state === state).length;
  const running = items.some((item) => item.state === 'waiting' || item.state === 'sending');
  const startedAt = runs.reduce<Date | null>(
    (min, run) => (min === null || run.createdAt < min ? run.createdAt : min),
    null,
  );
  const finishedAt = running
    ? null
    : runs.reduce<Date | null>(
        (max, run) => (run.finishedAt && (max === null || run.finishedAt > max) ? run.finishedAt : max),
        null,
      );

  return {
    batchId: latest.batchId,
    running,
    total: items.length,
    done: count('done'),
    failed: count('failed'),
    waiting: count('waiting'),
    sending: count('sending'),
    startedAt: (startedAt ?? new Date()).toISOString(),
    finishedAt: finishedAt ? finishedAt.toISOString() : null,
    items,
  };
}

/** Unfinished runs that belong to a Post all batch, for one author. */
export function unfinishedBatchRunsWhere(authorId: string) {
  return and(
    eq(notes.authorId, authorId),
    isNotNull(publishJobs.batchId),
    isNull(publishJobs.finishedAt),
  );
}
