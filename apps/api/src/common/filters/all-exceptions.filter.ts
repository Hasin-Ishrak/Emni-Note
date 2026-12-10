import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Inject,
  Injectable,
  Optional,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Logger } from 'pino';
import { AppError, buildErrorBody, toAppError } from '../errors';
import { LOGGER } from '../logger';
import { currentRequestId } from '../request-context';
import { AuditService } from '../../modules/audit/audit.service';

@Catch()
@Injectable()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(
    @Optional() private readonly audit?: AuditService,
    @Optional() @Inject(LOGGER) private readonly logger?: Logger,
  ) {}

  async catch(exception: unknown, host: ArgumentsHost): Promise<void> {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const requestId = currentRequestId();

    const appError = this.normalise(exception);
    const status = appError.status;
    const level = status >= 500 ? 'error' : 'warn';

    this.logger?.[level](
      {
        event: 'http.error',
        method: request.method,
        path: request.originalUrl,
        status,
        code: appError.code,
        err: exception instanceof Error ? { type: exception.name, message: exception.message } : exception,
      },
      appError.definition.admin,
    );

    if (this.audit && status >= 500) {
      await this.audit
        .recordSystem({
          action: 'http.error',
          outcome: 'FAILURE',
          severity: 'ERROR',
          messageCode: appError.code,
          message: appError.definition.admin,
          entityType: 'request',
          entityId: request.originalUrl,
          metadata: { method: request.method, status, detail: appError.message },
        })
        .catch(() => undefined);
    }

    if (response.headersSent) return;
    response.status(status).json(buildErrorBody(appError, requestId));
  }

  private normalise(exception: unknown): AppError {
    if (exception instanceof AppError) return exception;
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (status === 401) return new AppError('UNAUTHENTICATED');
      if (status === 403) return new AppError('FORBIDDEN');
      if (status === 404) return new AppError('NOT_FOUND');
      if (status === 429) return new AppError('RATE_LIMITED');
      if (status === 409) return new AppError('CONFLICT');
      if (status >= 400 && status < 500) return new AppError('VALIDATION_FAILED');
      return new AppError('INTERNAL', undefined, undefined, exception);
    }
    return toAppError(exception);
  }
}
