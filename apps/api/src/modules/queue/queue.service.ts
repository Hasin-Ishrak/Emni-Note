import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import type { Logger } from 'pino';
import { and, asc, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import {
  JOB_ATTEMPTS,
  JOB_BACKOFF_MS,
  JOB_PUBLISH_NOTE,
  QUEUE_NAME,
  SSE_EVENTS,
  type NoteStatus,
  type QueueSnapshotDto,
  type UserRole,
} from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { notes, publishJobs } from '../../database/schema';
import { AppError } from '../../common/errors';
import { LOGGER } from '../../common/logger';
import { EventBusPort } from '../../common/ports';
import { AuditService, type AuditActor } from '../audit/audit.service';
import {
  ACTIVE_QUEUE_STATUSES,
  MAX_QUEUE_SLOTS,
  loadQueueSnapshot,
  resolveQueueCapacity,
  type QueueView,
} from './queue-snapshot';

export interface PublishJobData {
  noteId: string;
}

export interface QueueActor {
  id: string;
  role: UserRole;
}

type Tx = Parameters<Parameters<DatabaseService['db']['transaction']>[0]>[0];

const QUEUEABLE_STATUSES: NoteStatus[] = ['DRAFT', 'REJECTED', 'FAILED'];
const LIVE_JOB_STATES = ['waiting', 'active', 'delayed', 'prioritized', 'waiting-children'];

@Injectable()
export class QueueService {
  private readonly capacity: number;

  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly events: EventBusPort,
    config: ConfigService,
    @InjectQueue(QUEUE_NAME) private readonly queue: Queue<PublishJobData>,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    this.capacity = resolveQueueCapacity(config);
  }

  get capacityLimit(): number {
    return this.capacity;
  }

  async getQueue(authorId: string): Promise<QueueView> {
    const snapshot = await this.getSnapshot(authorId);
    const publishing = await this.database.db
      .select({ noteId: notes.id, title: notes.title, status: notes.status })
      .from(notes)
      .where(and(eq(notes.authorId, authorId), eq(notes.status, 'PUBLISHING')))
      .orderBy(desc(notes.updatedAt));

    return { ...snapshot, publishing };
  }

  async getSnapshot(authorId: string): Promise<QueueSnapshotDto> {
    return loadQueueSnapshot(this.database, authorId, this.capacity);
  }

  async addToQueue(
    noteId: string,
    actor: QueueActor,
  ): Promise<{ noteId: string; queuePosition: number; queue: QueueSnapshotDto }> {
    const result = await this.database.db.transaction(async (tx) => {
      await this.lockAuthor(tx, actor.id);

      const [note] = await tx
        .select()
        .from(notes)
        .where(eq(notes.id, noteId))
        .limit(1)
        .for('update');

      if (!note) throw new AppError('NOT_FOUND');
      if (note.authorId !== actor.id) throw new AppError('NOTE_NOT_OWNED');
      if (!QUEUEABLE_STATUSES.includes(note.status)) throw new AppError('INVALID_TRANSITION');

      const used = await this.countUsed(tx, actor.id);
      if (used >= this.capacity) throw new AppError('QUEUE_FULL');

      const occupied = await this.occupiedPositions(tx, actor.id);
      const position = this.firstFreePosition(occupied);
      if (position === null) throw new AppError('QUEUE_FULL');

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
    await this.database.db.transaction(async (tx) => {
      await this.lockAuthor(tx, actor.id);

      const [note] = await tx
        .select()
        .from(notes)
        .where(eq(notes.id, noteId))
        .limit(1)
        .for('update');

      if (!note) throw new AppError('NOT_FOUND');
      if (note.authorId !== actor.id) throw new AppError('NOTE_NOT_OWNED');
      if (note.status !== 'QUEUED') throw new AppError('INVALID_TRANSITION');

      await tx
        .update(notes)
        .set({ status: 'DRAFT', queuePosition: null, updatedAt: new Date() })
        .where(eq(notes.id, note.id));
    });

    try {
      await this.removeNoteJob(noteId);
    } catch (error) {
      this.logger.warn(
        { event: 'queue.job.removed', noteId, removed: false, err: this.describe(error) },
        'Note dequeued in the database but its publish job could not be removed',
      );
    }

    await this.safeAudit({
      actor,
      action: 'note.dequeued',
      messageCode: 'NOTE_DEQUEUED',
      message: 'Note removed from the publishing queue',
      entityId: noteId,
    });

    const queue = await this.broadcastQueue(actor.id);
    return { noteId, queue };
  }

  async reorder(noteIds: string[], actor: QueueActor): Promise<QueueSnapshotDto> {
    await this.database.db.transaction(async (tx) => {
      await this.lockAuthor(tx, actor.id);

      const queued = await tx
        .select({ id: notes.id, authorId: notes.authorId, queuePosition: notes.queuePosition })
        .from(notes)
        .where(and(eq(notes.authorId, actor.id), eq(notes.status, 'QUEUED')))
        .orderBy(asc(notes.queuePosition))
        .for('update');

      const queuedById = new Map(queued.map((note) => [note.id, note]));
      for (const id of noteIds) {
        const note = queuedById.get(id);
        if (!note) {
          const [anyNote] = await tx.select({ authorId: notes.authorId }).from(notes).where(eq(notes.id, id)).limit(1);
          if (!anyNote) throw new AppError('NOT_FOUND');
          if (anyNote.authorId !== actor.id) throw new AppError('NOTE_NOT_OWNED');
          throw new AppError('INVALID_TRANSITION');
        }
      }

      const requested = new Set(noteIds);
      const remaining = queued.filter((note) => !requested.has(note.id)).map((note) => note.id);
      const ordered = [...noteIds, ...remaining];

      // Clear first so the transfer between positions never trips the unique index.
      await tx
        .update(notes)
        .set({ queuePosition: null })
        .where(and(eq(notes.authorId, actor.id), eq(notes.status, 'QUEUED')));

      for (let index = 0; index < ordered.length; index += 1) {
        const id = ordered[index];
        if (!id) continue;
        await tx
          .update(notes)
          .set({ queuePosition: index + 1 })
          .where(eq(notes.id, id));
      }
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

    return this.broadcastQueue(actor.id);
  }

  async postAll(actor: QueueActor): Promise<{ enqueued: number; skipped: number }> {
    const noteIds = await this.database.db.transaction(async (tx) => {
      await this.lockAuthor(tx, actor.id);

      const queued = await tx
        .select({ id: notes.id })
        .from(notes)
        .where(and(eq(notes.authorId, actor.id), eq(notes.status, 'QUEUED')))
        .orderBy(asc(notes.queuePosition))
        .for('update');

      if (queued.length === 0) {
        throw new AppError('CONFLICT', 'There are no queued notes to publish');
      }

      const now = new Date();
      for (const note of queued) {
        await tx
          .insert(publishJobs)
          .values({
            noteId: note.id,
            bullJobId: note.id,
            status: 'PENDING',
            attempts: 0,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: publishJobs.bullJobId,
            set: {
              noteId: note.id,
              status: 'PENDING',
              attempts: 0,
              lastError: null,
              startedAt: null,
              finishedAt: null,
              updatedAt: now,
            },
          });
      }

      return queued.map((note) => note.id);
    });

    let enqueued = 0;
    let skipped = 0;
    for (const noteId of noteIds) {
      try {
        const outcome = await this.enqueueNote(noteId);
        if (outcome === 'enqueued') enqueued += 1;
        else skipped += 1;
      } catch (error) {
        skipped += 1;
        this.logger.error(
          { event: 'queue.job.failed', noteId, err: this.describe(error) },
          'Failed to enqueue note during post-all',
        );
      }
    }

    await this.safeAudit({
      actor,
      action: 'queue.post_all',
      messageCode: 'QUEUE_POSTED',
      message: 'Post-all enqueued one job per queued note',
      entityType: 'queue',
      entityId: actor.id,
      metadata: { enqueued, skipped, total: noteIds.length },
    });

    return { enqueued, skipped };
  }

  /**
   * Idempotent producer entry point. A note always has at most one live job:
   * the BullMQ job id is the note id, and completed/failed jobs are replaced.
   */
  async enqueueNote(noteId: string): Promise<'enqueued' | 'deduped'> {
    try {
      const existing = await this.queue.getJob(noteId);
      if (existing) {
        const state = await existing.getState();
        if (LIVE_JOB_STATES.includes(state)) {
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
        { noteId } satisfies PublishJobData,
        {
          jobId: noteId,
          attempts: JOB_ATTEMPTS,
          backoff: { type: 'exponential', delay: JOB_BACKOFF_MS },
          removeOnComplete: { age: 86_400, count: 500 },
          removeOnFail: { age: 86_400, count: 500 },
        },
      );

      this.logger.info(
        { event: 'queue.job.enqueued', noteId, jobId: noteId },
        'Publish job enqueued',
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

  async retryNoteJob(noteId: string): Promise<'enqueued' | 'deduped'> {
    const job = await this.queue.getJob(noteId).catch((error: unknown) => {
      throw new AppError('QUEUE_UNAVAILABLE', undefined, undefined, error);
    });
    if (job) {
      const state = await job.getState();
      if (LIVE_JOB_STATES.includes(state)) return 'deduped';
      try {
        await job.remove();
      } catch {
        // It may have moved between states; enqueueNote dedupes on jobId anyway.
      }
    }

    this.logger.info({ event: 'queue.job.retried', noteId, jobId: noteId }, 'Publish job retried');
    return this.enqueueNote(noteId);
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

  /** Recovery path: move a stuck note back to QUEUED and hand it a free slot. */
  async requeueNote(noteId: string, authorId: string): Promise<number | null> {
    return this.database.db.transaction(async (tx) => {
      await this.lockAuthor(tx, authorId);
      const occupied = await this.occupiedPositions(tx, authorId);
      const position = this.firstFreePosition(occupied);
      const now = new Date();

      await tx
        .update(notes)
        .set({ status: 'QUEUED', queuePosition: position, updatedAt: now })
        .where(eq(notes.id, noteId));

      // Keep the row recoverable by rule (a) if the re-enqueue itself fails.
      await tx
        .update(publishJobs)
        .set({ status: 'PENDING', startedAt: null, updatedAt: now })
        .where(eq(publishJobs.bullJobId, noteId));

      return position;
    });
  }

  private async broadcastQueue(authorId: string): Promise<QueueSnapshotDto> {
    const snapshot = await this.getSnapshot(authorId);
    await this.events.publishToAuthor(authorId, {
      event: SSE_EVENTS.queueUpdated,
      payload: { ...snapshot, at: new Date().toISOString() },
    });
    return snapshot;
  }

  private async lockAuthor(tx: Tx, authorId: string): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${authorId}))`);
  }

  private async countUsed(tx: Tx, authorId: string): Promise<number> {
    const [row] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(notes)
      .where(and(eq(notes.authorId, authorId), inArray(notes.status, ACTIVE_QUEUE_STATUSES)));
    return row?.count ?? 0;
  }

  private async occupiedPositions(tx: Tx, authorId: string): Promise<Set<number>> {
    const rows = await tx
      .select({ position: notes.queuePosition })
      .from(notes)
      .where(
        and(
          eq(notes.authorId, authorId),
          inArray(notes.status, ACTIVE_QUEUE_STATUSES),
          isNotNull(notes.queuePosition),
        ),
      );
    return new Set(
      rows
        .map((row) => row.position)
        .filter((position): position is number => position !== null),
    );
  }

  private firstFreePosition(occupied: Set<number>): number | null {
    for (let position = 1; position <= Math.min(this.capacity, MAX_QUEUE_SLOTS); position += 1) {
      if (!occupied.has(position)) return position;
    }
    return null;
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
