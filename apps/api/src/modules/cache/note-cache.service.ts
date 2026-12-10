import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { redisKeys } from '@emni/shared';
import type { Logger } from 'pino';
import { NoteCachePort } from '../../common/ports';
import { LOGGER } from '../../common/logger';
import { RedisService } from '../../common/redis/redis.module';

const VERSION_TTL_SECONDS = 2 * 86_400;
const MIN_TTL_SECONDS = 60;
const MAX_TTL_SECONDS = 86_400;

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/**
 * DAILY note cache backed by Redis. Every method is best-effort: a Redis
 * failure is logged and treated as a miss so reads always fall back to Postgres.
 */
@Injectable()
export class NoteCacheService implements NoteCachePort {
  private readonly enabled: boolean;

  constructor(
    config: ConfigService,
    private readonly redis: RedisService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    this.enabled = config.get<string>('CACHE_ENABLED') !== 'false';
  }

  async get(noteId: string): Promise<string | null> {
    if (!this.enabled) return null;

    const key = redisKeys.noteCache(noteId);
    try {
      const value = await this.redis.client.get(key);
      if (value === null) {
        this.logger.info({ event: 'cache.miss', key, ttl: 0 }, 'Note cache miss');
        return null;
      }

      const remaining = await this.redis.client.ttl(key);
      const ttl = remaining > 0 ? remaining : 0;
      this.logger.info({ event: 'cache.hit', key, ttl }, 'Note cache hit');
      return value;
    } catch (error) {
      this.logger.warn(
        { event: 'redis.command.failed', op: 'cache.get', key, err: this.describe(error) },
        'Note cache read failed; falling back to Postgres',
      );
      return null;
    }
  }

  async set(noteId: string, payload: string, ttlSeconds: number): Promise<void> {
    if (!this.enabled) return;

    const key = redisKeys.noteCache(noteId);
    const ttl = Math.max(1, Math.floor(ttlSeconds));
    try {
      await this.redis.client.set(key, payload, 'EX', ttl);
    } catch (error) {
      this.logger.warn(
        { event: 'redis.command.failed', op: 'cache.set', key, ttl, err: this.describe(error) },
        'Note cache write failed',
      );
    }
  }

  async invalidate(noteId: string, authorId: string): Promise<void> {
    if (!this.enabled) return;

    const key = redisKeys.noteCache(noteId);
    const versionKey = redisKeys.noteCacheVersion(authorId);
    try {
      await this.redis.client.del(key);
      await this.redis.client
        .multi()
        .incr(versionKey)
        .expire(versionKey, VERSION_TTL_SECONDS)
        .exec();
      this.logger.info({ event: 'cache.invalidated', key, ttl: 0 }, 'Note cache invalidated');
    } catch (error) {
      this.logger.warn(
        {
          event: 'redis.command.failed',
          op: 'cache.invalidate',
          key,
          versionKey,
          err: this.describe(error),
        },
        'Note cache invalidation failed',
      );
    }
  }

  ttlSecondsUntilEndOfDay(timezone: string): number {
    try {
      return this.computeTtlSeconds(timezone);
    } catch {
      return this.computeTtlSeconds('UTC');
    }
  }

  private computeTtlSeconds(timezone: string): number {
    const now = new Date();
    const parts = this.zonedParts(now, timezone);
    // Wall-clock midnight of the next local day, expressed as if it were UTC.
    const nextMidnightWallClock = Date.UTC(parts.year, parts.month - 1, parts.day + 1, 0, 0, 0);

    // Convert the wall-clock instant back to a real UTC instant, twice so a DST
    // transition around midnight settles on the correct offset.
    let target = nextMidnightWallClock - this.offsetMs(new Date(nextMidnightWallClock), timezone);
    target = nextMidnightWallClock - this.offsetMs(new Date(target), timezone);

    const seconds = Math.floor((target - now.getTime()) / 1000);
    return Math.min(MAX_TTL_SECONDS, Math.max(MIN_TTL_SECONDS, seconds));
  }

  private zonedParts(date: Date, timezone: string): ZonedParts {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const parts = formatter.formatToParts(date);
    const read = (type: string): number => {
      const part = parts.find((candidate) => candidate.type === type);
      return part ? Number(part.value) : 0;
    };
    return {
      year: read('year'),
      month: read('month'),
      day: read('day'),
      hour: read('hour'),
      minute: read('minute'),
      second: read('second'),
    };
  }

  private offsetMs(date: Date, timezone: string): number {
    const parts = this.zonedParts(date, timezone);
    const asUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    return asUtc - Math.floor(date.getTime() / 1000) * 1000;
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
