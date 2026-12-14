import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnModuleInit,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { getQueueToken } from '@nestjs/bullmq';
import { Interval, SchedulerRegistry } from '@nestjs/schedule';
import type { Queue, Worker } from 'bullmq';
import type { Logger } from 'pino';
import { JOB_ATTEMPTS, JOB_BACKOFF_MS, QUEUE_NAME } from '@emni/shared';
import { LOGGER, maskUrl, plural, shortId } from '../../common/logger';
import { RedisService } from '../../common/redis/redis.module';
import { attachQueueLogging, attachWorkerLogging } from '../../common/redis/bullmq-logging';
import { DatabaseService } from '../../database/database.module';
import { loadBundledMigrations, resolveJournalPath } from '../../database/migration-check';
import { MediaStoragePort } from '../media/media-storage.port';
import { PublishProcessor } from '../publishing/publish.processor';
import { classifyPublishError } from '../publishing/publish-errors';
import { describeScheduledJobs } from '../scheduler/schedules';
import { formatCounts, formatStartupBanner, type StartupReport } from './startup-banner';

/** Debug-level queue heartbeat. */
const HEARTBEAT_MS = 5 * 60_000;
const JOB_STATES = ['waiting', 'active', 'delayed', 'failed', 'paused'] as const;

/**
 * Wires terminal logging onto BullMQ (worker and queue events), prints the startup
 * banner and logs a debug heartbeat with the queue's job counts every 5 minutes.
 */
@Injectable()
export class RuntimeMonitor implements OnModuleInit, OnApplicationBootstrap {
  private workerLogged = false;

  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly config: ConfigService,
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly schedulerRegistry: SchedulerRegistry,
    private readonly media: MediaStoragePort,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  onModuleInit(): void {
    for (const queue of this.queues()) attachQueueLogging(queue, this.logger);
    this.attachWorker();
  }

  /** The worker is created in BullMQ's own onModuleInit; catch it here if it came later. */
  onApplicationBootstrap(): void {
    this.attachWorker();
  }

  private attachWorker(): void {
    if (this.workerLogged) return;
    const worker = this.worker();
    if (!worker) return;
    this.workerLogged = true;
    attachWorkerLogging(worker, this.logger, {
      attempts: JOB_ATTEMPTS,
      backoffMs: JOB_BACKOFF_MS,
      classify: (error) => classifyPublishError(error),
      describe: (job) => {
        const noteId = (job.data as { noteId?: unknown } | undefined)?.noteId;
        return `note ${shortId(typeof noteId === 'string' ? noteId : job.id)}`;
      },
    });
  }

  private queues(): Queue[] {
    try {
      return this.moduleRef.get<Queue>(getQueueToken(QUEUE_NAME), { strict: false, each: true });
    } catch {
      return [];
    }
  }

  private worker(): Worker | null {
    try {
      return this.moduleRef.get(PublishProcessor, { strict: false }).worker;
    } catch {
      return null;
    }
  }

