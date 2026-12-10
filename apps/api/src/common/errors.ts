import { errors, type ErrorCode } from '@emni/shared';

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details?: unknown;
  readonly causeError?: unknown;

  constructor(code: ErrorCode, message?: string, details?: unknown, causeError?: unknown) {
    super(message ?? errors[code].user);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
    this.causeError = causeError;
  }

  get status(): number {
    return errors[this.code].status;
  }

  get definition() {
    return errors[this.code];
  }
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}

export function toAppError(value: unknown): AppError {
  if (isAppError(value)) return value;
  const message = value instanceof Error ? value.message : String(value);

  if (/ECONNREFUSED|ETIMEDOUT|ENOTFOUND|connection terminated|timeout exceeded/i.test(message)) {
    return new AppError('DB_UNAVAILABLE', undefined, undefined, value);
  }
  if (/redis|ECONNRESET/i.test(message)) {
    return new AppError('REDIS_UNAVAILABLE', undefined, undefined, value);
  }
  return new AppError('INTERNAL', undefined, undefined, value);
}

export interface ErrorBody {
  error: {
    code: ErrorCode;
    userMessage: string;
    hint: string;
    details?: unknown;
    requestId?: string;
  };
}

export function buildErrorBody(error: AppError, requestId?: string): ErrorBody {
  const definition = error.definition;
  return {
    error: {
      code: error.code,
      userMessage: definition.user,
      hint: definition.hint,
      ...(error.details === undefined ? {} : { details: error.details }),
      ...(requestId ? { requestId } : {}),
    },
  };
}
