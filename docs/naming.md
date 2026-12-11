# Naming decisions

Locked for the build. Any change must be reflected here and in the shared package.

## Workspace

| Kind | Name |
| --- | --- |
| Root | `emni-blog` |
| Packages | `@emni/shared`, `@emni/api`, `@emni/web` |

## Backend modules

`Auth` · `Users` · `Notes` · `Queue` · `Publishing` · `Reviews` · `Comments` · `Likes` · `Shares` · `Events` · `Scheduler` · `Cache` · `Audit` · `Health`

| Module | Class names |
| --- | --- |
| Queue | `QueueModule`, `QueueService`, `QueueController` |
| Publishing | `PublishingModule`, `PublishProcessor`, `PublishService` |
| Events | `EventsModule`, `EventsService`, `EventsController` |
| Scheduler | `SchedulerModule`, `RecoverySchedulerService` |
| Cache | `CacheModule`, `NoteCacheService` |
| Audit | `AuditModule`, `AuditService`, `AuditController` |

## BullMQ

| Kind | Name |
| --- | --- |
| Queue | `notes-publish` |
| Job | `publish-note` |
| Job | `finalize-publish` |
| Job ID | `<noteId>` (idempotency key) |
| Attempts / backoff | 3 / exponential 5s, 15s, 45s |

## Redis keys

| Purpose | Key |
| --- | --- |
| DAILY note cache | `emni:cache:note:{noteId}` |
| Note cache version | `emni:cache:ver:notes:{authorId}` |
| Scheduler lock | `emni:lock:scheduler:recover` |
| SSE channel (author) | `emni:events:author:{authorId}` |
| SSE channel (admins) | `emni:events:admin` |

## Enums (`packages/shared`)

| Enum | Members |
| --- | --- |
| `UserRole` | `AUTHOR`, `VIEWER`, `MODERATOR`, `ADMIN` |
| `NoteCategory` | `DAILY`, `LONG_TERM` |
| `NoteStatus` | `DRAFT`, `QUEUED`, `PUBLISHING`, `PENDING_REVIEW`, `PUBLISHED`, `REJECTED`, `FAILED` |
| `ReviewDecision` | `APPROVED`, `DECLINED` |
| `ShareChannel` | `LINK`, `X`, `LINKEDIN`, `WHATSAPP`, `NATIVE` |
| `PublishJobStatus` | `PENDING`, `ACTIVE`, `COMPLETED`, `FAILED` |
| `AuditOutcome` | `SUCCESS`, `FAILURE` |
| `AuditSeverity` | `INFO`, `WARN`, `ERROR` |

## Audit actions

`auth.register` · `auth.login` · `auth.login_failed` · `auth.logout` · `user.role_changed` · `user.deleted` · `user.profile_updated` · `user.password_changed` · `user.trusted` · `user.untrusted` · `note.hidden` · `note.unhidden` · `note.created` · `note.updated` · `note.deleted` · `note.queued` · `note.dequeued` · `queue.reordered` · `queue.post_all` · `note.reviewed` · `note.published` · `note.auto_approved` · `note.publish_failed` · `comment.created` · `comment.deleted` · `note.liked` · `note.shared` · `queue.recovered` · `audit.pruned` · `http.error`

## SSE events

`snapshot` · `queue.updated` · `note.publishing` · `note.published` · `note.failed` · `note.reviewed`

Wire format: `event: <name>` + `data: <json>` + `id: <monotonic>`; 15s heartbeat comment; `retry: 3000`.

## Error codes (`packages/shared/src/messages.ts`)

`VALIDATION_FAILED` · `UNAUTHENTICATED` · `FORBIDDEN` · `NOT_FOUND` · `CONFLICT` · `INVALID_TRANSITION` · `NOTE_NOT_OWNED` · `REVIEW_MESSAGE_REQUIRED` · `RATE_LIMITED` · `DB_UNAVAILABLE` · `REDIS_UNAVAILABLE` · `QUEUE_UNAVAILABLE` · `JOB_FAILED` · `INTERNAL` · `INVALID_CURRENT_PASSWORD` · `NOTE_CONTENT_INVALID` · `ATTACHMENT_TOO_LARGE` · `ATTACHMENT_TYPE_NOT_ALLOWED` · `ATTACHMENT_LIMIT_REACHED` · `ATTACHMENT_UPLOAD_INCOMPLETE` · `MEDIA_NOT_CONFIGURED` · `STORAGE_UNAVAILABLE` · `STORAGE_AUTH_FAILED` · `STORAGE_RATE_LIMITED` · `PUBLISH_TIMEOUT`

## Notice codes (success messages)

