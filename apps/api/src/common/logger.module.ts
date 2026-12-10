import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Logger } from 'pino';
import { LOGGER, createLogger } from './logger';

@Global()
@Module({
  providers: [
    {
      provide: LOGGER,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Logger =>
        createLogger({
          level: config.get<string>('LOG_LEVEL') ?? 'info',
          pretty: config.get<string>('LOG_PRETTY') !== 'false',
        }),
    },
  ],
  exports: [LOGGER],
})
export class LoggerModule {}
