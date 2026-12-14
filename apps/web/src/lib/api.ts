import {
  CSRF_COOKIE,
  CSRF_HEADER,
  type ApiFailure,
  type ApiNotice,
  type ApiSuccess,
  type AuditLogDto,
  type ChangePasswordInput,
  type CommentDto,
  type CreateNoteInput,
  type DashboardOverviewDto,
  type ReviewClaimDto,
  type HiddenNoteDto,
  type ListCommentsQuery,
  type ListNotesQuery,
  type ListPublicNotesQuery,
  type LoginInput,
  type ModerationResultDto,
  type NoteDto,
  type NoteSummaryDto,
  type PageInfo,
  type PageNumberInfo,
  type PasswordChangedDto,
  type PublicUserDto,
  type QueueSnapshotDto,
  type RegisterInput,
  type ReviewNoteInput,
  type ShareChannel,
  type UpdateNoteInput,
  type UpdateProfileInput,
} from '@emni/shared';

export const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

type QueryValue = string | number | boolean | undefined | null;

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, QueryValue>;
  signal?: AbortSignal;
  skipAuthRefresh?: boolean;
}

interface ApiEnvelope<T> extends ApiSuccess<T> {
  pageInfo?: PageInfo;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly userMessage: string;
  readonly hint?: string;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(args: {
    status: number;
    code: string;
    userMessage: string;
    hint?: string;
    details?: unknown;
    requestId?: string;
  }) {
    super(args.userMessage);
    this.name = 'ApiError';
    this.status = args.status;
    this.code = args.code;
    this.userMessage = args.userMessage;
    this.hint = args.hint;
    this.details = args.details;
    this.requestId = args.requestId;
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

export class AbortError extends Error {
  constructor(message = 'The request was cancelled.') {
    super(message);
    this.name = 'AbortError';
  }
}

export function isAbortError(value: unknown): boolean {
  if (value instanceof AbortError) return true;
  if (typeof DOMException !== 'undefined' && value instanceof DOMException) {
    return value.name === 'AbortError';
  }
  return value instanceof Error && value.name === 'AbortError';
}

function toAbortError(value: unknown): AbortError {
  return value instanceof AbortError ? value : new AbortError();
}

export function errorMessage(value: unknown): string {
  if (isAbortError(value)) return 'The request was cancelled.';
  if (isApiError(value)) return value.userMessage;
  if (value instanceof Error && value.message) return value.message;
  return 'Something went wrong. Please try again.';
}

export function errorHint(value: unknown): string | undefined {
  return isApiError(value) ? value.hint : undefined;
}

export interface FieldErrors {
  formErrors: string[];
  fieldErrors: Record<string, string[]>;
}

export function fieldErrorsFrom(error: unknown): FieldErrors | null {
  if (!isApiError(error) || typeof error.details !== 'object' || error.details === null)
    return null;
  const details = error.details as { formErrors?: unknown; fieldErrors?: unknown };
  const formErrors = Array.isArray(details.formErrors)
    ? details.formErrors.filter((item): item is string => typeof item === 'string')
    : [];
  const fieldErrors: Record<string, string[]> = {};
  if (typeof details.fieldErrors === 'object' && details.fieldErrors !== null) {
    for (const [key, value] of Object.entries(details.fieldErrors)) {
      if (Array.isArray(value)) {
        const messages = value.filter((item): item is string => typeof item === 'string');
        if (messages.length > 0) fieldErrors[key] = messages;
      }
    }
  }
  if (formErrors.length === 0 && Object.keys(fieldErrors).length === 0) return null;
  return { formErrors, fieldErrors };
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${name}=`;
  const match = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return match ? decodeURIComponent(match.slice(prefix.length)) : null;
}

function buildQuery(query?: Record<string, QueryValue>): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}

async function parseJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function extractCsrfToken(payload: unknown): string | null {
  if (typeof payload === 'string') return payload;
  if (typeof payload !== 'object' || payload === null) return null;
  if (!('data' in payload)) return null;
  const data = (payload as { data: unknown }).data;
  if (typeof data === 'string') return data;
  if (typeof data !== 'object' || data === null) return null;
  const record = data as { token?: unknown; csrfToken?: unknown };
  if (typeof record.token === 'string') return record.token;
  if (typeof record.csrfToken === 'string') return record.csrfToken;
  return null;
}

let csrfPromise: Promise<string | null> | null = null;

/**
 * Fetches the double-submit CSRF token once and caches it. The cookie is the
 * source of truth; the returned body is only a fallback for non-cookie setups.
 */
export function ensureCsrf(force = false): Promise<string | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (force) csrfPromise = null;
  if (!csrfPromise) {
    csrfPromise = fetch(`${API_BASE}/auth/csrf`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    })
      .then(async (response) => {
        if (!response.ok) return null;
        const payload = await parseJson(response);
        return readCookie(CSRF_COOKIE) ?? extractCsrfToken(payload);
      })
      .catch(() => null);
  }
  return csrfPromise;
}

export function resetCsrfCache(): void {
  csrfPromise = null;
}

function toApiError(status: number, payload: unknown): ApiError {
  const failure = payload as ApiFailure | null;
  const body = failure && typeof failure === 'object' ? failure.error : undefined;
  if (body && typeof body.userMessage === 'string') {
    return new ApiError({
      status,
      code: typeof body.code === 'string' ? body.code : 'INTERNAL',
      userMessage: body.userMessage,
      hint: typeof body.hint === 'string' ? body.hint : undefined,
      details: body.details,
      requestId: typeof body.requestId === 'string' ? body.requestId : undefined,
    });
  }
  const userMessage =
    status === 401
      ? 'Please sign in to continue.'
      : status === 403
        ? "You don't have permission to do that."
        : status === 404
          ? "We couldn't find that. It may have been removed."
          : status === 429
            ? "That's a lot of requests. Wait a few seconds and try again."
            : status >= 500
              ? 'Something went wrong on our side. Please try again.'
              : 'That request could not be completed. Check the details and try again.';
  return new ApiError({
    status,
    code: status === 401 ? 'UNAUTHENTICATED' : 'INTERNAL',
    userMessage,
  });
}

async function tryRefresh(): Promise<boolean> {
  try {
    const token = await ensureCsrf();
    const headers = new Headers({ Accept: 'application/json' });
    if (token) headers.set(CSRF_HEADER, token);
    const response = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers,
      cache: 'no-store',
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<ApiEnvelope<T>> {
  const method = options.method ?? 'GET';
  const headers = new Headers({ Accept: 'application/json' });
  const hasBody = options.body !== undefined;
  if (hasBody) headers.set('Content-Type', 'application/json');

  if (method !== 'GET') {
    const token = await ensureCsrf();
    if (token) headers.set(CSRF_HEADER, token);
  }

  let response: Response;
  let payload: unknown;
  try {
    response = await fetch(`${API_BASE}${path}${buildQuery(options.query)}`, {
      method,
      credentials: 'include',
      headers,
      body: hasBody ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
      cache: 'no-store',
    });
    payload = await parseJson(response);
  } catch (error) {
    if (isAbortError(error)) throw toAbortError(error);
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      userMessage: "We couldn't reach the server. Check your connection and try again.",
      hint: 'Make sure the API is running.',
    });
  }

  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/') && !options.skipAuthRefresh) {
      const refreshed = await tryRefresh();
      if (refreshed) {
        return request<T>(path, { ...options, skipAuthRefresh: true });
      }
    }
    throw toApiError(response.status, payload);
  }

  if (response.status === 204 || payload === null) {
    return { data: undefined as T };
  }

  if (typeof payload === 'object' && 'data' in payload) {
    return payload as ApiEnvelope<T>;
  }

  return { data: payload as T };
}

const emptyPage: PageInfo = { nextCursor: null, prevCursor: null, hasNext: false, limit: 20 };

/* -------------------------------------------------------------------------- */
/* Auth                                                                        */
/* -------------------------------------------------------------------------- */

export async function getMe(signal?: AbortSignal): Promise<PublicUserDto> {
  const res = await request<PublicUserDto>('/auth/me', { signal });
  return res.data;
}

export async function updateMe(
  input: UpdateProfileInput,
): Promise<{ user: PublicUserDto; notice?: ApiNotice }> {
  const res = await request<PublicUserDto>('/auth/me', { method: 'PATCH', body: input });
  return { user: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

export async function loginRequest(input: LoginInput): Promise<void> {
  await request<unknown>('/auth/login', { method: 'POST', body: input });
}

export async function registerRequest(input: RegisterInput): Promise<void> {
  await request<unknown>('/auth/register', { method: 'POST', body: input });
}

export async function logoutRequest(): Promise<void> {
  await request<unknown>('/auth/logout', { method: 'POST', skipAuthRefresh: true });
  resetCsrfCache();
}

export async function refreshRequest(): Promise<void> {
  await request<unknown>('/auth/refresh', {
    method: 'POST',
    skipAuthRefresh: true,
  });
}

/* -------------------------------------------------------------------------- */
/* Notes                                                                       */
/* -------------------------------------------------------------------------- */

export type NoteListParams = Partial<ListNotesQuery>;
export type PublicNoteListParams = Partial<ListPublicNotesQuery>;

export async function getPublicNotes(
  params: PublicNoteListParams,
  signal?: AbortSignal,
): Promise<{ items: NoteSummaryDto[]; pageInfo: PageInfo }> {
  const res = await request<NoteSummaryDto[]>('/notes/public', {
    query: {
      limit: params.limit,
      cursor: params.cursor,
      category: params.category,
      q: params.q,
      authorId: params.authorId,
    },
    signal,
  });
  return { items: res.data, pageInfo: res.pageInfo ?? emptyPage };
}

export async function getPublicNote(id: string, signal?: AbortSignal): Promise<NoteDto> {
  const res = await request<NoteDto>(`/notes/public/${id}`, { signal });
  return res.data;
}

export async function getNotes(
  params: NoteListParams,
  signal?: AbortSignal,
): Promise<{ items: NoteSummaryDto[]; pageInfo: PageInfo }> {
  const res = await request<NoteSummaryDto[]>('/notes', {
    query: {
      limit: params.limit,
      cursor: params.cursor,
      status: params.status,
      category: params.category,
      q: params.q,
    },
    signal,
  });
  return { items: res.data, pageInfo: res.pageInfo ?? emptyPage };
}

export async function getNote(id: string, signal?: AbortSignal): Promise<NoteDto> {
  const res = await request<NoteDto>(`/notes/${id}`, { signal });
  return res.data;
}

export async function createNote(
  input: CreateNoteInput,
): Promise<{ note: NoteDto; notice?: ApiNotice }> {
  const res = await request<NoteDto>('/notes', { method: 'POST', body: input });
  return { note: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

export async function updateNote(
  id: string,
  input: UpdateNoteInput,
): Promise<{ note: NoteDto; notice?: ApiNotice }> {
  const res = await request<NoteDto>(`/notes/${id}`, { method: 'PATCH', body: input });
  return { note: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

export async function deleteNote(id: string): Promise<ApiNotice | undefined> {
  const res = await request<unknown>(`/notes/${id}`, { method: 'DELETE' });
  return res.notice;
}

/* -------------------------------------------------------------------------- */
/* Queue, media and batches (round 3)                                          */
/* -------------------------------------------------------------------------- */

type QueueRow = import('@emni/shared').QueueRowDto;
type QueueBatch = import('@emni/shared').QueueBatchDto;
type QueueMoveInput = import('@emni/shared').MoveQueueItemInput;
type QueueMoveResult = import('@emni/shared').QueueMoveResultDto;
type PostAllResult = import('@emni/shared').PostAllResultDto;
type MediaSignature = import('@emni/shared').MediaSignatureDto;
type Attachment = import('@emni/shared').AttachmentDto;
type RegisterAttachment = import('@emni/shared').RegisterAttachmentInput;

/**
 * `GET /queue`: the waiting room table, page based. Sending notes come first and
 * `position` is the rank across all pages. Params: page, perPage, q, category.
 */
export function getQueuePage(
  params: TableParams,
  signal?: AbortSignal,
): Promise<PagedList<QueueRow>> {
  return requestPage<QueueRow>('/queue', params, signal);
}

/** `GET /queue/snapshot`: the same counts the SSE snapshot carries. */
export async function getQueueSnapshot(signal?: AbortSignal): Promise<QueueSnapshotDto> {
  const res = await request<QueueSnapshotDto>('/queue/snapshot', { signal });
  return res.data;
}

/** `GET /queue/batch`: the running or most recent Post all batch, or null. */
export async function getQueueBatch(signal?: AbortSignal): Promise<QueueBatch | null> {
  const res = await request<{ batch: QueueBatch | null }>('/queue/batch', { signal });
  return res.data?.batch ?? null;
}

/** `PATCH /queue/:noteId/position`: one step (`to`) or "place before" (`beforeNoteId`). */
export async function moveQueueItem(
  noteId: string,
  input: QueueMoveInput,
): Promise<{ result: QueueMoveResult; notice?: ApiNotice }> {
  const res = await request<QueueMoveResult>(`/queue/${noteId}/position`, {
    method: 'PATCH',
    body: input,
  });
  return { result: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

/** `POST /notes/:id/queue`: adds a draft, sent back or failed note to the waiting room. */
export async function queueNote(noteId: string): Promise<ApiNotice | undefined> {
  const res = await request<unknown>(`/notes/${noteId}/queue`, { method: 'POST' });
  return res.notice;
}

/** `DELETE /notes/:id/queue`: takes a waiting note back to the drafts. */
export async function dequeueNote(noteId: string): Promise<ApiNotice | undefined> {
  const res = await request<unknown>(`/notes/${noteId}/queue`, { method: 'DELETE' });
  return res.notice;
}

/** `POST /queue/post-all`: every waiting note joins the batch and goes out one by one. */
export async function postAllQueue(): Promise<{ result: PostAllResult; notice?: ApiNotice }> {
  const res = await request<PostAllResult>('/queue/post-all', { method: 'POST' });
  return { result: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

/** `POST /notes/:id/retry`: a note that did not send goes back into the batch. */
export async function retryNote(
  noteId: string,
): Promise<{ result: PostAllResult; notice?: ApiNotice }> {
  const res = await request<PostAllResult>(`/notes/${noteId}/retry`, { method: 'POST' });
  return { result: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

/** `POST /media/sign`: a signature for one direct upload. 503 MEDIA_NOT_CONFIGURED without storage. */
export async function signMediaUpload(): Promise<MediaSignature> {
  const res = await request<MediaSignature>('/media/sign', { method: 'POST' });
  return res.data;
}

/** `GET /notes/:id/attachments`. */
export async function getNoteAttachments(
  noteId: string,
  signal?: AbortSignal,
): Promise<Attachment[]> {
  const res = await request<Attachment[]>(`/notes/${noteId}/attachments`, { signal });
  return Array.isArray(res.data) ? res.data : [];
}

/** `POST /notes/:id/attachments`: registers an image after its direct upload. */
export async function addNoteAttachment(
  noteId: string,
  input: RegisterAttachment,
): Promise<{ attachment: Attachment; notice?: ApiNotice }> {
  const res = await request<Attachment>(`/notes/${noteId}/attachments`, {
    method: 'POST',
    body: input,
  });
  return { attachment: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

/** `DELETE /notes/:id/attachments/:attachmentId`. */
export async function removeNoteAttachment(
  noteId: string,
  attachmentId: string,
): Promise<ApiNotice | undefined> {
  const res = await request<unknown>(`/notes/${noteId}/attachments/${attachmentId}`, {
    method: 'DELETE',
  });
  return res.notice;
}

/* -------------------------------------------------------------------------- */
/* Social                                                                      */
/* -------------------------------------------------------------------------- */

export async function getComments(
  noteId: string,
  params: Partial<ListCommentsQuery>,
  signal?: AbortSignal,
): Promise<{ items: CommentDto[]; pageInfo: PageInfo }> {
  const res = await request<CommentDto[]>(`/notes/${noteId}/comments`, {
    query: { limit: params.limit, cursor: params.cursor },
    signal,
  });
  return { items: res.data, pageInfo: res.pageInfo ?? emptyPage };
}

export async function createComment(
  noteId: string,
  body: string,
): Promise<{ comment: CommentDto; notice?: ApiNotice }> {
  const res = await request<CommentDto>(`/notes/${noteId}/comments`, {
    method: 'POST',
    body: { body },
  });
  return { comment: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

export async function deleteComment(commentId: string): Promise<ApiNotice | undefined> {
  const res = await request<unknown>(`/comments/${commentId}`, { method: 'DELETE' });
  return res.notice;
}

export async function likeNote(noteId: string): Promise<void> {
  await request<unknown>(`/notes/${noteId}/likes`, { method: 'POST' });
}

export async function unlikeNote(noteId: string): Promise<void> {
  await request<unknown>(`/notes/${noteId}/likes`, { method: 'DELETE' });
}

export async function recordShare(
  noteId: string,
  channel: ShareChannel,
): Promise<ApiNotice | undefined> {
  const res = await request<unknown>(`/notes/${noteId}/shares`, {
    method: 'POST',
    body: { channel },
  });
  return res.notice;
}

/* -------------------------------------------------------------------------- */
/* Account, people, audit and moderation (round 2: page based tables)          */
/* -------------------------------------------------------------------------- */

/** Rows plus page info, the shape the data table kit reads. */
export interface PagedList<T> {
  data: T[];
  pageInfo: PageNumberInfo;
}

/** Query params for page based tables: page, perPage, sort (`field.desc`), q and filters. */
export type TableParams = Record<string, string | number | boolean | undefined | null>;

function isPageNumberInfo(value: unknown): value is PageNumberInfo {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as PageNumberInfo).page === 'number' &&
    typeof (value as PageNumberInfo).total === 'number'
  );
}

async function requestPage<T>(
  path: string,
  params: TableParams,
  signal?: AbortSignal,
): Promise<PagedList<T>> {
  const res = await request<T[]>(path, { query: params, signal });
  const data = Array.isArray(res.data) ? res.data : [];
  const perPage = Number(params.perPage) || data.length || 20;
  // Page based endpoints send PageNumberInfo in the same envelope slot as cursor info.
  const rawPageInfo: unknown = res.pageInfo;
  const pageInfo = isPageNumberInfo(rawPageInfo)
    ? rawPageInfo
    : {
        page: Number(params.page) || 1,
        perPage,
        total: data.length,
        pageCount: data.length === 0 ? 0 : 1,
      };
  return { data, pageInfo };
}

/** `PATCH /auth/password`. A wrong current password fails with INVALID_CURRENT_PASSWORD. */
export async function changePassword(
  input: ChangePasswordInput,
): Promise<{ result: PasswordChangedDto; notice?: ApiNotice }> {
  const res = await request<PasswordChangedDto>('/auth/password', {
    method: 'PATCH',
    body: input,
  });
  return { result: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

/** `GET /users` (admin). Params: page, perPage, sort, q, role, trusted. */
export function getUsersPage(
  params: TableParams,
  signal?: AbortSignal,
): Promise<PagedList<PublicUserDto>> {
  return requestPage<PublicUserDto>('/users', params, signal);
}

export async function updateUserRole(
  userId: string,
  role: PublicUserDto['role'],
): Promise<{ user: PublicUserDto; notice?: ApiNotice }> {
  const res = await request<PublicUserDto>(`/users/${userId}/role`, {
    method: 'PATCH',
    body: { role },
  });
  return { user: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

/** `PATCH /users/:id/trust` (admin). */
export async function updateUserTrust(
  userId: string,
  trusted: boolean,
): Promise<{ user: PublicUserDto; notice?: ApiNotice }> {
  const res = await request<PublicUserDto>(`/users/${userId}/trust`, {
    method: 'PATCH',
    body: { trusted },
  });
  return { user: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

export async function deleteUser(userId: string): Promise<ApiNotice | undefined> {
  const res = await request<unknown>(`/users/${userId}`, { method: 'DELETE' });
  return res.notice;
}

/**
 * `GET /audit` (admin). Params: page, perPage, sort (createdAt.desc), q, action,
 * outcome, severity, actorId, entityType, days.
 */
export function getAuditPage(
  params: TableParams,
  signal?: AbortSignal,
): Promise<PagedList<AuditLogDto>> {
  return requestPage<AuditLogDto>('/audit', params, signal);
}

export async function getAuditActions(signal?: AbortSignal): Promise<string[]> {
  const res = await request<{ actions: string[] }>('/audit/actions', { signal });
  return res.data.actions;
}

/** `GET /moderation/pending` (moderator, admin). Sort: updatedAt, createdAt, title. */
export function getModerationPending(
  params: TableParams,
  signal?: AbortSignal,
): Promise<PagedList<NoteSummaryDto>> {
  return requestPage<NoteSummaryDto>('/moderation/pending', params, signal);
}

/** `GET /moderation/hidden` (moderator, admin). Sort: hiddenAt, title. */
export function getModerationHidden(
  params: TableParams,
  signal?: AbortSignal,
): Promise<PagedList<HiddenNoteDto>> {
  return requestPage<HiddenNoteDto>('/moderation/hidden', params, signal);
}

/** `POST /moderation/notes/:id/hide` with an optional reason. */
export async function hideNote(
  noteId: string,
  reason?: string,
): Promise<{ result: ModerationResultDto; notice?: ApiNotice }> {
  const res = await request<ModerationResultDto>(`/moderation/notes/${noteId}/hide`, {
    method: 'POST',
    body: reason ? { reason } : {},
  });
  return { result: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

/** `POST /moderation/notes/:id/unhide`. */
export async function unhideNote(
  noteId: string,
): Promise<{ result: ModerationResultDto; notice?: ApiNotice }> {
  const res = await request<ModerationResultDto>(`/moderation/notes/${noteId}/unhide`, {
    method: 'POST',
  });
  return { result: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

/** `POST /notes/:id/review`: approve or decline, with an optional message. */
export async function reviewNote(
  noteId: string,
  input: ReviewNoteInput,
): Promise<{ note: NoteDto; notice?: ApiNotice }> {
  const res = await request<NoteDto>(`/notes/${noteId}/review`, {
    method: 'POST',
    body: input,
  });
  return { note: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

/* -------------------------------------------------------------------------- */
/* Health                                                                      */
/* -------------------------------------------------------------------------- */

export interface HealthCheckDto {
  status: 'up' | 'down';
  latencyMs: number | null;
  error?: string;
}

export interface HealthReadyDto {
  status: string;
  checks: {
    database: HealthCheckDto;
    redis: HealthCheckDto;
  };
  timestamp: string;
}

function isHealthReady(value: unknown): value is HealthReadyDto {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as { checks?: unknown };
  if (typeof record.checks !== 'object' || record.checks === null) return false;
  const checks = record.checks as { database?: unknown; redis?: unknown };
  return typeof checks.database === 'object' && typeof checks.redis === 'object';
}

/**
 * Readiness returns 503 when degraded but still carries the check payload, so
 * this bypasses the throwing request helper and parses both 200 and 503.
 */
export async function getHealthReady(signal?: AbortSignal): Promise<HealthReadyDto> {
  let response: Response;
  let payload: unknown;
  try {
    response = await fetch(`${API_BASE}/health/ready`, {
      credentials: 'include',
      cache: 'no-store',
      signal,
    });
    payload = await parseJson(response);
  } catch (error) {
    if (isAbortError(error)) throw toAbortError(error);
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      userMessage: 'Health check is unreachable.',
    });
  }
  const data =
    typeof payload === 'object' && payload !== null && 'data' in payload
      ? (payload as { data: unknown }).data
      : payload;
  if (!isHealthReady(data)) {
    throw new ApiError({
      status: response.status,
      code: 'INTERNAL',
      userMessage: 'Health check returned an unexpected response.',
    });
  }
  return data;
}

/* -------------------------------------------------------------------------- */
/* Posts log and announcements (round 3)                                       */
/* -------------------------------------------------------------------------- */

type MyNoteCounts = import('@emni/shared').MyNoteCountsDto;
type PublishRun = import('@emni/shared').PublishRunDto;
type NotesAnnounced = import('@emni/shared').NotesAnnouncedEvent;

/** One announcement as `GET /events/public/recent` lists it. `id` is the event id. */
export type AnnouncementDto = NotesAnnounced & { id: string };

/**
 * `GET /notes/mine`: the writer's "My posts" log, page based.
 * Params: page, perPage, sort (updatedAt.desc default, createdAt, publishedAt, title, status),
 * q, status (comma separated), category, hidden (true or false).
 */
export function getMyNotesPage(
  params: TableParams,
  signal?: AbortSignal,
): Promise<PagedList<NoteSummaryDto>> {
  return requestPage<NoteSummaryDto>('/notes/mine', params, signal);
}

/** `GET /notes/mine/counts`: totals per status plus hidden, with no cap. */
export async function getMyNoteCounts(signal?: AbortSignal): Promise<MyNoteCounts> {
  const res = await request<MyNoteCounts>('/notes/mine/counts', { signal });
  return res.data;
}

/** `GET /notes/:id/jobs`: every send of one note, newest first, with each attempt. */
export async function getNoteJobs(noteId: string, signal?: AbortSignal): Promise<PublishRun[]> {
  const res = await request<PublishRun[]>(`/notes/${noteId}/jobs`, { signal });
  return Array.isArray(res.data) ? res.data : [];
}

/** `GET /events/public/recent`: recent announcements for the bell, newest first. */
export async function getRecentAnnouncements(
  limit = 20,
  signal?: AbortSignal,
): Promise<AnnouncementDto[]> {
  const res = await request<AnnouncementDto[]>('/events/public/recent', {
    query: { limit },
    signal,
  });
  return Array.isArray(res.data) ? res.data : [];
}

/** `POST /moderation/announce-now` (admin): runs the announce step at once, for testing. */
export async function announceNow(): Promise<NotesAnnounced | null> {
  const res = await request<{ announced: NotesAnnounced | null }>('/moderation/announce-now', {
    method: 'POST',
  });
  return res.data?.announced ?? null;
}

/* -------------------------------------------------------------------------- */
/* Dashboard overview, bans, review claims, duplicates                         */
/* -------------------------------------------------------------------------- */

/** `GET /dashboard/overview`. One call fills the dashboard; sections the role may not see are null. */
export async function getDashboardOverview(signal?: AbortSignal): Promise<DashboardOverviewDto> {
  const res = await request<DashboardOverviewDto>('/dashboard/overview', { signal });
  return res.data;
}

/**
 * `GET /moderation/users` (moderator, admin). Params: page, perPage, sort
 * (createdAt, name, email, role, bannedAt), q, role, banned.
 */
export function getModerationUsersPage(
  params: TableParams,
  signal?: AbortSignal,
): Promise<PagedList<PublicUserDto>> {
  return requestPage<PublicUserDto>('/moderation/users', params, signal);
}

/** `POST /moderation/users/:id/ban`. The message is optional; the banned person reads it. */
export async function banUser(
  userId: string,
  message?: string,
): Promise<{ user: PublicUserDto; notice?: ApiNotice }> {
  const res = await request<PublicUserDto>(`/moderation/users/${userId}/ban`, {
    method: 'POST',
    body: message?.trim() ? { message: message.trim() } : {},
  });
  return { user: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

/** `POST /moderation/users/:id/unban`. */
export async function unbanUser(
  userId: string,
): Promise<{ user: PublicUserDto; notice?: ApiNotice }> {
  const res = await request<PublicUserDto>(`/moderation/users/${userId}/unban`, {
    method: 'POST',
    body: {},
  });
  return { user: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}

/** `POST /moderation/notes/:id/claim`. Locks the note for its writer while a moderator reads it. */
export async function claimReview(noteId: string): Promise<ReviewClaimDto> {
  const res = await request<ReviewClaimDto>(`/moderation/notes/${noteId}/claim`, {
    method: 'POST',
    body: {},
  });
  return res.data;
}

/** `DELETE /moderation/notes/:id/claim`. Releases the claim when the moderator closes without deciding. */
export async function releaseReview(noteId: string): Promise<void> {
  await request<unknown>(`/moderation/notes/${noteId}/claim`, { method: 'DELETE' });
}

/** `POST /notes/:id/post`. Sends one note now: through the publish worker, then live or to review. */
export async function postNote(noteId: string): Promise<ApiNotice | undefined> {
  const res = await request<unknown>(`/notes/${noteId}/post`, { method: 'POST', body: {} });
  return res.notice;
}

/** `POST /notes/:id/duplicate`. Copies a locked note's title, text and kind into a new draft. */
export async function duplicateNote(
  noteId: string,
): Promise<{ note: NoteDto; notice?: ApiNotice }> {
  const res = await request<NoteDto>(`/notes/${noteId}/duplicate`, { method: 'POST', body: {} });
  return { note: res.data, ...(res.notice ? { notice: res.notice } : {}) };
}
