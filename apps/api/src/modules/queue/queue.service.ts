import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import type { Logger } from 'pino';
import { and, asc, desc, eq, inArray, isNotNull, isNull, max, ne, notInArray, sql } from 'drizzle-orm';
import {
  JOB_ATTEMPTS,
  JOB_BACKOFF_MS,
  JOB_PUBLISH_NOTE,
  QUEUE_NAME,
  SSE_EVENTS,
  buildPageNumberInfo,
  pageOffset,
  type ListQueueQuery,
  type PagedResult,
  type PostAllResultDto,
  type QueueBatchDto,
  type QueueMoveResultDto,
  type QueueRowDto,
  type QueueSnapshotDto,
  type UserRole,
} from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { notes, publishJobs } from '../../database/schema';
import { AppError } from '../../common/errors';
import { LOGGER, shortId } from '../../common/logger';
import { EventBusPort } from '../../common/ports';
import { AuditService, type AuditActor } from '../audit/audit.service';
import { liveJobBelongsToOtherRun } from '../publishing/publish.rules';
import {
  LIVE_BULL_STATES,
  QueueMoveError,
  applyQueueMove,
  canRequeueRun,
  isChainStalled,
  pickNextRun,
  type DripDecision,
  type QueueMove,
} from './drip';
import {
  ACTIVE_QUEUE_STATUSES,
  loadBatch,
  loadQueueRows,
  loadQueueSnapshot,
  unfinishedBatchRunsWhere,
} from './queue-snapshot';
import { canJoinQueue } from './queue.rules';

export interface PublishJobData {
  noteId: string;
  /** publish_jobs row of this send. Missing on jobs enqueued by older builds. */
  runId?: string;
}

export interface QueueActor {
  id: string;
  role: UserRole;
}

type Tx = Parameters<Parameters<DatabaseService['db']['transaction']>[0]>[0];

