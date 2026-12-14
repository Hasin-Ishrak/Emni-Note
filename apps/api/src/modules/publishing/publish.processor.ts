import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { UnrecoverableError, type Job } from 'bullmq';
import type { Logger } from 'pino';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import {
  JOB_ATTEMPTS,
  JOB_BACKOFF_MS,
  JOB_PUBLISH_NOTE,
  QUEUE_NAME,
  SSE_EVENTS,
  errors as errorCatalogue,
  type NoteProgressEvent,
} from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import {
  notes,
  publishJobs,
  users,
  type NoteRow,
  type PublishAttemptLogEntry,
  type PublishJobRow,
} from '../../database/schema';
import { LOGGER } from '../../common/logger';
import { EventBusPort, NoteCachePort } from '../../common/ports';
import { AuditService } from '../audit/audit.service';
import { AttachmentsService } from '../attachments/attachments.service';
import { QueueService, type PublishJobData } from '../queue/queue.service';
import { shouldSkipReview } from '../trust/trust.rules';
import { PublishService } from './publish.service';
import { failedHandlerMayFinalize } from './publish.rules';
import { delay } from './publish.utils';
import {
  classifyPublishError,
  retryDelayMs,
  withTimeout,
  type PublishFailure,
} from './publish-errors';

const PROGRESS_DELAY_MS = 120;
const MAX_ERROR_LENGTH = 4_000;
const DEFAULT_JOB_TIMEOUT_MS = 120_000;

/** Internal signal: the run was closed or claimed elsewhere, so the transaction must roll back. */
class RunNotOpenError extends Error {
  constructor() {
    super('Publish run is no longer open');
    this.name = 'RunNotOpenError';
  }
}

/** Global worker concurrency. Each author still sends one note at a time (drip feed). */
export const WORKER_CONCURRENCY = 3;
/** BullMQ rate limiter: at most 5 jobs per second across all workers. */
export const WORKER_LIMITER = { max: 5, duration: 1_000 } as const;

@Processor(QUEUE_NAME, { concurrency: WORKER_CONCURRENCY, limiter: WORKER_LIMITER })
@Injectable()
export class PublishProcessor extends WorkerHost {
  private readonly jobTimeoutMs: number;

  constructor(
    private readonly publishService: PublishService,
    private readonly attachments: AttachmentsService,
    private readonly queue: QueueService,
    private readonly database: DatabaseService,
    private readonly cache: NoteCachePort,
    private readonly events: EventBusPort,
    private readonly audit: AuditService,
    config: ConfigService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    super();
    const raw = Number(config.get<string>('PUBLISH_JOB_TIMEOUT_MS') ?? DEFAULT_JOB_TIMEOUT_MS);
    this.jobTimeoutMs = Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_JOB_TIMEOUT_MS;
  }

  async process(job: Job<PublishJobData>): Promise<void> {
    if (job.name !== JOB_PUBLISH_NOTE) return;

    const noteId =
      job.data?.noteId ?? (typeof job.id === 'string' && job.id.length > 0 ? job.id : undefined);
    if (!noteId) throw new UnrecoverableError('Publish job is missing a note id');
    const jobStartedAt = Date.now();

    const [note] = await this.database.db.select().from(notes).where(eq(notes.id, noteId)).limit(1);
    if (!note) {
      // Deleted while waiting: nothing to send, let the chain move on.
      this.logger.info({ event: 'queue.job.skipped', noteId }, 'Publish skipped; note no longer exists');
      return;
    }

    if (note.status !== 'QUEUED' && note.status !== 'PUBLISHING') {
      this.logger.info(
        { event: 'queue.job.completed', noteId, status: note.status, skipped: true },
        'Publish skipped because the note already moved on',
      );
      await this.afterRun(note.authorId);
      return;
    }

    const attempt = job.attemptsMade + 1;
    const run = await this.markActive(note, job, attempt);
    if (!run) {
      // Removed from the queue between the read above and now: do not send it.
      this.logger.info(
        { event: 'queue.job.completed', noteId, skipped: true },
        'Publish skipped because the note left the queue',
      );
      await this.afterRun(note.authorId);
      return;
    }

    try {
      await withTimeout(this.publishSteps(job, note, run), this.jobTimeoutMs);
      const finalStatus = await this.markCompleted(note, job, run, attempt);
      this.logger.info(
        {
          event: 'queue.job.completed',
          noteId: note.id,
          jobId: job.id,
          runId: run.id,
          durationMs: Date.now() - jobStartedAt,
          status: finalStatus,
        },
        'Publish job completed',
      );
      await this.afterRun(note.authorId);
    } catch (error) {
      const failure = classifyPublishError(error);
      const final = failure.permanent || attempt >= JOB_ATTEMPTS;
      await this.markFailed(note, job, run, attempt, failure, final);
      if (final) await this.afterRun(note.authorId);
      if (failure.permanent) {
        // `code` lets the worker's "failed" log line name the error (common/redis/bullmq-logging).
        throw Object.assign(new UnrecoverableError(failure.detail.slice(0, MAX_ERROR_LENGTH)), {
          code: failure.code,
        });
      }
      throw error;
    }
  }

