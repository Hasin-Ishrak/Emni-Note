import type { ScheduledJobInfo } from '../scheduler/schedules';

export interface CheckOutcome {
  ok: boolean;
  latencyMs?: number;
  error?: string;
}

export interface StartupReport {
  bootMs: number;
  apiUrl: string;
  webOrigins: string[];
  postgres: CheckOutcome & { target: string; applied?: number; bundled?: number };
  redis: CheckOutcome & { target: string };
  bullmq: CheckOutcome & {
    queue: string;
    running: boolean;
    concurrency?: number;
    limiter?: { max: number; duration: number };
    counts?: Record<string, number>;
    /** Set when BullMQ and REDIS_URL point at different Redis databases. */
    dbMismatch?: { bullmq: number; redisUrl: number };
  };
  scheduler: { enabled: boolean; jobs: ScheduledJobInfo[] };
  cloudinary: boolean;
  cache: boolean;
}

const OK = '✔';
const DOWN = '✖';
const OFF = '•';
const WARN = '⚠';

function row(mark: string, label: string, text: string): string {
  return `  ${mark} ${label.padEnd(11)} ${text}`;
}

export function formatCounts(counts: Record<string, number> | undefined): string {
  if (!counts) return 'job counts unknown';
  return Object.entries(counts)
    .map(([state, count]) => `${count} ${state}`)
    .join(', ');
}

/**
 * The block printed once the API listens. Every line starts with ✔ (ok), ✖ (down),
 * • (switched off) or ⚠ (works, but check this), so a glance tells whether boot was clean.
 */
export function formatStartupBanner(report: StartupReport): string {
  const { postgres, redis, bullmq, scheduler } = report;
  const healthy = postgres.ok && redis.ok && bullmq.ok;
  const lines = [
    healthy
      ? `Emni API ready in ${(report.bootMs / 1000).toFixed(1)} s`
      : `Emni API started in ${(report.bootMs / 1000).toFixed(1)} s, but some checks failed`,
    row(OK, 'API', `${report.apiUrl}  (readiness: ${report.apiUrl}/health/ready)`),
    row(OK, 'Web origin', report.webOrigins.join(', ') || 'none'),
  ];

  const migrations =
    postgres.applied === undefined
      ? ''
      : ` · ${postgres.applied}${postgres.bundled === undefined ? '' : `/${postgres.bundled}`} migrations applied`;
  lines.push(
    postgres.ok
      ? row(OK, 'Postgres', `ok in ${postgres.latencyMs ?? '?'} ms${migrations} · ${postgres.target}`)
      : row(DOWN, 'Postgres', `DOWN: ${postgres.error ?? 'unknown error'} · ${postgres.target}`),
  );
  if (postgres.ok && postgres.bundled !== undefined && (postgres.applied ?? 0) < postgres.bundled) {
    lines.push(row(WARN, '', 'database is behind this build: run pnpm db:migrate'));
  }

  lines.push(
    redis.ok
      ? row(OK, 'Redis', `ok in ${redis.latencyMs ?? '?'} ms · ${redis.target} (main + sub)`)
      : row(DOWN, 'Redis', `DOWN: ${redis.error ?? 'unknown error'} · ${redis.target}`),
  );

  if (bullmq.ok) {
    const limit = bullmq.limiter ? ` · max ${bullmq.limiter.max} jobs/${bullmq.limiter.duration} ms` : '';
    lines.push(
      row(
        OK,
        'BullMQ',
        `worker listening on ${bullmq.queue} · concurrency ${bullmq.concurrency ?? '?'}${limit} · ${formatCounts(bullmq.counts)}`,
      ),
    );
  } else {
    lines.push(
      row(DOWN, 'BullMQ', `worker NOT listening on ${bullmq.queue}${bullmq.error ? `: ${bullmq.error}` : ''}`),
    );
  }
  if (bullmq.dbMismatch) {
    lines.push(
      row(
        WARN,
        '',
        `BullMQ uses Redis db ${bullmq.dbMismatch.bullmq} but REDIS_URL selects db ${bullmq.dbMismatch.redisUrl}`,
      ),
    );
  }

  const jobs = scheduler.jobs.map((job) => `${job.name} (${job.every})`).join(', ') || 'no jobs';
  lines.push(
    scheduler.enabled
      ? row(OK, 'Scheduler', `on · ${jobs}`)
      : row(OFF, 'Scheduler', `off (SCHEDULER_ENABLED=false) · ${jobs} will not run`),
  );
  lines.push(
    report.cloudinary
      ? row(OK, 'Cloudinary', 'configured')
      : row(OFF, 'Cloudinary', 'not configured, image uploads are off'),
  );
  lines.push(report.cache ? row(OK, 'Cache', 'enabled') : row(OFF, 'Cache', 'disabled (CACHE_ENABLED=false)'));
  return lines.join('\n');
}
