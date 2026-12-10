import { Global, Inject, Injectable, Module, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';
import { LOGGER } from '../logger';

@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;
  readonly subscriber: Redis;

  constructor(
    config: ConfigService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    const url = config.getOrThrow<string>('REDIS_URL');
    this.client = this.createClient(url, 'emni:client');
    this.subscriber = this.createClient(url, 'emni:subscriber');
  }

  private createClient(url: string, name: string): Redis {
    const client = new Redis(url, {
      connectionName: name,
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      retryStrategy: (times) => Math.min(times * 200, 3000),
    });
    client.on('connect', () => this.logger.info({ event: 'redis.connect', name }, 'Redis connected'));
    client.on('reconnecting', () =>
      this.logger.warn({ event: 'redis.reconnect', name }, 'Redis reconnecting'),
    );
    client.on('error', (error) =>
      this.logger.error({ event: 'redis.command.failed', name, err: error.message }, 'Redis error'),
    );
    return client;
  }

  async ping(): Promise<number> {
    const started = Date.now();
    await this.client.ping();
    return Date.now() - started;
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([this.client.quit(), this.subscriber.quit()]);
  }
}

@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
