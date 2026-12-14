import 'reflect-metadata';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { Logger } from 'pino';
import { AppModule } from './app.module';
import { LOGGER, PinoNestLogger, createLogger } from './common/logger';
import { requestContextMiddleware } from './common/middleware/request-context.middleware';
import { httpLoggingMiddleware } from './common/middleware/http-logging.middleware';
import { installBullmqConnectionLogging } from './common/redis/bullmq-logging';
import { markRedisShutdown } from './common/redis/redis-logging';
import { RuntimeMonitor } from './modules/health/runtime-monitor.service';

async function bootstrap(): Promise<void> {
  // Before Nest creates the queues, so every BullMQ Redis connection is logged.
  installBullmqConnectionLogging();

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

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      // Closed Redis connections from here on are expected, not "connection lost".
      markRedisShutdown();
      logger.info({ event: 'app.shutdown', signal }, `api: ${signal} received, shutting down`);
    });
  }

  // Scheduler jobs, then the ready banner: API, Postgres, Redis, BullMQ, Cloudinary, cache.
  await app
    .get(RuntimeMonitor)
    .logStartupReport({ port, bootMs: Math.round(process.uptime() * 1000) })
    .catch((error: unknown) =>
      logger.warn({ event: 'app.ready', err: error }, 'API is listening, but the startup report failed'),
    );
}

bootstrap().catch((error: unknown) => {
  const logger = createLogger({ level: 'error', pretty: true });
  logger.fatal({ err: error }, `API failed to start: ${error instanceof Error ? error.message : String(error)}`);
  // Setting exitCode alone is not enough: BullMQ workers keep the event loop alive,
  // so a port-bind (EADDRINUSE) or migration-guard failure used to leave this process
  // running as a zombie consumer with stale code. Flush the fatal line, then exit hard.
  logger.flush(() => process.exit(1));
  // Some transports never call back (or there is no transport at all); never hang here.
  setTimeout(() => process.exit(1), 1_000).unref();
});
