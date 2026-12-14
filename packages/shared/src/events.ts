import type {
  AttachmentStatus,
  NoteCategory,
  NoteLockReason,
  NoteStatus,
  PublishJobStatus,
  ReviewDecision,
  UserRole,
} from './enums';
import type { PageInfo, PageNumberInfo } from './pagination';
import type { ApiNotice, ErrorCode } from './messages';

/** One row of the queue snapshot. Sending notes come first, then waiting notes in order. */
export interface QueueSlotDto {
  /** 1 based rank in the snapshot. */
  position: number;
  noteId: string | null;
  title: string | null;
  status: NoteStatus | null;
  category: 'DAILY' | 'LONG_TERM' | null;
}

/**
 * Queue snapshot carried by the SSE `snapshot` and `queue.updated` events and by
 * `GET /queue/snapshot`. The queue has no limit; `slots` lists at most
 * `QUEUE_SNAPSHOT_MAX_SLOTS` rows while `used` is the true count.
 */
export interface QueueSnapshotDto {
  slots: QueueSlotDto[];
  /** Waiting plus sending notes. */
  used: number;
  /** Notes waiting their turn (QUEUED). */
  waiting: number;
  /** Notes being sent right now (PUBLISHING). */
  sending: number;
  /** @deprecated The queue has no limit. Always equals `slots.length`. */
  capacity: number;
  /** The running or most recent Post all batch, null if the writer never used Post all. */
  batch: QueueBatchDto | null;
}

export interface QueueSnapshotEvent extends QueueSnapshotDto {
  at: string;
}

/** Row of the page based `GET /queue` table. */
export interface QueueRowDto {
  noteId: string;
  title: string;
  category: NoteCategory;
  status: 'QUEUED' | 'PUBLISHING';
  /** 1 based place in the queue across all pages; sending notes come first. */
  position: number;
  /** True when Post all has picked the note and it waits for its turn (or is being sent). */
  inBatch: boolean;
  attachmentCount: number;
  lastErrorCode: ErrorCode | null;
  updatedAt: string;
}

/** Response of `PATCH /queue/:noteId/position`. */
export interface QueueMoveResultDto {
  noteId: string;
  /** New 1 based place among waiting notes. */
  position: number;
  /** Waiting notes after the move. */
  waiting: number;
}

/** Response of `POST /queue/post-all`. */
export interface PostAllResultDto {
  batchId: string;
  /** Notes added to the batch by this call. */
  added: number;
  /** Notes in the batch that have not finished yet (including ones added before). */
  pending: number;
  /** @deprecated Same as `added`. Only the first note is handed to the worker; the rest follow one by one. */
  enqueued: number;
  /** @deprecated Always 0. */
  skipped: number;
}

export type BatchItemState = 'waiting' | 'sending' | 'done' | 'failed' | 'cancelled';

export interface QueueBatchItemDto {
  noteId: string;
  title: string;
  /** Order inside the batch, 1 based. */
  order: number;
  state: BatchItemState;
  /** Final note status when done: PUBLISHED or PENDING_REVIEW. */
  noteStatus: NoteStatus;
  errorCode: ErrorCode | null;
  /** Original file name of the image that stopped the note, if an image did. */
  attachmentName: string | null;
  attempts: number;
}

/**
 * The drip feed batch started by Post all. SSE `queue.batch` carries it (plus `at`)
 * on every change; `GET /queue/batch` returns the current one.
 */
export interface QueueBatchDto {
  batchId: string;
  /** True while any item is waiting or sending. */
  running: boolean;
  total: number;
  done: number;
  failed: number;
  waiting: number;
  sending: number;
  startedAt: string;
  finishedAt: string | null;
  items: QueueBatchItemDto[];
}

export interface QueueBatchEvent extends QueueBatchDto {
  at: string;
}

export interface FailedAttachmentRef {
  id: string;
  /** Original file name, for example `holiday.png`. Falls back to the public id basename. */
  name: string;
}

/**
 * SSE `note.publishing`, `note.published`, `note.retrying`, `note.failed` payload.
 * Failure fields are present on `note.retrying` and `note.failed` only.
 */
export interface NoteProgressEvent {
  noteId: string;
  title: string | null;
  status: NoteStatus;
  progress: number;
  batchId?: string | null;
  /** User sentence from the error catalogue (never a raw server message). */
  error?: string;
  errorCode?: ErrorCode;
  /** Catalogue hint for the error. */
  hint?: string;
  /** The image that failed, when an image caused the failure. */
  attachment?: FailedAttachmentRef | null;
  attempt?: number;
  maxAttempts?: number;
  /** False when retrying cannot help (BullMQ UnrecoverableError). */
  retryable?: boolean;
  /** `note.retrying` only: delay before the next attempt. */
  retryInMs?: number;
  at: string;
}