`NOTE_CREATED` · `NOTE_UPDATED` · `NOTE_DELETED` · `NOTE_QUEUED` · `NOTE_DEQUEUED` · `QUEUE_POSTED` · `NOTE_APPROVED` · `NOTE_DECLINED` · `QUEUE_RECOVERED` · `ROLE_UPDATED` · `COMMENT_ADDED` · `COMMENT_DELETED` · `SHARE_RECORDED`

## API routes (`/api/v1`)

| Area | Route |
| --- | --- |
| Auth | `POST /auth/register` · `POST /auth/login` · `POST /auth/refresh` · `POST /auth/logout` · `GET /auth/me` · `PATCH /auth/me` · `GET /auth/csrf` |
| Notes | `GET /notes` · `GET /notes/mine` · `GET /notes/mine/counts` · `POST /notes` · `GET /notes/:id` · `GET /notes/:id/jobs` · `PATCH /notes/:id` · `DELETE /notes/:id` |
| Images | `POST /media/sign` · `GET /notes/:id/attachments` · `POST /notes/:id/attachments` · `DELETE /notes/:id/attachments/:attachmentId` |
| Public | `GET /notes/public` · `GET /notes/public/:id` |
| Queue | `GET /queue` · `GET /queue/snapshot` · `GET /queue/batch` · `POST /notes/:id/queue` · `DELETE /notes/:id/queue` · `PATCH /queue/:noteId/position` · `PATCH /queue/reorder` (deprecated) · `POST /queue/post-all` · `POST /notes/:id/retry` |
| Review | `GET /reviews/pending` · `POST /notes/:id/review` · `GET /notes/:id/reviews` |
| Social | `GET /notes/:id/comments` · `POST /notes/:id/comments` · `DELETE /comments/:id` · `POST /notes/:id/likes` · `DELETE /notes/:id/likes` · `POST /notes/:id/shares` · `GET /notes/:id/shares/count` |
| Users | `GET /users` · `PATCH /users/:id/role` · `DELETE /users/:id` |
| Audit | `GET /audit` · `GET /audit/actions` |
| Events | `GET /events/stream` · `GET /events/public` · `GET /events/public/recent` |
| Moderation | `GET /moderation/pending` · `GET /moderation/hidden` · `POST /moderation/notes/:id/hide` · `POST /moderation/notes/:id/unhide` · `POST /moderation/announce-now` (admin) |
| Ops | `GET /health` · `GET /health/ready` |

## Log event names (pino)

`app.started` · `http.request` · `db.connect` · `db.connect.slow` · `db.query.failed` · `redis.connect` · `redis.reconnect` · `redis.command.failed` · `cache.hit` · `cache.miss` · `cache.invalidated` · `queue.job.enqueued` · `queue.job.deduped` · `queue.job.removed` · `queue.job.retried` · `queue.job.started` · `queue.job.progress` · `queue.job.completed` · `queue.job.failed` · `queue.job.dead_letter` · `scheduler.tick` · `scheduler.lock_skipped` · `scheduler.recovered` · `audit.recorded` · `health.degraded`

Levels: `trace|debug|info|warn|error|fatal`, controlled by `LOG_LEVEL`. Redacted: `req.headers.cookie`, `req.headers.authorization`, `password`, `token`, `refreshToken`.

## Environment variables

`NODE_ENV` · `API_PORT` · `WEB_ORIGIN` · `PORT` (compose) · `POSTGRES_PASSWORD` · `DATABASE_URL` · `DIRECT_DATABASE_URL` · `REDIS_URL` · `JWT_ACCESS_SECRET` · `JWT_REFRESH_SECRET` · `ACCESS_TOKEN_TTL` · `REFRESH_TOKEN_TTL` · `COOKIE_DOMAIN` · `COOKIE_SECURE` · `TRUST_THRESHOLD` · `SCHEDULER_ENABLED` · `PUBLISH_SIMULATED_MS` · `PUBLISH_TIMEOUT_MS` · `PUBLISH_JOB_TIMEOUT_MS` · `CLOUDINARY_CLOUD_NAME` · `CLOUDINARY_API_KEY` · `CLOUDINARY_API_SECRET` · `CLOUDINARY_UPLOAD_PRESET` · `AUDIT_RETENTION_DAYS` · `CACHE_ENABLED` · `LOG_LEVEL` · `LOG_PRETTY` · `NEXT_PUBLIC_API_URL`

## Database

Tables: `users` · `refresh_tokens` · `notes` · `reviews` · `comments` · `likes` · `shares` · `publish_jobs` · `audit_logs`

Columns are `snake_case` in Postgres, `camelCase` in TypeScript.
