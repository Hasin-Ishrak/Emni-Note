import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { Logger } from 'pino';
import { NoteCacheService } from './note-cache.service';
import type { RedisService } from '../../common/redis/redis.module';

function buildService(): NoteCacheService {
  const config = { get: () => 'true' } as unknown as ConfigService;
  const redis = { client: {} } as unknown as RedisService;
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as Logger;
  return new NoteCacheService(config, redis, logger);
}

describe('DAILY note cache TTL', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('expires at the next local midnight in UTC', () => {
    vi.setSystemTime(new Date('2026-12-11T18:00:00.000Z'));
    expect(buildService().ttlSecondsUntilEndOfDay('UTC')).toBe(6 * 3600);
  });

  it('uses the requester timezone, not the server timezone', () => {
    vi.setSystemTime(new Date('2026-12-11T18:00:00.000Z'));
    // 18:00 UTC is 23:30 in Kolkata, so only 30 minutes remain.
    expect(buildService().ttlSecondsUntilEndOfDay('Asia/Kolkata')).toBe(30 * 60);
    // 18:00 UTC is 13:00 in New York, so 11 hours remain.
    expect(buildService().ttlSecondsUntilEndOfDay('America/New_York')).toBe(11 * 3600);
  });

  it('clamps the TTL into a sane range and falls back to UTC for a bad timezone', () => {
    vi.setSystemTime(new Date('2026-12-11T23:59:59.500Z'));
    const service = buildService();
    expect(service.ttlSecondsUntilEndOfDay('UTC')).toBeGreaterThanOrEqual(60);
    expect(service.ttlSecondsUntilEndOfDay('Not/AZone')).toBeGreaterThanOrEqual(60);

    vi.setSystemTime(new Date('2026-12-11T00:00:00.000Z'));
    expect(service.ttlSecondsUntilEndOfDay('UTC')).toBeLessThanOrEqual(86_400);
  });
});