  /**
   * Last line of defence if the processor itself crashed before persisting a final
   * failure: make the note FAILED, close its run, and keep the author's chain moving.
   */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<PublishJobData>, error: Error): Promise<void> {
    const unrecoverable = error?.name === 'UnrecoverableError';
    if (!unrecoverable && job.attemptsMade < JOB_ATTEMPTS) return;

    const noteId =
      job.data?.noteId ?? (typeof job.id === 'string' && job.id.length > 0 ? job.id : undefined);
    if (!noteId) return;

    try {
      const [note] = await this.database.db.select().from(notes).where(eq(notes.id, noteId)).limit(1);
      if (!note) return;
      const runId = job.data?.runId;
      const [run] = runId
        ? await this.database.db
            .select({ finishedAt: publishJobs.finishedAt })
            .from(publishJobs)
            .where(eq(publishJobs.id, runId))
            .limit(1)
        : [];
      const [latestOpenRun] = await this.database.db
        .select({ id: publishJobs.id })
        .from(publishJobs)
        .where(and(eq(publishJobs.noteId, noteId), isNull(publishJobs.finishedAt)))
        .orderBy(desc(publishJobs.createdAt))
        .limit(1);
      // The processor normally closed the run already. If the writer retried since,
      // the note is QUEUED again under a newer run: leave that run alone.
      const mayFinalize = failedHandlerMayFinalize({
        jobRunId: runId,
        run,
        latestOpenRunId: latestOpenRun?.id ?? null,
      });
      if (mayFinalize && (note.status === 'QUEUED' || note.status === 'PUBLISHING')) {
        const finishedAt = new Date();
        await this.database.db
          .update(notes)
          .set({ status: 'FAILED', queuePosition: null, lastErrorCode: 'JOB_FAILED', updatedAt: finishedAt })
          .where(and(eq(notes.id, noteId), inArray(notes.status, ['QUEUED', 'PUBLISHING'])));
        await this.database.db
          .update(publishJobs)
          .set({ status: 'FAILED', errorCode: 'JOB_FAILED', finishedAt, updatedAt: finishedAt })
          .where(
            runId
              ? and(eq(publishJobs.id, runId), isNull(publishJobs.finishedAt))
              : and(eq(publishJobs.noteId, noteId), isNull(publishJobs.finishedAt)),
          );
        await this.sideEffect('audit', noteId, () =>
          this.auditFailed(noteId, job.attemptsMade, this.describe(error), 'JOB_FAILED'),
        );
      }
      // Always kick: a newer run of this note may be waiting for this job to leave.
      await this.afterRun(note.authorId);
    } catch (dbError) {
      this.logger.error(
        { event: 'queue.job.failed', noteId, err: this.dbErrorDetails(dbError) },
        'Could not persist final publish failure',
      );
    }
  }

  /* ------------------------------------------------------------------------ */

  private async publishSteps(job: Job<PublishJobData>, note: NoteRow, run: PublishJobRow): Promise<void> {
    await this.stage(job, note, run, 10);
    await delay(PROGRESS_DELAY_MS);

    const images = await this.attachments.finalizeForPublish(note.id);
    await this.stage(job, note, run, images > 0 ? 50 : 35);
    await delay(PROGRESS_DELAY_MS);

    await this.publishService.publish(note);
    await this.stage(job, note, run, 90);
  }

  /**
   * Finds (or opens) this send's run row and marks it active. Returns null when the
   * note is no longer QUEUED or PUBLISHING (removed from the queue meanwhile).
   */
  private async markActive(
    note: NoteRow,
    job: Job<PublishJobData>,
    attempt: number,
  ): Promise<PublishJobRow | null> {
    const now = new Date();
    try {
      return await this.database.db.transaction(async (tx) => {
        let run: PublishJobRow | undefined;

        if (job.data?.runId) {
          [run] = await tx
            .select()
            .from(publishJobs)
            .where(eq(publishJobs.id, job.data.runId))
            .limit(1);
          // A finished run, or one that belongs to a different note, is a stale retry:
          // do not reopen it and do not touch the note.
          if (!run || run.noteId !== note.id || run.finishedAt !== null) return null;
        }

        const claimed = await tx
          .update(notes)
          .set({ status: 'PUBLISHING', queuePosition: null, updatedAt: now })
          .where(and(eq(notes.id, note.id), inArray(notes.status, ['QUEUED', 'PUBLISHING'])))
          .returning({ id: notes.id });
        if (claimed.length === 0) return null;

        if (!run) {
          // Older jobs carry no run id: use the newest run that is still open, never
          // a completed one (setting finishedAt back to null would resurrect it).
          [run] = await tx
            .select()
            .from(publishJobs)
            .where(and(eq(publishJobs.noteId, note.id), isNull(publishJobs.finishedAt)))
            .orderBy(desc(publishJobs.createdAt))
            .limit(1);
        }

        if (run) {
          const [updated] = await tx
            .update(publishJobs)
            .set({
              status: 'ACTIVE',
              attempts: attempt,
              startedAt: run.startedAt ?? now,
              dispatchedAt: run.dispatchedAt ?? now,
              updatedAt: now,
            })
            .where(and(eq(publishJobs.id, run.id), isNull(publishJobs.finishedAt)))
            .returning();
          if (!updated) throw new RunNotOpenError();
          return updated;
        }

        const [created] = await tx
          .insert(publishJobs)
          .values({
            noteId: note.id,
            bullJobId: String(job.id ?? note.id),
            status: 'ACTIVE',
            attempts: attempt,
            dispatchedAt: now,
            startedAt: now,
            updatedAt: now,
          })
          .returning();
        if (!created) throw new RunNotOpenError();
        return created;
      });
    } catch (error) {
      // The note claim rolled back with the transaction; treat it as "left the queue".
      if (error instanceof RunNotOpenError) return null;
      throw error;
    }
  }

  private async stage(
    job: Job<PublishJobData>,
    note: NoteRow,
    run: PublishJobRow,
    progress: number,
  ): Promise<void> {
    await job.updateProgress(progress);
    const payload: NoteProgressEvent = {
      noteId: note.id,
      title: note.title,
      status: 'PUBLISHING',
      progress,
      batchId: run.batchId,
      at: new Date().toISOString(),
    };
    await this.events.publishToAuthor(note.authorId, {
      event: SSE_EVENTS.notePublishing,
      payload: { ...payload },
    });
    if (progress === 10) await this.queue.broadcastBatch(note.authorId);
  }

  /**
   * Trusted writers, moderators, and admins go live straight away; everyone else
   * lands in the review queue. Trust is read at completion time, not at enqueue time.
   */
  private async markCompleted(
    note: NoteRow,
    job: Job<PublishJobData>,
    run: PublishJobRow,
    attempt: number,
  ): Promise<'PUBLISHED' | 'PENDING_REVIEW'> {
    const finishedAt = new Date();
    const [author] = await this.database.db
      .select({ role: users.role, trusted: users.trusted })
      .from(users)
      .where(eq(users.id, note.authorId))
      .limit(1);
    const autoApprove = author ? shouldSkipReview(author) : false;
    const status = autoApprove ? 'PUBLISHED' : 'PENDING_REVIEW';
    const log = this.appendLog(run, {
      attempt,
      startedAt: (run.updatedAt ?? finishedAt).toISOString(),
      finishedAt: finishedAt.toISOString(),
      outcome: 'COMPLETED',
      errorCode: null,
      attachmentName: null,
    });

    const saved = await this.database.db.transaction(async (tx) => {
      const updatedNotes = await tx
        .update(notes)
        .set({
          status,
          publishedAt: autoApprove ? finishedAt : null,
          queuePosition: null,
          lastErrorCode: null,
          updatedAt: finishedAt,
        })
        .where(and(eq(notes.id, note.id), inArray(notes.status, ['QUEUED', 'PUBLISHING'])))
        .returning({ id: notes.id });

      await tx
        .update(publishJobs)
        .set({
          status: 'COMPLETED',
          attempts: attempt,
          finishedAt,
          lastError: null,
          errorCode: null,
          attachmentName: null,
          attemptLog: log,
          updatedAt: finishedAt,
        })
        .where(eq(publishJobs.id, run.id));

      return updatedNotes.length > 0;
    });

    if (!saved) {
      this.logger.info(
        {
          event: 'queue.job.completed',
          noteId: note.id,
          jobId: job.id,
          runId: run.id,
          status,
          skipped: true,
        },
        'Publish job completed but the note moved on; leaving its newer state untouched',
      );
      return status;
    }

    // The publish is committed. Every later side effect is optional and must never
    // bubble into process(), where it would trigger markFailed and overwrite success.
    await this.sideEffect('progress', note.id, () => job.updateProgress(100));
    await this.sideEffect('cache', note.id, () => this.cache.invalidate(note.id, note.authorId));

    const payload: NoteProgressEvent = {
      noteId: note.id,
      title: note.title,
      status,
      progress: 100,
      batchId: run.batchId,
      at: finishedAt.toISOString(),
    };
    await this.sideEffect('sse', note.id, () =>
      this.events.publishToAuthor(note.authorId, {
        event: SSE_EVENTS.notePublished,
        payload: { ...payload },
      }),
    );

    await this.sideEffect('audit', note.id, () =>
      this.audit.recordSystem({
        action: autoApprove ? 'note.auto_approved' : 'note.published',
        outcome: 'SUCCESS',
        severity: 'INFO',
        messageCode: autoApprove ? 'NOTE_AUTO_APPROVED' : 'NOTE_PUBLISHED',
        message: autoApprove
          ? author?.trusted
            ? 'Note went live without review because its writer is trusted.'
            : 'Note went live without review because its writer moderates.'
          : 'Note sent and waiting for review.',
        entityType: 'note',
        entityId: note.id,
        metadata: {
          status,
          jobId: job.id ?? note.id,
          runId: run.id,
          batchId: run.batchId,
          authorRole: author?.role ?? null,
          authorTrusted: author?.trusted ?? false,
        },
      }),
    );

    return status;
  }

  private async markFailed(
    note: NoteRow,
    job: Job<PublishJobData>,
    run: PublishJobRow,
    attempt: number,
    failure: PublishFailure,
    final: boolean,
  ): Promise<void> {
    const finishedAt = new Date();
    const lastError = failure.detail.slice(0, MAX_ERROR_LENGTH);

    this.logger.error(
      {
        event: 'queue.job.failed',
        noteId: note.id,
        jobId: job.id,
        runId: run.id,
        attempt,
        code: failure.code,
        permanent: failure.permanent,
        final,
        attachment: failure.attachment?.name,
        err: lastError,
      },
      'Publish job failed',
    );

    const log = this.appendLog(run, {
      attempt,
      startedAt: (run.updatedAt ?? finishedAt).toISOString(),
      finishedAt: finishedAt.toISOString(),
      outcome: 'FAILED',
      errorCode: failure.code,
      attachmentName: failure.attachment?.name ?? null,
    });

    try {
      await this.database.db.transaction(async (tx) => {
        await tx
          .update(publishJobs)
          .set({
            // Between retries the run stays with the worker so the chain waits for it.
            status: final ? 'FAILED' : 'PENDING',
            attempts: attempt,
            lastError,
            errorCode: failure.code,
            attachmentName: failure.attachment?.name ?? null,
            attemptLog: log,
            finishedAt: final ? finishedAt : null,
            updatedAt: finishedAt,
          })
          .where(eq(publishJobs.id, run.id));

        // Never reopen or fail a note that was published, reviewed, or requeued since
        // this run started. In particular, do not clobber a newer retry of the note.
        await tx
          .update(notes)
          .set(
            final
              ? { status: 'FAILED', queuePosition: null, lastErrorCode: failure.code, updatedAt: finishedAt }
              : { lastErrorCode: failure.code },
          )
          .where(and(eq(notes.id, note.id), inArray(notes.status, ['QUEUED', 'PUBLISHING'])));
      });
    } catch (dbError) {
      this.logger.error(
        {
          event: 'queue.job.failed',
          noteId: note.id,
          jobId: job.id,
          runId: run.id,
          attempt,
          err: this.dbErrorDetails(dbError),
        },
        'Could not persist publish failure in the main transaction; falling back to the run row',
      );
      // The publish error is still the error we must surface. Persist the failed
      // attempt separately so the run does not stay ACTIVE forever.
      try {
        await this.persistFailedRunFallback(run, note, attempt, failure, final, lastError, finishedAt, log);
      } catch (fallbackError) {
        this.logger.error(
          {
            event: 'queue.job.failed',
            noteId: note.id,
            runId: run.id,
            attempt,
            err: this.dbErrorDetails(fallbackError),
          },
          'Could not persist the failed publish attempt even with the fallback',
        );
      }
    }

    const definition = errorCatalogue[failure.code];
    const payload: NoteProgressEvent = {
      noteId: note.id,
      title: note.title,
      status: final ? 'FAILED' : 'PUBLISHING',
      progress: final ? 100 : 0,
      batchId: run.batchId,
      error: definition.user,
      errorCode: failure.code,
      hint: definition.hint,
      attachment: failure.attachment,
      attempt,
      maxAttempts: failure.permanent ? attempt : JOB_ATTEMPTS,
      retryable: !failure.permanent,
      ...(final ? {} : { retryInMs: retryDelayMs(attempt, JOB_BACKOFF_MS) }),
      at: finishedAt.toISOString(),
    };
    // Side effects must not replace the original publish error that process() rethrows.
    await this.sideEffect('sse', note.id, () =>
      this.events.publishToAuthor(note.authorId, {
        event: final ? SSE_EVENTS.noteFailed : SSE_EVENTS.noteRetrying,
        payload: { ...payload },
      }),
    );

    if (final) {
      await this.sideEffect('audit', note.id, () =>
        this.auditFailed(note.id, attempt, lastError, failure.code, failure.attachment?.name),
      );
    }
  }

  /**
   * Last-resort persistence for a failed run when the main transaction could not commit.
   * Tries the run id first, then the newest open run of the note. Always writes the
   * failed attempt into `attempt_log` so the history survives.
   */
  private async persistFailedRunFallback(
    run: PublishJobRow,
    note: NoteRow,
    attempt: number,
    failure: PublishFailure,
    final: boolean,
    lastError: string,
    finishedAt: Date,
    log: PublishAttemptLogEntry[],
  ): Promise<void> {
    const values = {
      status: final ? ('FAILED' as const) : ('PENDING' as const),
      attempts: attempt,
      lastError,
      errorCode: failure.code,
      attachmentName: failure.attachment?.name ?? null,
      attemptLog: log,
      finishedAt: final ? finishedAt : null,
      updatedAt: finishedAt,
    };

    const [byId] = await this.database.db
      .update(publishJobs)
      .set(values)
      .where(eq(publishJobs.id, run.id))
      .returning({ id: publishJobs.id });
    if (byId) return;

    const [byOpenRun] = await this.database.db
      .update(publishJobs)
      .set(values)
      .where(and(eq(publishJobs.noteId, note.id), isNull(publishJobs.finishedAt)))
      .returning({ id: publishJobs.id });
    if (!byOpenRun) {
      this.logger.warn(
        { event: 'queue.job.failed', noteId: note.id, runId: run.id, attempt },
        'No publish run row was available to record the failed attempt',
      );
    }
  }

  /** Runs an optional post-commit effect without letting it fail the committed work. */
  private async sideEffect(kind: string, noteId: string, work: () => Promise<unknown>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.logger.warn(
        { event: 'queue.job.side_effect_failed', noteId, sideEffect: kind, err: this.describe(error) },
        'Publish side effect failed after the note state was saved',
      );
    }
  }

  /** Run finished (sent or finally failed): hand over the author's next note. */
  private async afterRun(authorId: string): Promise<void> {
    try {
      await this.queue.kick(authorId);
      await this.queue.broadcastQueue(authorId);
      await this.queue.broadcastBatch(authorId);
    } catch (error) {
      this.logger.error(
        { event: 'queue.drip.failed', authorId, err: this.describe(error) },
        'Could not hand over the next note; the recovery cron will',
      );
    }
  }

  private appendLog(run: PublishJobRow, entry: PublishAttemptLogEntry): PublishAttemptLogEntry[] {
    const previous = Array.isArray(run.attemptLog) ? run.attemptLog : [];
    return [...previous.filter((item) => item.attempt !== entry.attempt), entry];
  }

  private async auditFailed(
    noteId: string,
    attempts: number,
    detail: string,
    code: string,
    attachmentName?: string,
  ): Promise<void> {
    await this.audit.recordSystem({
      action: 'note.publish_failed',
      outcome: 'FAILURE',
      severity: 'ERROR',
      messageCode: code,
      message: 'A note could not be sent.',
      entityType: 'note',
      entityId: noteId,
      metadata: { attempts, detail, code, attachmentName: attachmentName ?? null },
    });
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  /** Includes Postgres diagnostics (code/detail/constraint) that `message` alone hides. */
  private dbErrorDetails(error: unknown): Record<string, unknown> {
    if (!(error instanceof Error)) return { message: String(error) };
    const databaseError = error as Error & { code?: string; detail?: string; constraint?: string };
    return {
      message: databaseError.message,
      code: databaseError.code,
      detail: databaseError.detail,
      constraint: databaseError.constraint,
      stack: databaseError.stack,
    };
  }
}
