import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import type { Logger } from 'pino';
import { and, eq, inArray } from 'drizzle-orm';
import { JOB_ATTEMPTS, JOB_PUBLISH_NOTE, QUEUE_NAME, SSE_EVENTS } from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { notes, publishJobs, type NoteRow } from '../../database/schema';
import { AppError } from '../../common/errors';
import { LOGGER } from '../../common/logger';
import { EventBusPort, NoteCachePort } from '../../common/ports';
import { AuditService } from '../audit/audit.service';
import { PublishService } from './publish.service';
import { delay } from './publish.utils';
import type { PublishJobData } from '../queue/queue.service';

const PROGRESS_STEPS = [10, 35, 65, 90] as const;
const PROGRESS_DELAY_MS = 120;
const MAX_ERROR_LENGTH = 4_000;

@Processor(QUEUE_NAME, { concurrency: 3 })
@Injectable()
export class PublishProcessor extends WorkerHost {
  constructor(
    private readonly publishService: PublishService,
    private readonly database: DatabaseService,
    private readonly cache: NoteCachePort,
    private readonly events: EventBusPort,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    super();
  }

  async process(job: Job<PublishJobData>): Promise<void> {
    if (job.name !== JOB_PUBLISH_NOTE) return;

    const noteId =
      job.data?.noteId ?? (typeof job.id === 'string' && job.id.length > 0 ? job.id : undefined);
    if (!noteId) throw new AppError('JOB_FAILED', 'Publish job is missing a note id');
    const jobStartedAt = Date.now();

    const [note] = await this.database.db
      .select()
      .from(notes)
      .where(eq(notes.id, noteId))
      .limit(1);

    if (!note) throw new AppError('NOT_FOUND', 'Note no longer exists');

    if (note.status !== 'QUEUED' && note.status !== 'PUBLISHING') {
      this.logger.info(
        { event: 'queue.job.completed', noteId, status: note.status, skipped: true },
        'Publish skipped because the note already moved on',
      );
      return;
    }

    try {
      await this.markActive(note, job);

      for (const progress of PROGRESS_STEPS) {
        await this.stage(job, note, progress);
        await delay(PROGRESS_DELAY_MS);
      }

      await this.publishService.publish(note);
      await this.markCompleted(note, job);
      const finalStatus = this.config.get<string>('AUTO_APPROVE') === 'true' ? 'PUBLISHED' : 'PENDING_REVIEW';

      this.logger.info(
        {
          event: 'queue.job.completed',
          noteId: note.id,
          jobId: job.id,
          durationMs: Date.now() - jobStartedAt,
          status: finalStatus,
        },
        'Publish job completed',
      );
    } catch (error) {
      await this.markFailed(note, job, error);
      throw error;
    }
  }

