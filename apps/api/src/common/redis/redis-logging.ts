import type { Redis, RedisOptions } from 'ioredis';
import type { Logger } from 'pino';
import { plural } from '../logger';

/**
 * Terminal logging for every ioredis connection (main, sub and the BullMQ ones).
 *
 *   redis:sub ready redis://localhost:6380/1
 *   redis:main connection lost redis://localhost:6380/1
 *   redis:main reconnecting (attempt 2, next try in 400 ms)
 *   redis:main error: connect ECONNREFUSED 127.0.0.1:6380 (4 similar hidden)
 *   redis:main ready again redis://localhost:6380/1 (after 5 attempts, down 6.2 s)
 *
 * Errors repeat on every reconnect attempt, so identical ones are shown once per
 * 30 seconds with a count of the hidden ones. Passwords are never printed.
 */

type LogTask = (logger: Logger) => void;

const ERROR_WINDOW_MS = 30_000;
const MAX_PENDING_LINES = 200;
/** A disconnect shorter than this (BullMQ reopening a connection) is only a debug line. */
const BLIP_MS = 2_000;

let boundLogger: Logger | null = null;
const pendingLines: LogTask[] = [];
let shuttingDown = false;

/** Called once by LoggerModule. Lines from connections opened earlier are flushed now. */
export function bindRedisLogger(logger: Logger): void {
  boundLogger = logger;
  for (const task of pendingLines.splice(0)) task(logger);
}

function withLogger(task: LogTask): void {
  if (boundLogger) task(boundLogger);
  else if (pendingLines.length < MAX_PENDING_LINES) pendingLines.push(task);
}

/** From now on a closed connection is expected: log it as info, not as a lost connection. */
export function markRedisShutdown(): void {
  shuttingDown = true;
}

/** Connection label. Mutable because BullMQ connections are named just after they open. */
export interface RedisLabel {
  name: string;
}

type TargetOptions = Pick<RedisOptions, 'host' | 'port' | 'db' | 'password' | 'username' | 'tls'>;

/** `redis://localhost:6380/1`, with `***@` instead of any credentials. */
export function redisTarget(options: TargetOptions): string {
  const scheme = options.tls ? 'rediss' : 'redis';
  const auth = options.password || options.username ? '***@' : '';
  return `${scheme}://${auth}${options.host ?? 'localhost'}:${options.port ?? 6379}/${options.db ?? 0}`;
}

function errorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : undefined;
}

/**
 * Shows each distinct error once per window. `check` returns null to stay quiet, or the
 * number of identical errors hidden since that error was last shown.
 */
export class ErrorThrottle {
  private readonly seen = new Map<string, { at: number; hidden: number }>();

  constructor(private readonly windowMs = ERROR_WINDOW_MS) {}

  check(error: unknown, now = Date.now()): number | null {
    const message = error instanceof Error ? error.message : String(error);
    const key = `${errorCode(error) ?? ''}|${message}`;
    const entry = this.seen.get(key);
    if (entry && now - entry.at < this.windowMs) {
      entry.hidden += 1;
      return null;
    }
    if (this.seen.size > 50) this.seen.clear();
    this.seen.set(key, { at: now, hidden: 0 });
    return entry?.hidden ?? 0;
  }

  reset(): void {
    this.seen.clear();
  }
}

/** `(3 similar hidden)` or an empty string. */
export function hiddenSuffix(hidden: number): string {
  return hidden > 0 ? ` (${hidden} similar hidden)` : '';
}

/**
 * Logs the lifecycle of one ioredis connection: connect (debug), ready, connection lost,
 * reconnecting with attempt and delay, throttled errors, close and end.
 */
