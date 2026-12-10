import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', ['AUTHOR', 'VIEWER', 'ADMIN']);
export const noteCategoryEnum = pgEnum('note_category', ['DAILY', 'LONG_TERM']);
export const noteStatusEnum = pgEnum('note_status', [
  'DRAFT',
  'QUEUED',
  'PUBLISHING',
  'PENDING_REVIEW',
  'PUBLISHED',
  'REJECTED',
  'FAILED',
]);
export const reviewDecisionEnum = pgEnum('review_decision', ['APPROVED', 'DECLINED']);
export const shareChannelEnum = pgEnum('share_channel', ['LINK', 'X', 'LINKEDIN', 'WHATSAPP', 'NATIVE']);
export const publishJobStatusEnum = pgEnum('publish_job_status', [
  'PENDING',
  'ACTIVE',
  'COMPLETED',
  'FAILED',
]);
export const auditOutcomeEnum = pgEnum('audit_outcome', ['SUCCESS', 'FAILURE']);
export const auditSeverityEnum = pgEnum('audit_severity', ['INFO', 'WARN', 'ERROR']);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    name: text('name').notNull(),
    role: userRoleEnum('role').notNull().default('AUTHOR'),
    timezone: text('timezone').notNull().default('UTC'),
    phone: text('phone'),
    address: text('address'),
    bio: text('bio'),
    profession: text('profession'),
    details: text('details'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('users_email_unique').on(table.email)],
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    userAgent: text('user_agent'),
    ip: text('ip'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('refresh_tokens_hash_unique').on(table.tokenHash),
    index('refresh_tokens_user_idx').on(table.userId),
  ],
);

export const notes = pgTable(
  'notes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    content: text('content').notNull(),
    category: noteCategoryEnum('category').notNull(),
    status: noteStatusEnum('status').notNull().default('DRAFT'),
    queuePosition: smallint('queue_position'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('notes_author_status_idx').on(table.authorId, table.status),
    index('notes_status_updated_idx').on(table.status, table.updatedAt),
    index('notes_category_idx').on(table.category),
    index('notes_published_idx').on(table.publishedAt, table.id),
    index('notes_author_updated_idx').on(table.authorId, table.updatedAt),
    uniqueIndex('notes_author_queue_position_unique')
      .on(table.authorId, table.queuePosition)
      .where(sql`${table.status} = 'QUEUED'`),
    check(
      'notes_queue_position_range',
      sql`${table.queuePosition} is null or (${table.queuePosition} between 1 and 10)`,
    ),
    check('notes_title_length', sql`char_length(${table.title}) between 3 and 200`),
  ],
);

export const reviews = pgTable(
  'reviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    noteId: uuid('note_id')
      .notNull()
      .references(() => notes.id, { onDelete: 'cascade' }),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => users.id, { onDelete: 'set null' }),
    decision: reviewDecisionEnum('decision').notNull(),
    message: text('message').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('reviews_note_idx').on(table.noteId, table.createdAt)],
);

export const comments = pgTable(
  'comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    noteId: uuid('note_id')
      .notNull()
      .references(() => notes.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('comments_note_idx').on(table.noteId, table.createdAt, table.id)],
);

export const likes = pgTable(
  'likes',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    noteId: uuid('note_id')
      .notNull()
      .references(() => notes.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'likes_pkey', columns: [table.userId, table.noteId] }),
    index('likes_note_idx').on(table.noteId),
  ],
);

export const shares = pgTable(
  'shares',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    noteId: uuid('note_id')
      .notNull()
      .references(() => notes.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    channel: shareChannelEnum('channel').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('shares_note_idx').on(table.noteId),
    index('shares_created_idx').on(table.createdAt),
  ],
);

export const publishJobs = pgTable(
  'publish_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    noteId: uuid('note_id')
      .notNull()
      .references(() => notes.id, { onDelete: 'cascade' }),
    bullJobId: text('bull_job_id'),
    status: publishJobStatusEnum('status').notNull().default('PENDING'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('publish_jobs_bull_id_unique').on(table.bullJobId),
    index('publish_jobs_note_idx').on(table.noteId, table.createdAt),
    index('publish_jobs_status_idx').on(table.status, table.updatedAt),
  ],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    actorRole: userRoleEnum('actor_role'),
    action: text('action').notNull(),
    entityType: text('entity_type'),
    entityId: text('entity_id'),
    outcome: auditOutcomeEnum('outcome').notNull(),
    severity: auditSeverityEnum('severity').notNull().default('INFO'),
    messageCode: text('message_code').notNull(),
    message: text('message').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown> | null>(),
    requestId: text('request_id'),
    ip: text('ip'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('audit_logs_created_idx').on(table.createdAt),
    index('audit_logs_actor_idx').on(table.actorId, table.createdAt),
    index('audit_logs_action_idx').on(table.action, table.createdAt),
    index('audit_logs_outcome_idx').on(table.outcome, table.createdAt),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
export type NoteRow = typeof notes.$inferSelect;
export type NewNoteRow = typeof notes.$inferInsert;
export type ReviewRow = typeof reviews.$inferSelect;
export type CommentRow = typeof comments.$inferSelect;
export type ShareRow = typeof shares.$inferSelect;
export type PublishJobRow = typeof publishJobs.$inferSelect;
export type AuditLogRow = typeof auditLogs.$inferSelect;

export type DatabaseSchema = {
  users: typeof users;
  refreshTokens: typeof refreshTokens;
  notes: typeof notes;
  reviews: typeof reviews;
  comments: typeof comments;
  likes: typeof likes;
  shares: typeof shares;
  publishJobs: typeof publishJobs;
  auditLogs: typeof auditLogs;
};