/** SSE `note.hidden` / `note.unhidden` on the writer's channel. */
export interface NoteVisibilityEvent {
  type: 'note.hidden' | 'note.unhidden';
  noteId: string;
  title: string;
  /** Moderator's reason when hiding; null on unhide. */
  reason: string | null;
  at: string;
}

export interface AnnouncedNoteRef {
  id: string;
  title: string;
  authorName: string;
}

/** SSE `notes.announced` on `GET /events/public`, also listed by `GET /events/public/recent`. */
export interface NotesAnnouncedEvent {
  type: 'notes.announced';
  /** Every note announced in this run, even when `notes` is cut to 5. */
  count: number;
  notes: AnnouncedNoteRef[];
  at: string;
}

export interface AttachmentDto {
  id: string;
  noteId: string;
  publicId: string;
  url: string;
  format: string;
  bytes: number;
  width: number | null;
  height: number | null;
  originalName: string | null;
  position: number;
  status: AttachmentStatus;
  errorCode: ErrorCode | null;
  createdAt: string;
}

/** Response of `POST /media/sign`: everything the browser needs for a signed direct upload. */
export interface MediaSignatureDto {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  uploadPreset: string;
  /** `https://api.cloudinary.com/v1_1/{cloudName}/image/upload`. */
  uploadUrl: string;
  maxBytes: number;
  allowedFormats: string[];
  maxPerNote: number;
}

export interface PublishAttemptDto {
  attempt: number;
  startedAt: string;
  finishedAt: string | null;
  outcome: 'COMPLETED' | 'FAILED';
  errorCode: ErrorCode | null;
  attachmentName: string | null;
}

/** Row of `GET /notes/:id/jobs`, newest first. One row per send (Post all or retry). */
export interface PublishRunDto {
  id: string;
  batchId: string | null;
  status: PublishJobStatus;
  attempts: number;
  maxAttempts: number;
  errorCode: ErrorCode | null;
  attachmentName: string | null;
  queuedAt: string;
  /** When the run was handed to the worker. */
  dispatchedAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  attemptLog: PublishAttemptDto[];
}

/** `GET /notes/mine/counts`. Hidden notes count under their status and again in `hidden`. */
export interface MyNoteCountsDto {
  total: number;
  byStatus: Record<NoteStatus, number>;
  hidden: number;
}

export interface ReviewEvent {
  noteId: string;
  title: string | null;
  decision: ReviewDecision;
  message: string;
  at: string;
}

export type TimezoneSource = 'city' | 'country' | 'default';

export interface PublicUserDto {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  /** IANA zone derived by the server from city and country. Read only. */
  timezone: string;
  /** How `timezone` was found: from the city, from the country, or the Asia/Dhaka default. */
  timezoneSource: TimezoneSource;
  phone: string | null;
  /** Street address. */
  address: string | null;
  city: string | null;
  /** ISO 3166 alpha 2 code, see `COUNTRIES`. */
  country: string | null;
  /** Trusted writers go live without review. */
  trusted: boolean;
  /** Approvals since the last decline or hide. */
  approvedCount: number;
  bio: string | null;
  profession: string | null;
  details: string | null;
  createdAt: string;
  /** Set while the account is banned: it can read, but not write, comment, like or share. */
  bannedAt: string | null;
  /** The moderator's optional message to the banned person. Empty string when none was left. */
  banReason: string | null;
  /** Who banned the account. `id` is null once that moderator's account is deleted. */
  bannedBy: { id: string | null; name: string } | null;
}

/** SSE `account.status` on the person's own channel, sent on ban and unban. */
export interface AccountStatusEvent {
  userId: string;
  bannedAt: string | null;
  banReason: string | null;
  at: string;
}

export interface NoteSummaryDto {
  id: string;
  title: string;
  excerpt: string;
  category: 'DAILY' | 'LONG_TERM';
  status: NoteStatus;
  queuePosition: number | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: { id: string; name: string };
  /** Set when a moderator hid the note. Only the writer and moderators ever see hidden notes. */
  hiddenAt: string | null;
  hiddenReason: string | null;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  /** Code of the last publish failure; cleared when a send succeeds. */
  lastErrorCode: ErrorCode | null;
  attachmentCount: number;
  /**
   * Whether the writer may change the title, text and kind right now (server decides).
   * Editable: DRAFT, FAILED, and PENDING_REVIEW until a moderator opens it.
   */
  editable: boolean;
  /** Why the note is locked for its writer; null when `editable` is true. */
  lockReason: NoteLockReason | null;
  /** When a moderator opened the note for review (claim), if the claim is still active. */
  reviewStartedAt: string | null;
}

