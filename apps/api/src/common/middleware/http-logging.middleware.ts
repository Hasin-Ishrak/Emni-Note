import type { NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';
import { currentStore } from '../request-context';

/** Probes polled by `pnpm dev` and load balancers: debug when healthy, so they do not flood the terminal. */
const QUIET_PATH = /^\/api\/v1\/health(\/|\?|$)/;

/** One line per request: `GET /api/v1/notes 200 12.3 ms`. */
export function httpLoggingMiddleware(logger: Logger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Math.round((Number(process.hrtime.bigint() - startedAt) / 1_000_000) * 10) / 10;
      const store = currentStore();
      const status = res.statusCode;
      const level =
        status >= 500 ? 'error' : status >= 400 ? 'warn' : QUIET_PATH.test(req.originalUrl) ? 'debug' : 'info';
      logger[level](
        {
          event: 'http.request',
          // Grouped so the terminal can hide what the message already says.
          http: { method: req.method, path: req.originalUrl, status, durationMs },
          actorId: store?.userId,
          role: store?.role,
        },
        `${req.method} ${req.originalUrl} ${status} ${durationMs} ms`,
      );
    });
    next();
  };
}
