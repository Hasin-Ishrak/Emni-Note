import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { desc, eq, lt } from 'drizzle-orm';
import type { Logger } from 'pino';
import { redisKeys } from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { auditLogs, notes, publishJobs } from '../../database/schema';
import { LOGGER } from '../../common/logger';
import { RedisService } from '../../common/redis/redis.module';
import { withRedisLock } from '../../common/redis/redis-lock';
import { AuditService } from '../audit/audit.service';
import { AttachmentsService } from '../attachments/attachments.service';
import { QueueService } from '../queue/queue.service';
import { isStuckPublishJob } from '../queue/drip';

const LOCK_TTL_MS = 240_000;
const MEDIA_LOCK_TTL_MS = 50 * 60_000;

interface RecoveryCounts {
  chains: number;
  publishing: number;
}

@Injectable()
export class RecoverySchedulerService {
  private readonly enabled: boolean;
  private readonly publishTimeoutMs: number;
  private readonly jobTimeoutMs: number;
  private readonly auditRetentionDays: number;

  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly queue: QueueService,
    private readonly attachments: AttachmentsService,
    private readonly audit: AuditService,
    config: ConfigService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    this.enabled = config.get<string>('SCHEDULER_ENABLED') !== 'false';
    this.publishTimeoutMs = this.numberFromConfig(config, 'PUBLISH_TIMEOUT_MS', 600_000);
    this.jobTimeoutMs = this.numberFromConfig(config, 'PUBLISH_JOB_TIMEOUT_MS', 120_000);
    this.auditRetentionDays = this.numberFromConfig(config, 'AUDIT_RETENTION_DAYS', 30);
  }

  /** Every 5 minutes: restart stalled drip chains and stuck sends, prune the audit log. */
  @Cron('0 */5 * * * *')
  async tick(): Promise<void> {
    if (!this.enabled) return;
    try {
      const outcome = await withRedisLock(this.redis, redisKeys.schedulerLock, LOCK_TTL_MS, async () => {
        this.logger.info({ event: 'scheduler.tick' }, 'Scheduler tick started');
        const counts = await this.recover();
        const total = counts.chains + counts.publishing;
        if (total > 0) {
          await this.audit.recordSystem({
            action: 'queue.recovered',
            outcome: 'SUCCESS',
            severity: 'INFO',
            messageCode: 'QUEUE_RECOVERED',
            message: 'The scheduler sent stalled notes again.',
            entityType: 'queue',
            metadata: { ...counts, total },
          });
        }
        this.logger.info({ event: 'scheduler.recovered', ...counts, total }, 'Scheduler recovery complete');
        await this.pruneAuditLogs();
      });
      if (!outcome.ran) this.logger.info({ event: 'scheduler.lock_skipped' }, 'Scheduler tick skipped; lock held');
    } catch (error) {
      this.logger.error({ event: 'scheduler.recovered', err: this.describe(error) }, 'Scheduler tick failed');
    }
  }

  /** Every hour: delete emni/tmp images older than 24 hours that no note uses. */
  @Cron('0 0 * * * *')
  async cleanupMedia(): Promise<void> {
    if (!this.enabled) return;
    try {
      const outcome = await withRedisLock(this.redis, redisKeys.mediaCleanupLock, MEDIA_LOCK_TTL_MS, () =>
        this.attachments.cleanupTmp(),
      );
      if (outcome.ran) {
        this.logger.info({ event: 'media.cleanup', deleted: outcome.result }, 'Temporary images cleaned up');
      }
    } catch (error) {
      this.logger.error({ event: 'media.cleanup.failed', err: this.describe(error) }, 'Image cleanup failed');
    }
  }

  async recover(): Promise<RecoveryCounts> {
    // Stuck sends first: they put their note back at the front of its chain.
    const publishing = await this.recoverStuckPublishing();
    const chains = await this.queue.recoverStalledChains();
    return { chains, publishing };
  }

  /**
   * PUBLISHING past the timeout whose BullMQ job is gone (missing, failed, completed)
   * or still active beyond the job timeout goes back to waiting. Jobs waiting behind
   * the limiter or between retries are left alone.
   */
  private async recoverStuckPublishing(): Promise<number> {
    const cutoff = Date.now() - Math.max(this.publishTimeoutMs, this.jobTimeoutMs);
    const candidates = await this.database.db.select().from(notes).where(eq(notes.status, 'PUBLISHING'));

    let recovered = 0;
    for (const note of candidates) {
      const [latest] = await this.database.db
        .select()
        .from(publishJobs)
        .where(eq(publishJobs.noteId, note.id))
        .orderBy(desc(publishJobs.createdAt))
        .limit(1);
      const startedAt = latest?.startedAt ?? note.updatedAt;
      if (startedAt.getTime() > cutoff) continue;

      try {
        const state = await this.queue.getJobState(note.id);
        // Waiting behind the limiter or resting between retries is not stuck.
        if (!isStuckPublishJob(state)) continue;
        await this.queue.removeNoteJob(note.id);
        const requeued = await this.queue.requeueRun(note.id, note.authorId, latest?.finishedAt ? undefined : latest?.id);
        if (requeued) recovered += 1;
      } catch (error) {
        this.logger.error(
          { event: 'queue.job.failed', noteId: note.id, reason: 'stuck_publishing', err: this.describe(error) },
          'Could not recover stuck publishing note',
        );
      }
    }
    return recovered;
  }

  /** Roll off audit rows older than the retention window. */
  private async pruneAuditLogs(): Promise<void> {
    const cutoff = new Date(Date.now() - this.auditRetentionDays * 86_400_000);
    const deleted = await this.database.db
      .delete(auditLogs)
      .where(lt(auditLogs.createdAt, cutoff))
      .returning({ id: auditLogs.id });
    this.logger.info(
      { event: 'scheduler.audit_pruned', deleted: deleted.length, retentionDays: this.auditRetentionDays },
      'Pruned expired audit rows',
    );
  }

  private numberFromConfig(config: ConfigService, key: string, fallback: number): number {
    const raw = Number(config.get<string>(key) ?? fallback);
    return Number.isFinite(raw) && raw > 0 ? raw : fallback;
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
