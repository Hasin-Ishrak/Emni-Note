import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { and, desc, eq, lt } from 'drizzle-orm';
import type { Logger } from 'pino';
import { JOB_ATTEMPTS, redisKeys } from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { auditLogs, notes, publishJobs } from '../../database/schema';
import { LOGGER } from '../../common/logger';
import { RedisService } from '../../common/redis/redis.module';
import { AuditService } from '../audit/audit.service';
import { QueueService } from '../queue/queue.service';

const LOCK_TTL_MS = 240_000;
const STALE_QUEUED_MS = 2 * 60_000;
const RELEASE_LOCK_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`;

interface RecoveryCounts {
  queued: number;
  publishing: number;
  failed: number;
}

@Injectable()
export class RecoverySchedulerService {
  private readonly enabled: boolean;
  private readonly publishTimeoutMs: number;
  private readonly auditRetentionDays: number;

  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly queue: QueueService,
    private readonly audit: AuditService,
    config: ConfigService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    this.enabled = config.get<string>('SCHEDULER_ENABLED') !== 'false';
    this.publishTimeoutMs = this.numberFromConfig(config, 'PUBLISH_TIMEOUT_MS', 600_000);
    this.auditRetentionDays = this.numberFromConfig(config, 'AUDIT_RETENTION_DAYS', 30);
  }

  @Cron('0 */5 * * * *')
  async tick(): Promise<void> {
    if (!this.enabled) return;

    const token = randomUUID();
    let acquired: string | null = null;
    try {
      acquired = await this.redis.client.set(
        redisKeys.schedulerLock,
        token,
        'PX',
        LOCK_TTL_MS,
        'NX',
      );
    } catch (error) {
      this.logger.error(
        { event: 'redis.command.failed', op: 'scheduler.lock', err: this.describe(error) },
        'Could not acquire scheduler lock',
      );
      return;
    }

    if (acquired !== 'OK') {
      this.logger.info({ event: 'scheduler.lock_skipped' }, 'Scheduler tick skipped; lock held');
      return;
    }

    this.logger.info({ event: 'scheduler.tick' }, 'Scheduler tick started');

    try {
      const counts = await this.recover();
      const total = counts.queued + counts.publishing + counts.failed;

      if (total > 0) {
        await this.audit.recordSystem({
          action: 'queue.recovered',
          outcome: 'SUCCESS',
          severity: 'INFO',
          messageCode: 'QUEUE_RECOVERED',
          message: `Recovered ${total} note(s) during scheduler tick`,
          entityType: 'queue',
          metadata: { ...counts, total },
        });
      }

      this.logger.info({ event: 'scheduler.recovered', ...counts, total }, 'Scheduler recovery complete');

      await this.pruneAuditLogs();
    } catch (error) {
      this.logger.error(
        { event: 'scheduler.recovered', err: this.describe(error) },
        'Scheduler tick failed',
      );
    } finally {
      await this.releaseLock(token);
    }
  }

  private async recover(): Promise<RecoveryCounts> {
    return {
      queued: await this.recoverStaleQueued(),
      publishing: await this.recoverStuckPublishing(),
      failed: await this.recoverRetryableFailed(),
    };
  }

  /** a) QUEUED with a missing/PENDING job and a note untouched for 2 minutes. */
  private async recoverStaleQueued(): Promise<number> {
    const cutoff = new Date(Date.now() - STALE_QUEUED_MS);
    const candidates = await this.database.db
      .select({ id: notes.id })
      .from(notes)
      .where(and(eq(notes.status, 'QUEUED'), lt(notes.updatedAt, cutoff)));

    let recovered = 0;
    for (const note of candidates) {
      const latest = await this.latestJob(note.id);
      if (latest && latest.status !== 'PENDING') continue;

      try {
        await this.queue.enqueueNote(note.id);
        recovered += 1;
      } catch (error) {
        this.logger.error(
          { event: 'queue.job.failed', noteId: note.id, reason: 'stale_queued', err: this.describe(error) },
          'Could not re-enqueue stale queued note',
        );
      }
    }
    return recovered;
  }

  /** b) PUBLISHING past the timeout with no active BullMQ worker. */
  private async recoverStuckPublishing(): Promise<number> {
    const cutoff = new Date(Date.now() - this.publishTimeoutMs);
    const candidates = await this.database.db
      .select()
      .from(notes)
      .where(eq(notes.status, 'PUBLISHING'));

    let recovered = 0;
    for (const note of candidates) {
      const latest = await this.latestJob(note.id);
      const startedAt = latest?.startedAt ?? note.updatedAt;
      if (startedAt.getTime() > cutoff.getTime()) continue;

      try {
        const state = await this.queue.getJobState(note.id);
        if (state === 'active') continue;

        await this.queue.requeueNote(note.id, note.authorId);
        await this.queue.enqueueNote(note.id);
        recovered += 1;
      } catch (error) {
        this.logger.error(
          { event: 'queue.job.failed', noteId: note.id, reason: 'stuck_publishing', err: this.describe(error) },
          'Could not recover stuck publishing note',
        );
      }
    }
    return recovered;
  }

  /** c) FAILED with fewer than the maximum attempts still recorded. */
  private async recoverRetryableFailed(): Promise<number> {
    const candidates = await this.database.db.select().from(notes).where(eq(notes.status, 'FAILED'));

    let recovered = 0;
    for (const note of candidates) {
      const latest = await this.latestJob(note.id);
      if (latest && latest.attempts >= JOB_ATTEMPTS) continue;

      try {
        await this.queue.removeNoteJob(note.id);
        await this.queue.requeueNote(note.id, note.authorId);
        await this.queue.enqueueNote(note.id);
        recovered += 1;
      } catch (error) {
        this.logger.error(
          { event: 'queue.job.failed', noteId: note.id, reason: 'retryable_failed', err: this.describe(error) },
          'Could not recover failed note',
        );
      }
    }
    return recovered;
  }

  /** d) Roll off audit rows older than the retention window. */
  private async pruneAuditLogs(): Promise<void> {
    const cutoff = new Date(Date.now() - this.auditRetentionDays * 86_400_000);
    const deleted = await this.database.db
      .delete(auditLogs)
      .where(lt(auditLogs.createdAt, cutoff))
      .returning({ id: auditLogs.id });

    await this.audit.recordSystem({
      action: 'audit.pruned',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'AUDIT_PRUNED',
      message: `Pruned ${deleted.length} audit log row(s)`,
      entityType: 'audit_log',
      metadata: { deleted: deleted.length, retentionDays: this.auditRetentionDays },
    });
  }

  private async latestJob(noteId: string) {
    const [row] = await this.database.db
      .select()
      .from(publishJobs)
      .where(eq(publishJobs.noteId, noteId))
      .orderBy(desc(publishJobs.createdAt))
      .limit(1);
    return row ?? null;
  }

  private async releaseLock(token: string): Promise<void> {
    try {
      await this.redis.client.eval(RELEASE_LOCK_SCRIPT, 1, redisKeys.schedulerLock, token);
    } catch (error) {
      this.logger.warn(
        { event: 'redis.command.failed', op: 'scheduler.release', err: this.describe(error) },
        'Could not release scheduler lock',
      );
    }
  }

  private numberFromConfig(config: ConfigService, key: string, fallback: number): number {
    const raw = Number(config.get<string>(key) ?? fallback);
    return Number.isFinite(raw) && raw > 0 ? raw : fallback;
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
