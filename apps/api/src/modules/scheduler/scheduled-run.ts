import type { Logger } from 'pino';
import type { RedisService } from '../../common/redis/redis.module';
import { withRedisLock } from '../../common/redis/redis-lock';

export interface ScheduledRun<T> {
  /** Log prefix, e.g. "announce", "recover", "media cleanup". */
  job: string;
  lockKey: string;
  lockTtlMs: number;
  work: () => Promise<T>;
  /** One line result, e.g. "2 notes announced". */
  summarize: (result: T) => string;
  /** Structured fields for the result line. */
  fields?: (result: T) => Record<string, unknown>;
}

export type ScheduledRunOutcome<T> =
  | { status: 'ran'; result: T; durationMs: number }
  | { status: 'skipped'; durationMs: number }
  | { status: 'failed'; error: unknown; durationMs: number };

/**
 * Runs one cron tick under its Redis lock and logs every step, so a terminal shows
 * whether the scheduler is healthy:
 *
 *   announce: started
 *   announce: lock acquired (emni:lock:scheduler:announce)
 *   announce: 2 notes announced in 41 ms
 *
 *   recover: started
 *   recover: skipped, another instance holds emni:lock:scheduler:recover
 *
 * Never throws: a failure is logged with its stack and returned.
 */
export async function runScheduledJob<T>(
  redis: RedisService,
  logger: Logger,
  run: ScheduledRun<T>,
): Promise<ScheduledRunOutcome<T>> {
  const started = Date.now();
  const base = { event: 'scheduler.run', job: run.job };
  logger.info({ ...base, step: 'start' }, `${run.job}: started`);
  try {
    const outcome = await withRedisLock(redis, run.lockKey, run.lockTtlMs, () => {
      logger.info({ ...base, step: 'lock', lock: run.lockKey }, `${run.job}: lock acquired (${run.lockKey})`);
      return run.work();
    });
    const durationMs = Date.now() - started;
    if (!outcome.ran) {
      logger.info(
        { ...base, step: 'skipped', lock: run.lockKey, durationMs },
        `${run.job}: skipped, another instance holds ${run.lockKey}`,
      );
      return { status: 'skipped', durationMs };
    }
    logger.info(
      { ...base, step: 'done', durationMs, ...run.fields?.(outcome.result) },
      `${run.job}: ${run.summarize(outcome.result)} in ${durationMs} ms`,
    );
    return { status: 'ran', result: outcome.result, durationMs };
  } catch (error) {
    const durationMs = Date.now() - started;
    logger.error(
      { ...base, step: 'failed', durationMs, err: error },
      `${run.job}: failed after ${durationMs} ms: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { status: 'failed', error, durationMs };
  }
}
