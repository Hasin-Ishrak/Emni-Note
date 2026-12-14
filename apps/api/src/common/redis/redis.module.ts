import { Global, Inject, Injectable, Module, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';
import { LOGGER } from '../logger';
import { markRedisShutdown, redisTarget, watchRedisConnection } from './redis-logging';

@Injectable()
export class RedisService implements OnModuleDestroy {
  /** Commands: note cache, scheduler locks, SSE replay logs and pub/sub publishing. Logged as `redis:main`. */
  readonly client: Redis;
  /** Subscriber-mode connection for the SSE hub. Logged as `redis:sub`. */
  readonly subscriber: Redis;

  constructor(
    config: ConfigService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    const url = config.getOrThrow<string>('REDIS_URL');
    this.client = this.createClient(url, 'main');
    this.subscriber = this.createClient(url, 'sub');
  }

  /** `redis://localhost:6380/1` (credentials masked). */
  get target(): string {
    return redisTarget(this.client.options);
  }

  private createClient(url: string, label: string): Redis {
    const client = new Redis(url, {
      connectionName: `emni:${label}`,
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      retryStrategy: (times) => Math.min(times * 200, 3000),
    });
    watchRedisConnection(client, label, this.logger);
    return client;
  }

  async ping(): Promise<number> {
    const started = Date.now();
    await this.client.ping();
    return Date.now() - started;
  }

  async onModuleDestroy(): Promise<void> {
    markRedisShutdown();
    await Promise.allSettled([this.client.quit(), this.subscriber.quit()]);
  }
}

@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