@Injectable()
export class QueueService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly events: EventBusPort,
    @InjectQueue(QUEUE_NAME) private readonly queue: Queue<PublishJobData>,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  /* ------------------------------------------------------------------------ */
  /* Reads                                                                     */
  /* ------------------------------------------------------------------------ */

  /** Page based queue table, in queue order (sending first). */
  async listQueue(authorId: string, query: ListQueueQuery): Promise<PagedResult<QueueRowDto>> {
    let rows = await loadQueueRows(this.database.db, authorId);
    if (query.q) {
      const needle = query.q.toLowerCase();
      rows = rows.filter((row) => row.title.toLowerCase().includes(needle));
    }
    if (query.category?.length) {
      const wanted = new Set(query.category);
      rows = rows.filter((row) => wanted.has(row.category));
    }
    const offset = pageOffset(query.page, query.perPage);
    return {
      items: rows.slice(offset, offset + query.perPage),
      pageInfo: buildPageNumberInfo(query.page, query.perPage, rows.length),
    };
  }

  async getSnapshot(authorId: string): Promise<QueueSnapshotDto> {
    return loadQueueSnapshot(this.database.db, authorId);
  }

  async getBatch(authorId: string): Promise<QueueBatchDto | null> {
    return loadBatch(this.database.db, authorId);
  }

  /* ------------------------------------------------------------------------ */
  /* Queue membership and order                                               */
  /* ------------------------------------------------------------------------ */

  async addToQueue(
    noteId: string,
    actor: QueueActor,
  ): Promise<{ noteId: string; queuePosition: number; queue: QueueSnapshotDto }> {
    const result = await this.database.db.transaction(async (tx) => {
      await this.lockAuthor(tx, actor.id);

      const [note] = await tx.select().from(notes).where(eq(notes.id, noteId)).limit(1).for('update');
      if (!note) throw new AppError('NOT_FOUND');
      if (note.authorId !== actor.id) throw new AppError('NOTE_NOT_OWNED');
      if (!canJoinQueue(note.status)) throw new AppError('INVALID_TRANSITION');

      const position = (await this.maxPosition(tx, actor.id)) + 1;
      await tx
        .update(notes)
        .set({ status: 'QUEUED', queuePosition: position, updatedAt: new Date() })
        .where(eq(notes.id, note.id));

      return { noteId: note.id, queuePosition: position, title: note.title };
    });

    await this.safeAudit({
      actor,
      action: 'note.queued',
      messageCode: 'NOTE_QUEUED',
      message: 'Note added to the publishing queue',
      entityId: result.noteId,
      metadata: { queuePosition: result.queuePosition, title: result.title },
    });

    const queue = await this.broadcastQueue(actor.id);
    return { noteId: result.noteId, queuePosition: result.queuePosition, queue };
  }

  async removeFromQueue(
    noteId: string,
    actor: QueueActor,
  ): Promise<{ noteId: string; queue: QueueSnapshotDto }> {
    const removedRuns = await this.database.db.transaction(async (tx) => {
      await this.lockAuthor(tx, actor.id);

      const [note] = await tx.select().from(notes).where(eq(notes.id, noteId)).limit(1).for('update');
      if (!note) throw new AppError('NOT_FOUND');
      if (note.authorId !== actor.id) throw new AppError('NOTE_NOT_OWNED');
      if (note.status !== 'QUEUED') throw new AppError('INVALID_TRANSITION');

      await tx
        .update(notes)
        .set({ status: 'DRAFT', queuePosition: null, updatedAt: new Date() })
        .where(eq(notes.id, note.id));

      // A run that never started is just forgotten; the note leaves the batch.
      return tx
        .delete(publishJobs)
        .where(
          and(eq(publishJobs.noteId, noteId), isNull(publishJobs.finishedAt), isNull(publishJobs.startedAt)),
        )
        .returning({ id: publishJobs.id, dispatchedAt: publishJobs.dispatchedAt });
    });

    if (removedRuns.some((run) => run.dispatchedAt !== null)) {
      try {
        await this.removeNoteJob(noteId);
      } catch (error) {
        this.logger.warn(
          { event: 'queue.job.removed', noteId, removed: false, err: this.describe(error) },
          'Note dequeued in the database but its publish job could not be removed',
        );
      }
    }

    await this.safeAudit({
      actor,
      action: 'note.dequeued',
      messageCode: 'NOTE_DEQUEUED',
      message: 'Note removed from the publishing queue',
      entityId: noteId,
    });

    await this.kick(actor.id);
    const queue = await this.broadcastQueue(actor.id);
    if (removedRuns.length > 0) await this.broadcastBatch(actor.id);
    return { noteId, queue };
  }

  /**
   * Account ban: every waiting note of the author goes back to DRAFT and its runs that
   * never started are dropped, exactly like `removeFromQueue` one note at a time. A
   * note already PUBLISHING is left to finish; PENDING_REVIEW is not touched.
   * Returns the ids of the notes taken out of the waiting room.
   */
  async dequeueAllForAuthor(authorId: string): Promise<string[]> {
    const { noteIds, removedRuns } = await this.database.db.transaction(async (tx) => {
      await this.lockAuthor(tx, authorId);
      const waiting = await tx
        .update(notes)
        .set({ status: 'DRAFT', queuePosition: null, updatedAt: new Date() })
        .where(and(eq(notes.authorId, authorId), eq(notes.status, 'QUEUED')))
        .returning({ id: notes.id });
      const ids = waiting.map((row) => row.id);
      if (ids.length === 0) return { noteIds: ids, removedRuns: [] };
      const runs = await tx
        .delete(publishJobs)
        .where(
          and(inArray(publishJobs.noteId, ids), isNull(publishJobs.finishedAt), isNull(publishJobs.startedAt)),
        )
        .returning({ noteId: publishJobs.noteId, dispatchedAt: publishJobs.dispatchedAt });
      return { noteIds: ids, removedRuns: runs };
    });

    for (const run of removedRuns) {
      if (run.dispatchedAt === null) continue;
      try {
        await this.removeNoteJob(run.noteId);
      } catch (error) {
        this.logger.warn(
          { event: 'queue.job.removed', noteId: run.noteId, removed: false, err: this.describe(error) },
          'Note dequeued in the database but its publish job could not be removed',
        );
      }
    }

    if (noteIds.length > 0) {
      await this.kick(authorId);
      await this.broadcastQueue(authorId).catch(() => undefined);
      if (removedRuns.length > 0) await this.broadcastBatch(authorId);
    }
    return noteIds;
  }

  /** Single item move: top, bottom, one up, one down, or before another waiting note. */
  async move(noteId: string, move: QueueMove, actor: QueueActor): Promise<QueueMoveResultDto> {
    const result = await this.database.db.transaction(async (tx) => {
      await this.lockAuthor(tx, actor.id);

      const [note] = await tx
        .select({ authorId: notes.authorId, status: notes.status })
        .from(notes)
        .where(eq(notes.id, noteId))
        .limit(1);
      if (!note) throw new AppError('NOT_FOUND');
      if (note.authorId !== actor.id) throw new AppError('NOTE_NOT_OWNED');
      if (note.status !== 'QUEUED') throw new AppError('INVALID_TRANSITION');

      const order = await this.waitingOrder(tx, actor.id);
      let next: string[];
      try {
        next = applyQueueMove(order, noteId, move);
      } catch (error) {
        if (error instanceof QueueMoveError) {
          throw new AppError(
            error.reason === 'TARGET_NOT_IN_QUEUE' ? 'INVALID_TRANSITION' : 'NOT_FOUND',
            'beforeNoteId must be another waiting note of yours',
          );
        }
        throw error;
      }
      await this.writeOrder(tx, actor.id, next);
      return { position: next.indexOf(noteId) + 1, waiting: next.length };
    });

    await this.safeAudit({
      actor,
      action: 'queue.moved',
      messageCode: 'QUEUE_MOVED',
      message: 'A note moved in the queue',
      entityId: noteId,
      metadata: { move, position: result.position },
    });

    await this.broadcastQueue(actor.id);
    await this.broadcastBatch(actor.id);
    return { noteId, ...result };
  }

  /** @deprecated Whole list rewrite kept for older clients. */
  async reorder(noteIds: string[], actor: QueueActor): Promise<QueueSnapshotDto> {
    await this.database.db.transaction(async (tx) => {
      await this.lockAuthor(tx, actor.id);
      const order = await this.waitingOrder(tx, actor.id);
      const waiting = new Set(order);
      for (const id of noteIds) {
        if (waiting.has(id)) continue;
        const [anyNote] = await tx
          .select({ authorId: notes.authorId })
          .from(notes)
          .where(eq(notes.id, id))
          .limit(1);
        if (!anyNote) throw new AppError('NOT_FOUND');
        if (anyNote.authorId !== actor.id) throw new AppError('NOTE_NOT_OWNED');
        throw new AppError('INVALID_TRANSITION');
      }
      const requested = new Set(noteIds);
      await this.writeOrder(tx, actor.id, [...noteIds, ...order.filter((id) => !requested.has(id))]);
    });

    await this.safeAudit({
      actor,
      action: 'queue.reordered',
      messageCode: 'QUEUE_REORDERED',
      message: 'Queue positions rewritten',
      entityType: 'queue',
      entityId: actor.id,
      metadata: { noteIds },
    });

    await this.broadcastBatch(actor.id);
    return this.broadcastQueue(actor.id);
  }

  /* ------------------------------------------------------------------------ */
  /* Post all, drip feed                                                       */
  /* ------------------------------------------------------------------------ */

  /**
   * Marks every waiting note as part of the author's batch, then hands only the first
   * one to BullMQ. The worker hands over the next note when a job ends.
   */
  async postAll(actor: QueueActor): Promise<PostAllResultDto> {
    const result = await this.addRuns(actor, null);

    await this.safeAudit({
      actor,
      action: 'queue.post_all',
      messageCode: 'QUEUE_POSTED',
      message: 'Post all started; notes are sent one by one',
      entityType: 'queue',
      entityId: actor.id,
      metadata: { batchId: result.batchId, added: result.added, pending: result.pending },
    });

    await this.kick(actor.id);
    await this.broadcastQueue(actor.id);
    await this.broadcastBatch(actor.id);
    return { ...result, enqueued: result.added, skipped: 0 };
  }

  /**
   * Posts a single draft (or a note that did not send) right away: it joins the line
   * and gets its own run, so the worker sends it next without waiting for Send all.
   */
  async postNote(noteId: string, actor: QueueActor): Promise<PostAllResultDto> {
    const [note] = await this.database.db
      .select({ authorId: notes.authorId, status: notes.status })
      .from(notes)
      .where(eq(notes.id, noteId))
      .limit(1);
    if (!note) throw new AppError('NOT_FOUND');
    if (note.authorId !== actor.id) throw new AppError('NOTE_NOT_OWNED');
    if (note.status !== 'QUEUED' && !canJoinQueue(note.status)) {
      throw new AppError('INVALID_TRANSITION');
    }

    if (note.status !== 'QUEUED') await this.addToQueue(noteId, actor);
    const result = await this.addRuns(actor, [noteId]);

    await this.safeAudit({
      actor,
      action: 'note.posted',
      messageCode: 'NOTE_POSTED',
      message: 'A note was posted straight from the editor',
      entityId: noteId,
      metadata: { batchId: result.batchId },
    });

    await this.kick(actor.id);
    await this.broadcastQueue(actor.id);
    await this.broadcastBatch(actor.id);
    return { ...result, enqueued: result.added, skipped: 0 };
  }

  /** Sends a failed note again: back into the queue and into the running batch. */
  async retryNote(noteId: string, actor: QueueActor): Promise<PostAllResultDto> {
    const [note] = await this.database.db
      .select({ authorId: notes.authorId, status: notes.status })
      .from(notes)
      .where(eq(notes.id, noteId))
      .limit(1);
    if (!note) throw new AppError('NOT_FOUND');
    if (note.authorId !== actor.id) throw new AppError('NOTE_NOT_OWNED');
    if (note.status !== 'FAILED' && note.status !== 'QUEUED') throw new AppError('INVALID_TRANSITION');

    if (note.status === 'FAILED') await this.addToQueue(noteId, actor);
    const result = await this.addRuns(actor, [noteId]);

    await this.safeAudit({
      actor,
      action: 'note.retried',
      messageCode: 'NOTE_RETRIED',
      message: 'A failed note was sent again',
      entityId: noteId,
      metadata: { batchId: result.batchId },
    });

    await this.kick(actor.id);
    await this.broadcastQueue(actor.id);
    await this.broadcastBatch(actor.id);
    return { ...result, enqueued: result.added, skipped: 0 };
  }

  private async addRuns(
    actor: QueueActor,
    onlyNoteIds: string[] | null,
  ): Promise<{ batchId: string; added: number; pending: number }> {
    return this.database.db.transaction(async (tx) => {
      await this.lockAuthor(tx, actor.id);

      const conditions = [eq(notes.authorId, actor.id), eq(notes.status, 'QUEUED')];
      if (onlyNoteIds) conditions.push(inArray(notes.id, onlyNoteIds));
      const queued = await tx
        .select({ id: notes.id })
        .from(notes)
        .where(and(...conditions))
        .orderBy(sql`${notes.queuePosition} asc nulls last`, asc(notes.updatedAt))
        .for('update');

      if (queued.length === 0) {
        throw new AppError('CONFLICT', 'There are no queued notes to publish');
      }

      const unfinished = await tx
        .select({ noteId: publishJobs.noteId, batchId: publishJobs.batchId, createdAt: publishJobs.createdAt })
        .from(publishJobs)
        .innerJoin(notes, eq(notes.id, publishJobs.noteId))
        .where(unfinishedBatchRunsWhere(actor.id))
        .orderBy(desc(publishJobs.createdAt));

      // Join the running batch if there is one; otherwise start a new one.
      const batchId = unfinished[0]?.batchId ?? randomUUID();
      const already = new Set(unfinished.map((run) => run.noteId));

      let added = 0;
      for (const note of queued) {
        if (already.has(note.id)) continue;
        await tx.insert(publishJobs).values({
          noteId: note.id,
          bullJobId: note.id,
          batchId,
          status: 'PENDING',
          attempts: 0,
        });
        added += 1;
      }

      return { batchId, added, pending: already.size + added };
    });
  }

  /**
   * Hands the author's next waiting run to BullMQ unless one is already with the worker.
   * Safe to call any time and from anywhere: it is serialised per author by the
   * advisory lock, and the BullMQ job id (the note id) dedupes.
   */
  async kick(authorId: string): Promise<DripDecision> {
    let decision: DripDecision;
    // Log detail only: which batch the dispatched run belongs to and where it stood.
    let picked: { batchId: string | null; position: number | null; inBatch: number } | undefined;
    try {
      decision = await this.database.db.transaction(async (tx) => {
        await this.lockAuthor(tx, authorId);
        await this.closeOrphanRuns(tx, authorId);

        const runs = await tx
          .select({
            runId: publishJobs.id,
            noteId: publishJobs.noteId,
            batchId: publishJobs.batchId,
            position: notes.queuePosition,
            createdAt: publishJobs.createdAt,
            dispatchedAt: publishJobs.dispatchedAt,
          })
          .from(publishJobs)
          .innerJoin(notes, eq(notes.id, publishJobs.noteId))
          .where(and(unfinishedBatchRunsWhere(authorId), inArray(notes.status, ACTIVE_QUEUE_STATUSES)));

        const next = pickNextRun(runs);
        if (next.action === 'dispatch') {
          const run = runs.find((candidate) => candidate.runId === next.runId);
          picked = { batchId: run?.batchId ?? null, position: run?.position ?? null, inBatch: runs.length };
          await tx
            .update(publishJobs)
            .set({ dispatchedAt: new Date(), updatedAt: new Date() })
            .where(eq(publishJobs.id, next.runId));
        }
        return next;
      });
    } catch (error) {
      this.logger.error(
        { event: 'queue.drip.failed', authorId, err: this.describe(error) },
        'Could not pick the next note of the batch',
      );
      return { action: 'idle' };
    }

    if (decision.action !== 'dispatch') return decision;

    try {
      const result = await this.enqueueNote(decision.noteId, decision.runId);
      if (result === 'other-run-live') {
        // The previous send's job still holds the job id. Leave the run waiting; that
        // job's failed handler (or the recovery cron) kicks the chain again.
        await this.database.db
          .update(publishJobs)
          .set({ dispatchedAt: null, updatedAt: new Date() })
          .where(and(eq(publishJobs.id, decision.runId), isNull(publishJobs.startedAt)));
        return { action: 'busy', runId: decision.runId, noteId: decision.noteId };
      }
      this.logger.info(
        {
          event: 'queue.drip.dispatched',
          authorId,
          noteId: decision.noteId,
          runId: decision.runId,
          batchId: picked?.batchId,
          position: picked?.position,
          inBatch: picked?.inBatch,
          result,
        },
        result === 'deduped'
          ? `bullmq: note ${shortId(decision.noteId)} already has a live job (batch ${shortId(picked?.batchId)})`
          : `bullmq: job added for note ${shortId(decision.noteId)} (batch ${shortId(picked?.batchId)}, position ${
              picked?.position ?? '-'
            }, ${picked?.inBatch ?? '?'} unsent in batch)`,
      );
    } catch (error) {
      // Leave it for the recovery cron: the run goes back to waiting.
      await this.database.db
        .update(publishJobs)
        .set({ dispatchedAt: null, updatedAt: new Date() })
        .where(eq(publishJobs.id, decision.runId))
        .catch(() => undefined);
      this.logger.error(
        { event: 'queue.job.failed', noteId: decision.noteId, err: this.describe(error) },
        'Could not enqueue the next note of the batch',
      );
    }
    return decision;
  }

  /** Runs whose note left the queue some other way (deleted job, manual fix) are closed. */
  private async closeOrphanRuns(tx: Tx, authorId: string): Promise<void> {
    const orphans = await tx
      .select({ runId: publishJobs.id, noteStatus: notes.status })
      .from(publishJobs)
      .innerJoin(notes, eq(notes.id, publishJobs.noteId))
      .where(and(unfinishedBatchRunsWhere(authorId), notInArray(notes.status, ACTIVE_QUEUE_STATUSES)));
    const now = new Date();
    for (const orphan of orphans) {
      const done = orphan.noteStatus === 'PUBLISHED' || orphan.noteStatus === 'PENDING_REVIEW';
      await tx
        .update(publishJobs)
        .set({ status: done ? 'COMPLETED' : 'FAILED', finishedAt: now, updatedAt: now })
        .where(eq(publishJobs.id, orphan.runId));
    }
  }

  /**
   * Recovery: restarts chains that still have waiting runs but nothing live in BullMQ.
   * Returns the number of authors whose chain was restarted.
   */
  async recoverStalledChains(): Promise<number> {
    const authors = await this.database.db
      .selectDistinct({ authorId: notes.authorId })
      .from(publishJobs)
      .innerJoin(notes, eq(notes.id, publishJobs.noteId))
      .where(
        and(
          isNotNull(publishJobs.batchId),
          isNull(publishJobs.finishedAt),
          inArray(notes.status, ACTIVE_QUEUE_STATUSES),
        ),
      );

    let restarted = 0;
    for (const { authorId } of authors) {
      try {
        const runs = await this.database.db
          .select({
            runId: publishJobs.id,
            noteId: publishJobs.noteId,
            noteStatus: notes.status,
            dispatchedAt: publishJobs.dispatchedAt,
          })
          .from(publishJobs)
          .innerJoin(notes, eq(notes.id, publishJobs.noteId))
          .where(and(unfinishedBatchRunsWhere(authorId), inArray(notes.status, ACTIVE_QUEUE_STATUSES)));

        const dispatched = runs.find((run) => run.dispatchedAt !== null);
        const state = dispatched ? await this.getJobState(dispatched.noteId) : null;
        const stalled = isChainStalled({
          waitingRuns: runs.filter((run) => run.dispatchedAt === null).length,
          dispatchedRun: Boolean(dispatched),
          dispatchedJobState: state,
        });
        if (!stalled) continue;

        if (dispatched) {
          // The job vanished: put its note back at the front and let the chain pick it.
          await this.requeueRun(dispatched.noteId, authorId, dispatched.runId);
        }
        const decision = await this.kick(authorId);
        if (decision.action === 'dispatch') restarted += 1;
      } catch (error) {
        this.logger.error(
          { event: 'queue.drip.recover_failed', authorId, err: this.describe(error) },
          'Could not restart a stalled chain',
        );
      }
    }
    if (restarted > 0) {
      for (const { authorId } of authors) await this.broadcastBatch(authorId);
    }
    return restarted;
  }

  /**
   * Recovery path: a run whose worker vanished goes back to waiting, at the front of
   * the queue, so the chain sends it next.
   */
  async requeueRun(noteId: string, authorId: string, runId?: string): Promise<boolean> {
    return this.database.db.transaction(async (tx) => {
      await this.lockAuthor(tx, authorId);
      // Re-read under lock: the worker may have finished this run (PUBLISHED,
      // PENDING_REVIEW, FAILED) or the writer removed the note since the cron looked.
      const [note] = await tx
        .select({ status: notes.status })
        .from(notes)
        .where(eq(notes.id, noteId))
        .for('update');
      let run: { finishedAt: Date | null } | undefined = { finishedAt: null };
      if (runId) {
        [run] = await tx
          .select({ finishedAt: publishJobs.finishedAt })
          .from(publishJobs)
          .where(eq(publishJobs.id, runId))
          .for('update');
      }
      const allowed = canRequeueRun({
        noteStatus: note?.status ?? null,
        runFound: Boolean(run),
        runFinishedAt: run?.finishedAt ?? null,
      });
      if (!allowed) {
        this.logger.info({ event: 'queue.drip.requeue_skipped', noteId, runId }, 'Run already finished; not requeued');
        return false;
      }
      const [first] = await tx
        .select({ value: sql<number | null>`min(${notes.queuePosition})` })
        .from(notes)
        .where(and(eq(notes.authorId, authorId), eq(notes.status, 'QUEUED'), ne(notes.id, noteId)));
      const position = (first?.value ?? 1) - 1;
      const now = new Date();

      await tx
        .update(notes)
        .set({ status: 'QUEUED', queuePosition: position, updatedAt: now })
        .where(eq(notes.id, noteId));

      const target = runId
        ? eq(publishJobs.id, runId)
        : and(eq(publishJobs.noteId, noteId), isNull(publishJobs.finishedAt));
      const updated = await tx
        .update(publishJobs)
        .set({
          status: 'PENDING',
          batchId: sql`coalesce(${publishJobs.batchId}, ${randomUUID()}::uuid)`,
          dispatchedAt: null,
          startedAt: null,
          updatedAt: now,
        })
        .where(target)
        .returning({ id: publishJobs.id });

      if (updated.length === 0) {
        // No open run (older data): open one in a fresh batch so the chain owns it.
        await tx.insert(publishJobs).values({
          noteId,
          bullJobId: noteId,
          batchId: randomUUID(),
          status: 'PENDING',
        });
      }
      return true;
    });
  }

  /* ------------------------------------------------------------------------ */
  /* BullMQ                                                                    */
  /* ------------------------------------------------------------------------ */

  /**
   * Idempotent producer. The BullMQ job id is the note id, so a note has at most one
   * live job; finished jobs with the same id are replaced.
   */
  async enqueueNote(noteId: string, runId?: string): Promise<'enqueued' | 'deduped' | 'other-run-live'> {
    try {
      const existing = await this.queue.getJob(noteId);
      if (existing) {
        const state = await existing.getState();
        if (LIVE_BULL_STATES.has(state) && liveJobBelongsToOtherRun(existing.data?.runId, runId)) {
          this.logger.info(
            { event: 'queue.job.deduped', noteId, jobId: noteId, state, runId, liveRunId: existing.data?.runId },
            'An earlier send of this note is still live; the new run waits',
          );
          return 'other-run-live';
        }
        if (LIVE_BULL_STATES.has(state)) {
          this.logger.info(
            { event: 'queue.job.deduped', noteId, jobId: noteId, state },
            'Publish job already live; skipping enqueue',
          );
          return 'deduped';
        }
        try {
          await existing.remove();
        } catch (error) {
          this.logger.warn(
            { event: 'queue.job.removed', noteId, jobId: noteId, err: this.describe(error) },
            'Could not remove stale publish job before re-enqueue',
          );
        }
      }

      await this.queue.add(
        JOB_PUBLISH_NOTE,
        { noteId, ...(runId ? { runId } : {}) } satisfies PublishJobData,
        {
          jobId: noteId,
          attempts: JOB_ATTEMPTS,
          backoff: { type: 'exponential', delay: JOB_BACKOFF_MS },
          removeOnComplete: { age: 86_400, count: 1000 },
          removeOnFail: { age: 86_400, count: 1000 },
        },
      );

      // kick() logs the info line with batch and position; this is the raw BullMQ detail.
      this.logger.debug(
        { event: 'queue.job.enqueued', noteId, jobId: noteId, runId, attempts: JOB_ATTEMPTS },
        `bullmq: queue.add ${JOB_PUBLISH_NOTE} ${shortId(noteId)}`,
      );
      return 'enqueued';
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError('QUEUE_UNAVAILABLE', undefined, undefined, error);
    }
  }

  async removeNoteJob(noteId: string): Promise<boolean> {
    const job = await this.queue.getJob(noteId).catch((error: unknown) => {
      throw new AppError('QUEUE_UNAVAILABLE', undefined, undefined, error);
    });
    if (!job) return false;

    try {
      await job.remove();
    } catch (error) {
      this.logger.warn(
        { event: 'queue.job.removed', noteId, jobId: noteId, removed: false, err: this.describe(error) },
        'Could not remove publish job',
      );
      return false;
    }

    this.logger.info({ event: 'queue.job.removed', noteId, jobId: noteId, removed: true }, 'Publish job removed');
    return true;
  }

  async getJobState(noteId: string): Promise<string | null> {
    const job = await this.queue.getJob(noteId).catch((error: unknown) => {
      throw new AppError('QUEUE_UNAVAILABLE', undefined, undefined, error);
    });
    if (!job) return null;
    try {
      return await job.getState();
    } catch (error) {
      throw new AppError('QUEUE_UNAVAILABLE', undefined, undefined, error);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Broadcasts                                                                */
  /* ------------------------------------------------------------------------ */

  async broadcastQueue(authorId: string): Promise<QueueSnapshotDto> {
    const snapshot = await this.getSnapshot(authorId);
    await this.events.publishToAuthor(authorId, {
      event: SSE_EVENTS.queueUpdated,
      payload: { ...snapshot, at: new Date().toISOString() },
    });
    return snapshot;
  }

  async broadcastBatch(authorId: string): Promise<void> {
    try {
      const batch = await this.getBatch(authorId);
      if (!batch) return;
      await this.events.publishToAuthor(authorId, {
        event: SSE_EVENTS.queueBatch,
        payload: { ...batch, at: new Date().toISOString() },
      });
    } catch (error) {
      this.logger.warn(
        { event: 'queue.batch.broadcast_failed', authorId, err: this.describe(error) },
        'Could not broadcast batch progress',
      );
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Helpers                                                                   */
  /* ------------------------------------------------------------------------ */

  private async lockAuthor(tx: Tx, authorId: string): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${authorId}))`);
  }

  private async maxPosition(tx: Tx, authorId: string): Promise<number> {
    const [row] = await tx
      .select({ value: max(notes.queuePosition) })
      .from(notes)
      .where(and(eq(notes.authorId, authorId), eq(notes.status, 'QUEUED')));
    return row?.value ?? 0;
  }

  private async waitingOrder(tx: Tx, authorId: string): Promise<string[]> {
    const rows = await tx
      .select({ id: notes.id })
      .from(notes)
      .where(and(eq(notes.authorId, authorId), eq(notes.status, 'QUEUED')))
      .orderBy(sql`${notes.queuePosition} asc nulls last`, asc(notes.updatedAt), asc(notes.id))
      .for('update');
    return rows.map((row) => row.id);
  }

  /** Rewrites waiting positions to 1..n in the given order. */
  private async writeOrder(tx: Tx, authorId: string, ordered: string[]): Promise<void> {
    if (ordered.length === 0) return;
    // Clear first so the move never trips the unique (author, position) index.
    await tx
      .update(notes)
      .set({ queuePosition: null })
      .where(and(eq(notes.authorId, authorId), eq(notes.status, 'QUEUED')));
    const values = sql.join(
      ordered.map((id, index) => sql`(${id}::uuid, ${index + 1}::int)`),
      sql`, `,
    );
    await tx.execute(
      sql`update ${notes} set queue_position = v.pos from (values ${values}) as v(id, pos) where ${notes.id} = v.id`,
    );
  }

  private async safeAudit(input: {
    actor: QueueActor;
    action: string;
    messageCode: string;
    message: string;
    entityType?: string;
    entityId?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    const actor: AuditActor = { id: input.actor.id, role: input.actor.role };
    try {
      await this.audit.record({
        actor,
        action: input.action,
        outcome: 'SUCCESS',
        severity: 'INFO',
        messageCode: input.messageCode,
        message: input.message,
        entityType: input.entityType ?? 'note',
        entityId: input.entityId,
        metadata: input.metadata ?? null,
      });
    } catch (error) {
      this.logger.error(
        { event: 'audit.recorded', action: input.action, err: this.describe(error) },
        'Audit write failed for queue mutation',
      );
    }
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
