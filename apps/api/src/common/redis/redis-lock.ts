import { randomUUID } from 'node:crypto';
import type { RedisService } from './redis.module';

const RELEASE_LOCK_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`;

/**
 * Runs `work` only if this process wins the Redis lock `key` (SET NX PX). Returns
 * `{ ran: false }` when another instance holds it. The lock is released by token, so a
 * slow run never frees a lock that already passed to someone else.
 */
export async function withRedisLock<T>(
  redis: RedisService,
  key: string,
  ttlMs: number,
  work: () => Promise<T>,
): Promise<{ ran: true; result: T } | { ran: false }> {
  const token = randomUUID();
  const acquired = await redis.client.set(key, token, 'PX', ttlMs, 'NX');
  if (acquired !== 'OK') return { ran: false };
  try {
    return { ran: true, result: await work() };
  } finally {
    await redis.client.eval(RELEASE_LOCK_SCRIPT, 1, key, token).catch(() => undefined);
  }
}
