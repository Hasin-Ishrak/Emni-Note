import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { requestContext, type RequestStore } from '../request-context';

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const requestId = (req.header('x-request-id') ?? '').trim() || randomUUID();
  const store: RequestStore = {
    requestId,
    ip: req.ip,
    userAgent: req.header('user-agent') ?? undefined,
  };
  res.setHeader('x-request-id', requestId);
  requestContext.run(store, () => next());
}
