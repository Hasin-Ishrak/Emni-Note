import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { desc, eq, lt } from 'drizzle-orm';
import type { Logger } from 'pino';
import { redisKeys } from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { auditLogs, notes, publishJobs } from '../../database/schema';
import { LOGGER, plural } from '../../common/logger';
import { RedisService } from '../../common/redis/redis.module';
import { AuditService } from '../audit/audit.service';
import { AttachmentsService } from '../attachments/attachments.service';
import { MediaStoragePort } from '../media/media-storage.port';
import { QueueService } from '../queue/queue.service';
import { isStuckPublishJob } from '../queue/drip';
import { runScheduledJob } from './scheduled-run';
import { SCHEDULES } from './schedules';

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
    private readonly media: MediaStoragePort,
    config: ConfigService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    this.enabled = config.get<string>('SCHEDULER_ENABLED') !== 'false';
    this.publishTimeoutMs = this.numberFromConfig(config, 'PUBLISH_TIMEOUT_MS', 600_000);
    this.jobTimeoutMs = this.numberFromConfig(config, 'PUBLISH_JOB_TIMEOUT_MS', 120_000);
    this.auditRetentionDays = this.numberFromConfig(config, 'AUDIT_RETENTION_DAYS', 30);
  }

  /** Every 5 minutes: restart stalled drip chains and stuck sends, prune the audit log. */
  @Cron(SCHEDULES.recover.cron, { name: SCHEDULES.recover.name })
  async tick(): Promise<void> {
    if (!this.enabled) return;
    await runScheduledJob(this.redis, this.logger, {
      job: 'recover',
      lockKey: redisKeys.schedulerLock,
      lockTtlMs: LOCK_TTL_MS,
      work: async () => {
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
        const pruned = await this.pruneAuditLogs();
        return { ...counts, pruned };
      },
      summarize: ({ publishing, chains, pruned }) =>
        `${publishing} stuck, ${plural(chains, 'chain')} restarted, ${plural(pruned, 'audit row')} pruned`,
      fields: (result) => ({ ...result, retentionDays: this.auditRetentionDays }),
    });
  }

  /** Every hour: delete emni/tmp images older than 24 hours that no note uses. */
  @Cron(SCHEDULES.mediaCleanup.cron, { name: SCHEDULES.mediaCleanup.name })
  async cleanupMedia(): Promise<void> {
    if (!this.enabled) return;
    if (!this.media.isConfigured()) {
      this.logger.info(
        { event: 'scheduler.run', job: 'media cleanup', step: 'skipped' },
        'media cleanup: skipped, Cloudinary is not configured',
      );
      return;
    }
    await runScheduledJob(this.redis, this.logger, {
      job: 'media cleanup',
      lockKey: redisKeys.mediaCleanupLock,
      lockTtlMs: MEDIA_LOCK_TTL_MS,
      work: () => this.attachments.cleanupTmp(),
      summarize: (deleted) => `${plural(deleted, 'orphan')} deleted`,
      fields: (deleted) => ({ deleted }),
    });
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

  /** Roll off audit rows older than the retention window. Returns how many went. */
  private async pruneAuditLogs(): Promise<number> {
    const cutoff = new Date(Date.now() - this.auditRetentionDays * 86_400_000);
    const deleted = await this.database.db
      .delete(auditLogs)
      .where(lt(auditLogs.createdAt, cutoff))
      .returning({ id: auditLogs.id });
    return deleted.length;
  }

  private numberFromConfig(config: ConfigService, key: string, fallback: number): number {
    const raw = Number(config.get<string>(key) ?? fallback);
    return Number.isFinite(raw) && raw > 0 ? raw : fallback;
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