export function watchRedisConnection(client: Redis, label: RedisLabel | string, logger?: Logger): void {
  const ref: RedisLabel = typeof label === 'string' ? { name: label } : label;
  const target = redisTarget(client.options);
  const log = (task: LogTask): void => (logger ? task(logger) : withLogger(task));
  const throttle = new ErrorThrottle();
  let attempts = 0;
  let everReady = false;
  let downSince: number | null = null;
  // BullMQ closes and reopens its blocking connection on purpose. "Lost" and "ended"
  // are only reported if the connection is not back within BLIP_MS.
  let pendingLost: NodeJS.Timeout | null = null;
  let pendingEnd: NodeJS.Timeout | null = null;
  const cancelPending = (): boolean => {
    const hadPending = pendingLost !== null || pendingEnd !== null;
    if (pendingLost) clearTimeout(pendingLost);
    if (pendingEnd) clearTimeout(pendingEnd);
    pendingLost = null;
    pendingEnd = null;
    return hadPending;
  };

  client.on('connect', () => {
    if (pendingEnd) {
      clearTimeout(pendingEnd);
      pendingEnd = null;
    }
    log((l) =>
      l.debug({ event: 'redis.connect', conn: ref.name }, `redis:${ref.name} connected to ${target}`),
    );
  });

  client.on('ready', () => {
    const blip = cancelPending();
    const recovered = everReady && downSince !== null;
    const downFor = downSince === null ? 0 : (Date.now() - downSince) / 1000;
    const tried = attempts;
    everReady = true;
    attempts = 0;
    downSince = null;
    throttle.reset();
    if (recovered && blip) {
      log((l) =>
        l.debug(
          { event: 'redis.ready', conn: ref.name, downMs: Math.round(downFor * 1000) },
          `redis:${ref.name} reconnected after a ${downFor.toFixed(1)} s disconnect`,
        ),
      );
      return;
    }
    log((l) =>
      l.info(
        {
          event: 'redis.ready',
          conn: ref.name,
          ...(recovered ? { attempts: tried, downMs: Math.round(downFor * 1000) } : {}),
        },
        recovered
          ? `redis:${ref.name} ready again ${target} (after ${plural(tried, 'attempt')}, down ${downFor.toFixed(1)} s)`
          : `redis:${ref.name} ready ${target}`,
      ),
    );
  });

  client.on('reconnecting', (delay: unknown) => {
    attempts += 1;
    downSince ??= Date.now();
    // First three attempts, then every tenth: enough to see it is still trying.
    if (attempts > 3 && attempts % 10 !== 0) return;
    const attempt = attempts;
    const delayMs = typeof delay === 'number' ? delay : undefined;
    log((l) =>
      l.warn(
        { event: 'redis.reconnecting', conn: ref.name, attempt, delayMs },
        `redis:${ref.name} reconnecting (attempt ${attempt}${delayMs === undefined ? '' : `, next try in ${delayMs} ms`})`,
      ),
    );
  });

  client.on('error', (error: Error) => {
    const hidden = throttle.check(error);
    if (hidden === null) return;
    log((l) =>
      l.error(
        { event: 'redis.error', conn: ref.name, code: errorCode(error), hidden: hidden || undefined },
        `redis:${ref.name} error: ${error.message}${hiddenSuffix(hidden)}`,
      ),
    );
  });

  client.on('close', () => {
    if (shuttingDown) {
      log((l) => l.debug({ event: 'redis.close', conn: ref.name }, `redis:${ref.name} closing`));
      return;
    }
    if (downSince !== null) return;
    downSince = Date.now();
    if (!everReady || pendingLost) return;
    pendingLost = setTimeout(() => {
      pendingLost = null;
      log((l) =>
        l.warn({ event: 'redis.close', conn: ref.name }, `redis:${ref.name} connection lost ${target}`),
      );
    }, BLIP_MS);
    pendingLost.unref();
  });

  client.on('end', () => {
    if (shuttingDown) {
      log((l) => l.info({ event: 'redis.end', conn: ref.name }, `redis:${ref.name} closed`));
      return;
    }
    if (pendingEnd) return;
    pendingEnd = setTimeout(() => {
      pendingEnd = null;
      log((l) =>
        l.error(
          { event: 'redis.end', conn: ref.name },
          `redis:${ref.name} connection ended; ioredis will not retry`,
        ),
      );
    }, BLIP_MS);
    pendingEnd.unref();
  });
}
