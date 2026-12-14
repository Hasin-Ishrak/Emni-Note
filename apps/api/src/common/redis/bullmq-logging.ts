import { RedisConnection, createIORedisClient, type Job, type Queue, type Worker } from 'bullmq';
import { Redis, type RedisOptions } from 'ioredis';
import type { Logger } from 'pino';
import { shortId } from '../logger';
import { ErrorThrottle, hiddenSuffix, watchRedisConnection, type RedisLabel } from './redis-logging';

/* -------------------------------------------------------------------------- */
/* Connections                                                                */
/* -------------------------------------------------------------------------- */

let factoryInstalled = false;

/**
 * Routes BullMQ's ioredis connections through `watchRedisConnection`, so each one is
 * logged from its very first `connect`, under one of these labels:
 *
 *   redis:bullmq-queue     producer (Queue) commands
 *   redis:bullmq-worker    worker commands (locks, moving jobs)
 *   redis:bullmq-blocking  the worker's blocking "wait for the next job" connection
 *
 * Uses BullMQ's documented `RedisConnection.clientFactory` hook and builds the client
 * exactly like BullMQ does. Call it before `NestFactory.create()`.
 */
export function installBullmqConnectionLogging(): void {
  if (factoryInstalled || RedisConnection.clientFactory) return;
  factoryInstalled = true;

  let plainCount = 0;
  let lastPlain: RedisLabel | null = null;

  RedisConnection.clientFactory = (opts) => {
    // Only the worker's blocking connection carries a connectionName (its CLIENT SETNAME).
    const blocking = typeof opts.connectionName === 'string' && opts.connectionName.length > 0;
    const label: RedisLabel = { name: '' };
    if (blocking) {
      // A Worker opens its command connection and then its blocking one inside a single
      // constructor, so the plain connection opened just before belongs to this worker.
      if (lastPlain) {
        lastPlain.name = 'bullmq-worker';
        plainCount -= 1;
        lastPlain = null;
      }
      label.name = 'bullmq-blocking';
    } else {
      plainCount += 1;
      label.name = plainCount === 1 ? 'bullmq-queue' : `bullmq-queue-${plainCount}`;
      lastPlain = label;
    }

    const { url, ...rest } = opts as RedisOptions & { url?: string };
    const raw = url ? new Redis(url, rest) : new Redis(rest);
    watchRedisConnection(raw, label);
    return createIORedisClient(raw);
  };
}

/* -------------------------------------------------------------------------- */
/* Worker and queue events                                                    */
/* -------------------------------------------------------------------------- */

export interface FailureInfo {
  code: string;
  permanent: boolean;
}

export interface WorkerLoggingOptions {
  /** Attempts per job (BullMQ `attempts`). */
  attempts: number;
  /** Base delay of the exponential backoff, used to say when the retry happens. */
  backoffMs?: number;
  /** Error code and permanence of a failure (e.g. classifyPublishError). */
  classify?: (error: Error) => FailureInfo;
  /** How a job is named in the terminal. Default: `publish-note 1a2b3c4d`. */
  describe?: (job: Job) => string;
}

function defaultDescribe(job: Job): string {
  return `${job.name} ${shortId(job.id)}`;
}

function seconds(ms: number): string {
  return ms >= 10_000 ? `${Math.round(ms / 1000)} s` : `${(ms / 1000).toFixed(1)} s`;
}

/**
 * Logs the worker lifecycle (info) and job payloads (debug):
 *
 *   bullmq: worker listening on notes-publish (concurrency 3, max 5 jobs per 1000 ms, 3 attempts)
 *   bullmq: note 1a2b3c4d active (attempt 1/3, waited 12 ms)
 *   bullmq: note 1a2b3c4d completed in 845 ms
 *   bullmq: note 1a2b3c4d failed (attempt 1/3, PUBLISH_TIMEOUT), will retry in 5.0 s
 *   bullmq: queue drained, worker idle
 */
