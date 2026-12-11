/**
 * Media error codes. These names match the error codes in the shared
 * messages catalogue (spec item 10) so a caller can turn a MediaError into an
 * AppError with `new AppError(error.code, ...)`.
 */
export type MediaErrorCode =
  | 'ATTACHMENT_TOO_LARGE'
  | 'ATTACHMENT_TYPE_NOT_ALLOWED'
  | 'ATTACHMENT_LIMIT_REACHED'
  | 'ATTACHMENT_UPLOAD_INCOMPLETE'
  | 'MEDIA_NOT_CONFIGURED'
  | 'STORAGE_UNAVAILABLE'
  | 'STORAGE_AUTH_FAILED'
  | 'STORAGE_RATE_LIMITED';

const TRANSIENT_CODES: ReadonlySet<MediaErrorCode> = new Set<MediaErrorCode>([
  'STORAGE_UNAVAILABLE',
  'STORAGE_RATE_LIMITED',
]);

export function isTransientMediaCode(code: MediaErrorCode): boolean {
  return TRANSIENT_CODES.has(code);
}

/**
 * A storage failure. `transient` says whether a retry may help (publish jobs
 * retry transient errors and throw UnrecoverableError for permanent ones).
 * `detail` is safe to log and store: it never carries keys or signatures.
 */
export class MediaError extends Error {
  readonly code: MediaErrorCode;
  readonly transient: boolean;
  readonly detail?: string;
  readonly status?: number;

  constructor(
    code: MediaErrorCode,
    options: { transient?: boolean; detail?: string; status?: number } = {},
  ) {
    super(options.detail ? `${code}: ${options.detail}` : code);
    this.name = 'MediaError';
    this.code = code;
    this.transient = options.transient ?? isTransientMediaCode(code);
    this.detail = options.detail;
    this.status = options.status;
  }
}

export function isMediaError(value: unknown): value is MediaError {
  return value instanceof MediaError;
}

const MAX_DETAIL_LENGTH = 200;

/**
 * Removes anything that could be a credential from a provider message:
 * Cloudinary echoes the string to sign and the signature on signature errors,
 * and the key on auth errors.
 */
export function safeDetail(message: unknown): string | undefined {
  if (typeof message !== 'string' || message.trim() === '') return undefined;
  let text = message;
  if (/signature|string to sign/i.test(text)) text = 'Invalid signature';
  text = text
    .replace(/api_key=[^&\s'"]+/gi, 'api_key=[redacted]')
    .replace(/\b[a-f0-9]{32,}\b/gi, '[redacted]')
    .replace(/\b\d{10,}\b/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > MAX_DETAIL_LENGTH ? `${text.slice(0, MAX_DETAIL_LENGTH)}...` : text;
}

function extractMessage(body: unknown): string | undefined {
  if (typeof body === 'string') return body;
  if (body && typeof body === 'object') {
    const error = (body as { error?: unknown }).error;
    if (typeof error === 'string') return error;
    if (error && typeof error === 'object') {
      const message = (error as { message?: unknown }).message;
      if (typeof message === 'string') return message;
    }
    const message = (body as { message?: unknown }).message;
    if (typeof message === 'string') return message;
  }
  return undefined;
}

const TOO_LARGE_PATTERN = /file size too large|too large|maximum (file )?size|exceeds.*size/i;
const BAD_TYPE_PATTERN = /invalid image|unsupported|format.*not allowed|not allowed.*format|invalid file|resource type/i;

/**
 * Pure mapping from a Cloudinary HTTP status and response body to a MediaError.
 * Status 0 (or undefined) means the request never got an HTTP answer.
 */
export function mapCloudinaryError(status: number | undefined, body: unknown): MediaError {
  const message = extractMessage(body);
  const detail = safeDetail(message);
  const statusCode = status ?? 0;

  if (statusCode === 401 || statusCode === 403) {
    return new MediaError('STORAGE_AUTH_FAILED', { transient: false, detail, status: statusCode });
  }
  if (statusCode === 404) {
    return new MediaError('ATTACHMENT_UPLOAD_INCOMPLETE', { transient: false, detail, status: statusCode });
  }
  if (statusCode === 420 || statusCode === 429) {
    return new MediaError('STORAGE_RATE_LIMITED', { transient: true, detail, status: statusCode });
  }
  if (statusCode === 0 || statusCode >= 500) {
    return new MediaError('STORAGE_UNAVAILABLE', { transient: true, detail, status: statusCode || undefined });
  }
  if (statusCode === 400 || statusCode === 413 || statusCode === 415) {
    if (statusCode === 413 || (message && TOO_LARGE_PATTERN.test(message))) {
      return new MediaError('ATTACHMENT_TOO_LARGE', { transient: false, detail, status: statusCode });
    }
    if (statusCode === 415 || (message && BAD_TYPE_PATTERN.test(message))) {
      return new MediaError('ATTACHMENT_TYPE_NOT_ALLOWED', { transient: false, detail, status: statusCode });
    }
  }
  // Any other client error is a request we cannot fix by retrying.
  return new MediaError('ATTACHMENT_UPLOAD_INCOMPLETE', { transient: false, detail, status: statusCode });
}

/**
 * Maps a thrown fetch failure (timeout, abort, DNS, connection reset) to a
 * transient STORAGE_UNAVAILABLE. MediaErrors pass through unchanged.
 */
export function mapNetworkError(error: unknown): MediaError {
  if (isMediaError(error)) return error;
  const name = error instanceof Error ? error.name : '';
  const detail = name === 'TimeoutError' || name === 'AbortError' ? 'Request timed out' : 'Network error';
  return new MediaError('STORAGE_UNAVAILABLE', { transient: true, detail });
}
