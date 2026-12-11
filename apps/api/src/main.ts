import 'reflect-metadata';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { Logger } from 'pino';
import { QUEUE_NAME } from '@emni/shared';
import { AppModule } from './app.module';
import { LOGGER, PinoNestLogger, createLogger } from './common/logger';
import { requestContextMiddleware } from './common/middleware/request-context.middleware';
import { httpLoggingMiddleware } from './common/middleware/http-logging.middleware';

function maskUrl(raw: string | undefined): string {
  if (!raw) return 'unset';
  try {
    const url = new URL(raw);
    return `${url.protocol}//${url.hostname}${url.port ? `:${url.port}` : ''}${url.pathname}`;
  } catch {
    return 'invalid';
  }
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const config = app.get(ConfigService);
  const logger = app.get<Logger>(LOGGER);

  app.useLogger(new PinoNestLogger(logger));
  app.setGlobalPrefix('api/v1');
  app.use(requestContextMiddleware);
  app.use(httpLoggingMiddleware(logger));
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());

  const webOrigins = (config.get<string>('WEB_ORIGIN') ?? 'http://localhost:3100')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  app.enableCors({
    origin: webOrigins,
    credentials: true,
    exposedHeaders: ['x-request-id'],
  });
  app.enableShutdownHooks();

  const port = Number(config.get<string>('API_PORT') ?? 4000);
  await app.listen(port, '0.0.0.0');

  logger.info(
    {
      event: 'app.started',
      port,
      env: config.get('NODE_ENV') ?? 'development',
      database: maskUrl(config.get<string>('DATABASE_URL')),
      redis: maskUrl(config.get<string>('REDIS_URL')),
      queue: QUEUE_NAME,
      scheduler: config.get('SCHEDULER_ENABLED') !== 'false',
      trustThreshold: config.get('TRUST_THRESHOLD') ?? '3',
    },
    `API listening on http://localhost:${port}/api/v1`,
  );
}

bootstrap().catch((error: unknown) => {
  const logger = createLogger({ level: 'error', pretty: true });
  logger.fatal({ err: error instanceof Error ? error.stack : error }, 'API failed to start');
  // Setting exitCode alone is not enough: BullMQ workers keep the event loop alive,
  // so a port-bind (EADDRINUSE) or migration-guard failure used to leave this process
  // running as a zombie consumer with stale code. Flush the fatal line, then exit hard.
  logger.flush(() => process.exit(1));
  // Some transports never call back (or there is no transport at all); never hang here.
  setTimeout(() => process.exit(1), 1_000).unref();
});