  /**
   * Fires after BullMQ has already incremented attemptsMade. This is the last
   * line of defence for DB consistency when the processor throws unexpectedly.
   */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<PublishJobData>, error: Error): Promise<void> {
    if (job.attemptsMade < JOB_ATTEMPTS) return;

    const noteId =
      job.data?.noteId ?? (typeof job.id === 'string' && job.id.length > 0 ? job.id : undefined);
    if (!noteId) return;

    const finishedAt = new Date();
    const lastError = this.describe(error).slice(0, MAX_ERROR_LENGTH);

    try {
      await this.database.db
        .update(publishJobs)
        .set({
          status: 'FAILED',
          attempts: job.attemptsMade,
          lastError,
          finishedAt,
          updatedAt: finishedAt,
        })
        .where(eq(publishJobs.bullJobId, noteId));

      const [note] = await this.database.db
        .select()
        .from(notes)
        .where(eq(notes.id, noteId))
        .limit(1);

      // The processor already persisted the terminal state in the normal path.
      if (!note || note.status === 'FAILED') {
        this.logger.warn(
          { event: 'queue.job.failed', noteId, attempt: job.attemptsMade, final: true },
          'Worker confirmed final publish failure',
        );
        return;
      }

      await this.database.db
        .update(notes)
        .set({ status: 'FAILED', queuePosition: null, updatedAt: finishedAt })
        .where(and(eq(notes.id, noteId), inArray(notes.status, ['QUEUED', 'PUBLISHING'])));

      await this.emitFailed(note, lastError, finishedAt);
      await this.auditFailed(note.id, job.attemptsMade, lastError);
    } catch (dbError) {
      this.logger.error(
        { event: 'queue.job.failed', noteId, err: this.describe(dbError) },
        'Could not persist final publish failure',
      );
    }
  }

  private async markActive(note: NoteRow, job: Job<PublishJobData>): Promise<void> {
    const now = new Date();
    const attempt = job.attemptsMade + 1;

    await this.database.db.transaction(async (tx) => {
      await tx
        .update(notes)
        .set({ status: 'PUBLISHING', updatedAt: now })
        .where(eq(notes.id, note.id));

      await tx
        .insert(publishJobs)
        .values({
          noteId: note.id,
          bullJobId: note.id,
          status: 'ACTIVE',
          attempts: attempt,
          startedAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: publishJobs.bullJobId,
          set: {
            noteId: note.id,
            status: 'ACTIVE',
            attempts: attempt,
            startedAt: now,
            finishedAt: null,
            lastError: null,
            updatedAt: now,
          },
        });
    });
  }

  private async stage(job: Job<PublishJobData>, note: NoteRow, progress: number): Promise<void> {
    await job.updateProgress(progress);
    await this.events.publishToAuthor(note.authorId, {
      event: SSE_EVENTS.notePublishing,
      payload: {
        noteId: note.id,
        title: note.title,
        status: 'PUBLISHING',
        progress,
        at: new Date().toISOString(),
      },
    });
  }

  private async markCompleted(note: NoteRow, job: Job<PublishJobData>): Promise<void> {
    const finishedAt = new Date();
    const autoApprove = this.config.get<string>('AUTO_APPROVE') === 'true';
    const status = autoApprove ? 'PUBLISHED' : 'PENDING_REVIEW';
    const attempts = job.attemptsMade + 1;

    await this.database.db.transaction(async (tx) => {
      await tx
        .update(notes)
        .set({
          status,
          publishedAt: autoApprove ? finishedAt : null,
          queuePosition: null,
          updatedAt: finishedAt,
        })
        .where(eq(notes.id, note.id));

      await tx
        .insert(publishJobs)
        .values({
          noteId: note.id,
          bullJobId: note.id,
          status: 'COMPLETED',
          attempts,
          finishedAt,
          updatedAt: finishedAt,
        })
        .onConflictDoUpdate({
          target: publishJobs.bullJobId,
          set: {
            status: 'COMPLETED',
            attempts,
            finishedAt,
            lastError: null,
            updatedAt: finishedAt,
          },
        });
    });

    await job.updateProgress(100);
    await this.cache.invalidate(note.id, note.authorId);

    await this.events.publishToAuthor(note.authorId, {
      event: SSE_EVENTS.notePublished,
      payload: {
        noteId: note.id,
        title: note.title,
        status,
        progress: 100,
        at: finishedAt.toISOString(),
      },
    });

    await this.audit.recordSystem({
      action: autoApprove ? 'note.auto_approved' : 'note.published',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: autoApprove ? 'NOTE_AUTO_APPROVED' : 'NOTE_PUBLISHED',
      message: autoApprove
        ? 'Note published without review because AUTO_APPROVE is enabled'
        : 'Note published and waiting for review',
      entityType: 'note',
      entityId: note.id,
      metadata: { status, jobId: job.id ?? note.id },
    });
  }

  private async markFailed(
    note: NoteRow,
    job: Job<PublishJobData>,
    error: unknown,
  ): Promise<void> {
    const finishedAt = new Date();
    const attempt = job.attemptsMade + 1;
    const lastError = this.describe(error).slice(0, MAX_ERROR_LENGTH);
    const isFinalAttempt = attempt >= JOB_ATTEMPTS;

    this.logger.error(
      { event: 'queue.job.failed', noteId: note.id, jobId: job.id, attempt, err: lastError },
      'Publish job failed',
    );

    try {
      await this.database.db.transaction(async (tx) => {
        await tx
          .insert(publishJobs)
          .values({
            noteId: note.id,
            bullJobId: note.id,
            status: 'FAILED',
            attempts: attempt,
            lastError,
            finishedAt,
            updatedAt: finishedAt,
          })
          .onConflictDoUpdate({
            target: publishJobs.bullJobId,
            set: {
              status: 'FAILED',
              attempts: attempt,
              lastError,
              finishedAt,
              updatedAt: finishedAt,
            },
          });

        if (isFinalAttempt) {
          await tx
            .update(notes)
            .set({ status: 'FAILED', queuePosition: null, updatedAt: finishedAt })
            .where(eq(notes.id, note.id));
        }
      });
    } catch (dbError) {
      this.logger.error(
        { event: 'queue.job.failed', noteId: note.id, err: this.describe(dbError) },
        'Could not persist publish failure',
      );
    }

    if (!isFinalAttempt) return;

    await this.emitFailed(note, lastError, finishedAt);
    await this.auditFailed(note.id, attempt, lastError);
  }

  private async emitFailed(note: NoteRow, error: string, at: Date): Promise<void> {
    await this.events.publishToAuthor(note.authorId, {
      event: SSE_EVENTS.noteFailed,
      payload: {
        noteId: note.id,
        title: note.title,
        status: 'FAILED',
        progress: 100,
        error,
        at: at.toISOString(),
      },
    });
  }

  private async auditFailed(noteId: string, attempts: number, detail: string): Promise<void> {
    await this.audit.recordSystem({
      action: 'note.publish_failed',
      outcome: 'FAILURE',
      severity: 'ERROR',
      messageCode: 'JOB_FAILED',
      message: 'Publishing job failed after all retries',
      entityType: 'note',
      entityId: noteId,
      metadata: { attempts, detail },
    });
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
