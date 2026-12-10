import type { NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';
import { currentStore } from '../request-context';

export function httpLoggingMiddleware(logger: Logger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      const store = currentStore();
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      logger[level](
        {
          event: 'http.request',
          method: req.method,
          path: req.originalUrl,
          status: res.statusCode,
          durationMs: Math.round(durationMs * 10) / 10,
          actorId: store?.userId,
          role: store?.role,
        },
        'http request',
      );
    });
    next();
  };
}