export interface NoteDto extends NoteSummaryDto {
  content: string;
  reviews: ReviewDto[];
  /** Owner and moderators see every attachment; public reads see verified ones only. */
  attachments: AttachmentDto[];
}

/** Row of `GET /moderation/hidden`. */
export interface HiddenNoteDto extends NoteSummaryDto {
  hiddenAt: string;
  /** `id` is null once the moderator's account has been deleted. */
  hiddenBy: { id: string | null; name: string };
}

/** Response of `POST /moderation/notes/:id/hide` and `.../unhide`. */
export interface ModerationResultDto {
  note: {
    id: string;
    status: NoteStatus;
    hiddenAt: string | null;
    hiddenReason: string | null;
    updatedAt: string;
  };
  author: { id: string; trusted: boolean; approvedCount: number };
}

/** Response of `PATCH /auth/password`. */
export interface PasswordChangedDto {
  /** Other sessions that were signed out. The current one stays. */
  signedOutSessions: number;
}

export interface ReviewDto {
  id: string;
  noteId: string;
  decision: ReviewDecision;
  message: string;
  createdAt: string;
  /** `id` is null once the reviewing admin's account has been deleted. */
  admin: { id: string | null; name: string };
}

export interface CommentDto {
  id: string;
  noteId: string;
  body: string;
  createdAt: string;
  author: { id: string; name: string };
}

export interface AuditLogDto {
  id: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: UserRole | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  outcome: 'SUCCESS' | 'FAILURE';
  severity: 'INFO' | 'WARN' | 'ERROR';
  messageCode: string;
  message: string;
  metadata: Record<string, unknown> | null;
  requestId: string | null;
  createdAt: string;
}

export interface ApiSuccess<T> {
  data: T;
  notice?: ApiNotice;
  /** Cursor info for feeds, page info for admin tables. */
  pageInfo?: PageInfo | PageNumberInfo;
}

export interface ApiFailure {
  error: {
    code: string;
    userMessage: string;
    hint?: string;
    details?: unknown;
    requestId?: string;
  };
}

/** One day in a dashboard activity series. `date` is YYYY-MM-DD in the viewer's timezone. */
export interface DailyCountDto {
  date: string;
  count: number;
}

/** SSE `note.review_claim` on the writer's channel. `reviewStartedAt` is null once the claim is released. */
export interface NoteReviewClaimEvent {
  noteId: string;
  reviewStartedAt: string | null;
}

/** `POST /moderation/notes/:id/claim`. */
export interface ReviewClaimDto {
  noteId: string;
  reviewStartedAt: string;
  /** When the claim lapses on its own if the moderator never decides. */
  expiresAt: string;
}

/**
 * `GET /dashboard/overview`. One call fills the whole dashboard. Sections the
 * caller's role may not see are null.
 */
export interface DashboardOverviewDto {
  role: UserRole;
  generatedAt: string;
  /** The signed in person's own writing. Null for viewers. */
  writing: {
    notes: MyNoteCountsDto;
    /** Likes, comments and shares on this person's published notes. */
    engagement: { likes: number; comments: number; shares: number };
    trust: { trusted: boolean; approvedCount: number; threshold: number };
    /** Notes waiting in the waiting room, and whether a send is running now. */
    queue: { waiting: number; sending: number };
    /** Notes created per day and notes that went live per day, oldest first. */
    activity: { created: DailyCountDto[]; published: DailyCountDto[] };
    /** Most recently updated notes, newest first (at most 5). */
    recent: NoteSummaryDto[];
    /** Published notes with the most likes + comments + shares (at most 3). */
    top: NoteSummaryDto[];
  } | null;
  /** Moderators and admins only. */
  moderation: {
    pendingReview: number;
    /** Pending notes a moderator has open right now. */
    inReview: number;
    hidden: number;
    bannedUsers: number;
    /** Reviews decided today in the caller's timezone. */
    reviewedToday: number;
    /** Oldest note still waiting for review, or null. */
    oldestPendingAt: string | null;
    /** Reviews decided per day, oldest first. */
    activity: DailyCountDto[];
  } | null;
  /** Admins only. */
  platform: {
    users: { total: number; byRole: Record<UserRole, number>; banned: number; trusted: number };
    notes: { total: number; published: number; byCategory: Record<NoteCategory, number> };
    engagement: { likes: number; comments: number; shares: number };
    /** Sign ups per day, oldest first. */
    signups: DailyCountDto[];
    /** Health of the moving parts, read at request time. */
    system: {
      database: 'up' | 'down';
      redis: 'up' | 'down';
      queue: { waiting: number; active: number; delayed: number; failed: number; completed: number };
      schedulerEnabled: boolean;
    };
  } | null;
}