  @Interval('queue-heartbeat', HEARTBEAT_MS)
  async heartbeat(): Promise<void> {
    if (!this.logger.isLevelEnabled('debug')) return;
    const [queue] = this.queues();
    if (!queue) return;
    try {
      const counts = await queue.getJobCounts(...JOB_STATES);
      const running = this.worker()?.isRunning() ?? false;
      this.logger.debug(
        { event: 'bullmq.heartbeat', queue: queue.name, counts, workerRunning: running },
        `bullmq: heartbeat ${queue.name}: ${formatCounts(counts)}${running ? '' : ' (worker NOT running)'}`,
      );
    } catch (error) {
      this.logger.debug(
        { event: 'bullmq.heartbeat', err: error },
        `bullmq: heartbeat could not read job counts: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Scheduler lines and the startup banner. Called by main.ts once the API listens. */
  async logStartupReport(options: { port: number; bootMs: number }): Promise<void> {
    this.logScheduler();
    const report = await this.collect(options);
    const healthy = report.postgres.ok && report.redis.ok && report.bullmq.ok;
    const level = healthy ? 'info' : 'warn';
    if (this.config.get<string>('LOG_PRETTY') === 'false') {
      this.logger[level]({ event: 'app.ready', ...report }, healthy ? 'API ready' : 'API started with failing checks');
    } else {
      this.logger[level](formatStartupBanner(report));
    }
  }

  private schedulerEnabled(): boolean {
    return this.config.get<string>('SCHEDULER_ENABLED') !== 'false';
  }

  private logScheduler(): void {
    const jobs = describeScheduledJobs(this.schedulerRegistry.getCronJobs());
    if (!this.schedulerEnabled()) {
      this.logger.info(
        { event: 'scheduler.boot', enabled: false, jobs: jobs.map((job) => job.name) },
        `scheduler: off (SCHEDULER_ENABLED=false); ${jobs.map((job) => job.name).join(', ')} will not run`,
      );
      return;
    }
    this.logger.info(
      { event: 'scheduler.boot', enabled: true, jobs: jobs.length },
      `scheduler: on (SCHEDULER_ENABLED=true), ${plural(jobs.length, 'cron job')}`,
    );
    for (const job of jobs) {
      this.logger.info(
        { event: 'scheduler.job', job: job.name, cron: job.cron, next: job.next },
        `scheduler: ${job.name} ${job.every} (cron ${job.cron}), next run ${job.next ?? 'not scheduled'}`,
      );
    }
  }

  private async collect(options: { port: number; bootMs: number }): Promise<StartupReport> {
    const apiUrl = `http://localhost:${options.port}/api/v1`;
    const webOrigins = (this.config.get<string>('WEB_ORIGIN') ?? 'http://localhost:3100')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    const [postgres, redis, bullmq] = await Promise.all([
      this.checkPostgres(),
      this.checkRedis(),
      this.checkBullmq(),
    ]);
    return {
      bootMs: options.bootMs,
      apiUrl,
      webOrigins,
      postgres,
      redis,
      bullmq,
      scheduler: {
        enabled: this.schedulerEnabled(),
        jobs: describeScheduledJobs(this.schedulerRegistry.getCronJobs()),
      },
      cloudinary: this.media.isConfigured(),
      cache: this.config.get<string>('CACHE_ENABLED') !== 'false',
    };
  }

  private async checkPostgres(): Promise<StartupReport['postgres']> {
    const target = maskUrl(this.config.get<string>('DATABASE_URL'));
    try {
      const latencyMs = await this.database.ping();
      let applied: number | undefined;
      try {
        const { rows } = await this.database.pool.query<{ count: number }>(
          'select count(*)::int as count from drizzle.__drizzle_migrations',
        );
        applied = rows[0]?.count ?? 0;
      } catch {
        applied = 0;
      }
      let bundled: number | undefined;
      try {
        const journal = resolveJournalPath();
        bundled = journal ? loadBundledMigrations(journal).length : undefined;
      } catch {
        bundled = undefined;
      }
      return { ok: true, latencyMs, applied, bundled, target };
    } catch (error) {
      return { ok: false, error: describe(error), target };
    }
  }

  private async checkRedis(): Promise<StartupReport['redis']> {
    const target = this.redis.target;
    try {
      return { ok: true, latencyMs: await this.redis.ping(), target };
    } catch (error) {
      return { ok: false, error: describe(error), target };
    }
  }

  private async checkBullmq(): Promise<StartupReport['bullmq']> {
    const worker = this.worker();
    const [queue] = this.queues();
    const bullmqDb = Number((queue?.opts.connection as { db?: number } | undefined)?.db ?? 0);
    const redisUrlDb = Number(this.redis.client.options.db ?? 0);
    const dbMismatch = queue && bullmqDb !== redisUrlDb ? { bullmq: bullmqDb, redisUrl: redisUrlDb } : undefined;
    if (!worker) {
      return { ok: false, queue: QUEUE_NAME, running: false, error: 'no worker registered', dbMismatch };
    }
    try {
      await withTimeout(worker.waitUntilReady(), 5_000);
      const counts = queue ? await withTimeout(queue.getJobCounts(...JOB_STATES), 5_000) : undefined;
      const running = worker.isRunning();
      return {
        ok: running,
        queue: worker.name,
        running,
        concurrency: worker.concurrency,
        limiter: worker.opts.limiter,
        counts,
        dbMismatch,
        ...(running ? {} : { error: 'worker is not running' }),
      };
    } catch (error) {
      return { ok: false, queue: worker.name, running: false, error: describe(error), dbMismatch };
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