export function attachWorkerLogging(worker: Worker, logger: Logger, options: WorkerLoggingOptions): void {
  const describe = options.describe ?? defaultDescribe;
  const errors = new ErrorThrottle();
  const startedAt = new Map<string, number>();
  const queue = worker.name;

  void worker
    .waitUntilReady()
    .then(() => {
      const limiter = worker.opts.limiter;
      const limit = limiter ? `, max ${limiter.max} jobs per ${limiter.duration} ms` : '';
      logger.info(
        {
          event: 'bullmq.worker.listening',
          queue,
          concurrency: worker.concurrency,
          limiter,
          attempts: options.attempts,
        },
        `bullmq: worker listening on ${queue} (concurrency ${worker.concurrency}${limit}, ${options.attempts} attempts)`,
      );
    })
    .catch((error: unknown) => {
      logger.error({ event: 'bullmq.worker.error', queue, err: error }, 'bullmq: worker could not connect');
    });

  worker.on('active', (job) => {
    const attempt = job.attemptsMade + 1;
    const waitedMs = job.processedOn && job.timestamp ? Math.max(0, job.processedOn - job.timestamp) : undefined;
    if (job.id) startedAt.set(job.id, Date.now());
    logger.info(
      { event: 'bullmq.job.active', queue, jobId: job.id, attempt, attempts: options.attempts, waitedMs },
      `bullmq: ${describe(job)} active (attempt ${attempt}/${options.attempts}${
        waitedMs === undefined ? '' : `, waited ${waitedMs} ms`
      })`,
    );
    logger.debug(
      { event: 'bullmq.job.payload', queue, jobId: job.id, data: job.data, opts: job.opts },
      `bullmq: ${describe(job)} payload`,
    );
  });

  worker.on('progress', (job, progress) => {
    logger.debug(
      { event: 'bullmq.job.progress', queue, jobId: job.id, progress },
      `bullmq: ${describe(job)} progress ${typeof progress === 'number' ? `${progress}%` : JSON.stringify(progress)}`,
    );
  });

  worker.on('completed', (job) => {
    const durationMs = elapsed(job, startedAt);
    logger.info(
      { event: 'bullmq.job.completed', queue, jobId: job.id, attempt: job.attemptsMade, durationMs },
      `bullmq: ${describe(job)} completed${durationMs === undefined ? '' : ` in ${durationMs} ms`}`,
    );
  });

  worker.on('failed', (job, error) => {
    if (!job) {
      logger.error({ event: 'bullmq.job.failed', queue, err: error }, `bullmq: a job failed: ${error.message}`);
      return;
    }
    const durationMs = elapsed(job, startedAt);
    const unrecoverable = error.name === 'UnrecoverableError';
    const ownCode = (error as { code?: unknown }).code;
    const info = options.classify?.(error);
    const permanent = unrecoverable || Boolean(info?.permanent);
    // An UnrecoverableError carries the domain code itself; anything else is classified.
    const code = (unrecoverable && ownCode) || info?.code || ownCode || error.name;
    const attempt = Math.max(1, job.attemptsMade);
    const final = permanent || attempt >= options.attempts;
    const retryInMs = options.backoffMs ? options.backoffMs * 2 ** (attempt - 1) : undefined;
    const outcome = permanent
      ? 'permanent, no retry'
      : final
        ? 'out of attempts, giving up'
        : `will retry${retryInMs === undefined ? '' : ` in ${seconds(retryInMs)}`}`;
    const fields = {
      event: 'bullmq.job.failed',
      queue,
      jobId: job.id,
      attempt,
      attempts: options.attempts,
      code,
      permanent,
      final,
      durationMs,
      reason: error.message,
    };
    const message = `bullmq: ${describe(job)} failed (attempt ${attempt}/${options.attempts}, ${String(code)}), ${outcome}`;
    if (final) logger.error(fields, message);
    else logger.warn(fields, message);
  });

  worker.on('stalled', (jobId) => {
    logger.warn(
      { event: 'bullmq.job.stalled', queue, jobId },
      `bullmq: job ${shortId(jobId)} stalled (its worker stopped renewing the lock); moved back to waiting`,
    );
  });

  worker.on('drained', () => {
    logger.info({ event: 'bullmq.worker.drained', queue }, `bullmq: ${queue} drained, worker idle`);
  });

  worker.on('error', (error) => {
    const hidden = errors.check(error);
    if (hidden === null) return;
    logger.error(
      { event: 'bullmq.worker.error', queue, hidden: hidden || undefined, err: error },
      `bullmq: worker error: ${error.message}${hiddenSuffix(hidden)}`,
    );
  });

  worker.on('paused', () => logger.info({ event: 'bullmq.worker.paused', queue }, 'bullmq: worker paused'));
  worker.on('resumed', () => logger.info({ event: 'bullmq.worker.resumed', queue }, 'bullmq: worker resumed'));
  worker.on('closing', () =>
    logger.info({ event: 'bullmq.worker.closing', queue }, 'bullmq: worker closing, finishing active jobs'),
  );
  worker.on('closed', () => logger.info({ event: 'bullmq.worker.closed', queue }, 'bullmq: worker closed'));
}

function elapsed(job: Job, startedAt: Map<string, number>): number | undefined {
  const local = job.id ? startedAt.get(job.id) : undefined;
  if (job.id) startedAt.delete(job.id);
  if (local !== undefined) return Date.now() - local;
  if (job.processedOn) return (job.finishedOn ?? Date.now()) - job.processedOn;
  return undefined;
}

/** Throttled `error` listener: without one BullMQ prints connection errors with console.error. */
export function attachQueueLogging(queue: Queue, logger: Logger): void {
  const errors = new ErrorThrottle();
  queue.on('error', (error) => {
    const hidden = errors.check(error);
    if (hidden === null) return;
    logger.error(
      { event: 'bullmq.queue.error', queue: queue.name, hidden: hidden || undefined },
      `bullmq: queue ${queue.name} error: ${error.message}${hiddenSuffix(hidden)}`,
    );
  });
}
