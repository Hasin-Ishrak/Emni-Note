import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Logger } from 'pino';
import { LOGGER, createLogger } from './logger';
import { bindRedisLogger } from './redis/redis-logging';

@Global()
@Module({
  providers: [
    {
      provide: LOGGER,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Logger => {
        const logger = createLogger({
          level: config.get<string>('LOG_LEVEL') ?? 'info',
          pretty: config.get<string>('LOG_PRETTY') !== 'false',
        });
        // BullMQ opens its Redis connections outside Nest DI; their lifecycle lines
        // are buffered until this logger exists.
        bindRedisLogger(logger);
        return logger;
      },
    },
  ],
  exports: [LOGGER],
})
export class LoggerModule {}
