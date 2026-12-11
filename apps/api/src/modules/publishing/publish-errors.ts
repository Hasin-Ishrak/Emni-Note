import type { ErrorCode } from '@emni/shared';
import { AppError, toAppError } from '../../common/errors';
import { isMediaError } from '../media/media-errors';

export interface FailedAttachment {
  id: string;
  name: string;
}

/** Codes that retrying the same job can never fix. They end the job at once. */
export const PERMANENT_PUBLISH_CODES: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  'NOTE_CONTENT_INVALID',
  'NOT_FOUND',
  'INVALID_TRANSITION',
  'VALIDATION_FAILED',
  'ATTACHMENT_TOO_LARGE',
  'ATTACHMENT_TYPE_NOT_ALLOWED',
  'ATTACHMENT_LIMIT_REACHED',
  'ATTACHMENT_UPLOAD_INCOMPLETE',
  'MEDIA_NOT_CONFIGURED',
  'STORAGE_AUTH_FAILED',
]);

/**
 * A publish step failed. Carries the catalogue code, whether a retry may help, and
 * the image that caused it so the writer can be told "holiday.png was not sent".
 */
export class PublishStepError extends Error {
  readonly code: ErrorCode;
  readonly permanent: boolean;
  readonly attachment: FailedAttachment | null;

  constructor(
    code: ErrorCode,
    options: { permanent?: boolean; detail?: string; attachment?: FailedAttachment | null } = {},
  ) {
    super(options.detail ? `${code}: ${options.detail}` : code);
    this.name = 'PublishStepError';
    this.code = code;
    this.permanent = options.permanent ?? PERMANENT_PUBLISH_CODES.has(code);
    this.attachment = options.attachment ?? null;
  }
}

export interface PublishFailure {
  code: ErrorCode;
  /** True: throw UnrecoverableError, no retry. False: BullMQ retries with backoff. */
  permanent: boolean;
  /** Server side detail for logs and publish_jobs.last_error. Never shown to readers. */
  detail: string;
  attachment: FailedAttachment | null;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Pure mapping from anything a publish job can throw to a catalogue code and retry decision. */
export function classifyPublishError(error: unknown): PublishFailure {
  if (error instanceof PublishStepError) {
    return {
      code: error.code,
      permanent: error.permanent,
      detail: error.message,
      attachment: error.attachment,
    };
  }
  if (isMediaError(error)) {
    return { code: error.code, permanent: !error.transient, detail: error.message, attachment: null };
  }
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'PublishTimeoutError')) {
    return { code: 'PUBLISH_TIMEOUT', permanent: false, detail: error.message, attachment: null };
  }
  if (error instanceof AppError) {
    return {
      code: error.code,
      permanent: PERMANENT_PUBLISH_CODES.has(error.code),
      detail: error.message,
      attachment: null,
    };
  }
  const mapped = toAppError(error);
  const code: ErrorCode = mapped.code === 'INTERNAL' ? 'JOB_FAILED' : mapped.code;
  return { code, permanent: false, detail: messageOf(error), attachment: null };
}

/** BullMQ exponential backoff: base, 2 x base, 4 x base ... for attempt 1, 2, 3. */
export function retryDelayMs(attemptsMade: number, baseMs: number): number {
  return baseMs * 2 ** Math.max(0, attemptsMade - 1);
}

export class PublishTimeoutError extends Error {
  constructor(ms: number) {
    super(`Publish step ran longer than ${ms} ms`);
    this.name = 'PublishTimeoutError';
  }
}

/** Rejects with PublishTimeoutError when `work` takes longer than `ms`. */
export async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new PublishTimeoutError(ms)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
