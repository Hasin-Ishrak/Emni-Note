import { z } from 'zod';
import { NOTE_CATEGORIES, NOTE_STATUSES, REVIEW_DECISIONS, USER_ROLES } from './enums';
import { BAN_MESSAGE_MAX, PAGINATION_DEFAULT_LIMIT, PAGINATION_MAX_LIMIT } from './constants';
import { COUNTRY_CODES } from './countries';
import { pageQuerySchema } from './pagination';

export const idSchema = z.string().uuid('Must be a valid id');

export const idParamSchema = z.object({ id: idSchema });

export const emailSchema = z
  .string()
  .trim()
  .min(3)
  .max(254)
  .email('Enter a valid email address')
  .transform((value) => value.toLowerCase());

export const passwordSchema = z
  .string()
  .min(4, 'Password must be at least 4 characters')
  .max(128, 'Password must be at most 128 characters');

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  // No timezone here: the server derives it from city and country (Asia/Dhaka until set).
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(128),
});

/**
 * ISO 3166 alpha 2 code from `COUNTRIES`, case insensitive. An empty string clears it.
 */
export const countryCodeSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine((value) => value === '' || COUNTRY_CODES.includes(value), 'Choose a country from the list');

/**
 * General profile update. Timezone is never accepted from the client: the server derives
 * it from `city` and `country`. Passwords change through `PATCH /auth/password`.
 */
export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    phone: z.string().trim().max(32, 'Phone number is too long').optional(),
    address: z.string().trim().max(200, 'Address is too long').optional(),
    city: z.string().trim().max(120, 'City name is too long').optional(),
    country: countryCodeSchema.optional(),
    bio: z.string().trim().max(500, 'Bio is too long').optional(),
    profession: z.string().trim().max(120, 'Profession is too long').optional(),
    details: z.string().trim().max(2000, 'Details are too long').optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update');

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password').max(128),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Type the new password again').max(128),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: 'The two new passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((value) => value.newPassword !== value.currentPassword, {
    message: 'Choose a password that differs from the current one',
    path: ['newPassword'],
  });

export const updateTrustSchema = z.object({ trusted: z.boolean() });

export const hideNoteSchema = z
  .object({
    reason: z.string().trim().max(500, 'Keep the reason under 500 characters').optional().default(''),
  })
  .default({});

export const updateRoleSchema = z.object({ role: z.enum(USER_ROLES) });

/** `POST /moderation/users/:id/ban`. The message is optional; the banned person reads it. */
export const banUserSchema = z
  .object({
    message: z
      .string()
      .trim()
      .max(BAN_MESSAGE_MAX, `Keep the message under ${BAN_MESSAGE_MAX} characters`)
      .optional()
      .default(''),
  })
  .default({});

export const noteTitleSchema = z
  .string()
  .trim()
  .min(3, 'Title must be at least 3 characters')
  .max(200, 'Title must be at most 200 characters');

export const noteContentSchema = z
  .string()
  .min(1, 'Content cannot be empty')
  .max(100_000, 'Content is too long');

export const createNoteSchema = z.object({
  title: noteTitleSchema,
  content: noteContentSchema,
  category: z.enum(NOTE_CATEGORIES),
});

export const updateNoteSchema = createNoteSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update');

/** @deprecated Whole list rewrite, kept for older clients. Use `moveQueueItemSchema`. */
export const reorderQueueSchema = z.object({
  noteIds: z.array(idSchema).max(1000).refine((ids) => new Set(ids).size === ids.length, 'Duplicate ids'),
});

/**
 * `PATCH /queue/:noteId/position`. Either a relative move (`to`) or "place before
 * this note" (`beforeNoteId`; null puts it at the bottom).
 */
export const moveQueueItemSchema = z.union([
  z.object({ to: z.enum(['top', 'bottom', 'up', 'down']) }).strict(),
  z.object({ beforeNoteId: idSchema.nullable() }).strict(),
]);

/** `POST /notes/:id/attachments`, sent after the browser finished its direct upload. */
export const registerAttachmentSchema = z.object({
  publicId: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .regex(/^emni\/tmp\/[A-Za-z0-9_\-./]+$/, 'Upload the image to the emni/tmp folder first')
    // No empty, "." or ".." segments: they would let a path escape emni/tmp.
    .refine(
      (id) => id.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..'),
      'Upload the image to the emni/tmp folder first',
    ),
  originalName: z.string().trim().max(200).optional(),
});

export const reviewNoteSchema = z.object({
  decision: z.enum(REVIEW_DECISIONS),
  message: z.string().trim().max(2000, 'Review message is too long').optional().default(''),
});

export const createCommentSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty').max(2000, 'Comment is too long'),
});

export const shareNoteSchema = z.object({
  channel: z.enum(['LINK', 'X', 'LINKEDIN', 'WHATSAPP', 'NATIVE']),
});

export const listNotesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(PAGINATION_MAX_LIMIT).default(PAGINATION_DEFAULT_LIMIT),
  cursor: z.string().max(512).optional(),
  status: z.enum(NOTE_STATUSES).optional(),
  category: z.enum(NOTE_CATEGORIES).optional(),
  q: z.string().trim().max(120).optional(),
});

export const listPublicNotesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(PAGINATION_MAX_LIMIT).default(PAGINATION_DEFAULT_LIMIT),
  cursor: z.string().max(512).optional(),
  category: z.enum(NOTE_CATEGORIES).optional(),
  q: z.string().trim().max(120).optional(),
  authorId: z.string().uuid().optional(),
});

/** @deprecated Cursor shape kept for older clients. `GET /users` now reads `listUsersPageQuerySchema`. */
export const listUsersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(PAGINATION_MAX_LIMIT).default(PAGINATION_DEFAULT_LIMIT),
  cursor: z.string().max(512).optional(),
  role: z.enum(USER_ROLES).optional(),
  q: z.string().trim().max(120).optional(),
});

export const listCommentsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(PAGINATION_MAX_LIMIT).default(PAGINATION_DEFAULT_LIMIT),
  cursor: z.string().max(512).optional(),
});

/** @deprecated Cursor shape kept for older clients. `GET /audit` now reads `listAuditPageQuerySchema`. */
export const listAuditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(PAGINATION_MAX_LIMIT).default(PAGINATION_DEFAULT_LIMIT),
  cursor: z.string().max(512).optional(),
  action: z.string().max(80).optional(),
  outcome: z.enum(['SUCCESS', 'FAILURE']).optional(),
  severity: z.enum(['INFO', 'WARN', 'ERROR']).optional(),
  actorId: z.string().uuid().optional(),
  entityType: z.string().max(40).optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
});

/* Page based list queries (admin and moderation tables). */

const booleanQuery = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

/** `GET /users`. Sort fields: createdAt, name, email, role. */
export const listUsersPageQuerySchema = pageQuerySchema.extend({
  role: z.enum(USER_ROLES).optional(),
  trusted: booleanQuery.optional(),
  banned: booleanQuery.optional(),
});

/** `GET /moderation/users` (moderators and admins). Sort fields: createdAt, name, email, role, bannedAt. */
export const listModerationUsersQuerySchema = pageQuerySchema.extend({
  role: z.enum(USER_ROLES).optional(),
  banned: booleanQuery.optional(),
});

/** `GET /audit`. Sort field: createdAt. `q` searches action and message. */
export const listAuditPageQuerySchema = pageQuerySchema.extend({
  action: z.string().max(80).optional(),
  outcome: z.enum(['SUCCESS', 'FAILURE']).optional(),
  severity: z.enum(['INFO', 'WARN', 'ERROR']).optional(),
  actorId: z.string().uuid().optional(),
  entityType: z.string().max(40).optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
});

/**
 * `GET /moderation/pending` (sort: updatedAt, createdAt, title; default updatedAt.asc)
 * and `GET /moderation/hidden` (sort: hiddenAt, title; default hiddenAt.desc).
 */
export const listModerationQuerySchema = pageQuerySchema.extend({
  category: z.enum(NOTE_CATEGORIES).optional(),
  authorId: z.string().uuid().optional(),
});

/** Accepts `a,b` or repeated query keys. */
function listOf<T extends readonly [string, ...string[]]>(values: T) {
  return z
    .preprocess((value) => {
      if (value === undefined || value === '') return undefined;
      const parts = (Array.isArray(value) ? value : [value]).flatMap((item) => String(item).split(','));
      return parts.map((part) => part.trim()).filter(Boolean);
    }, z.array(z.enum(values)).max(values.length))
    .optional();
}

/**
 * `GET /notes/mine`: the writer's "My posts" log. Sort fields: updatedAt (default desc),
 * createdAt, publishedAt, title, status. `status` and `category` take one value or a
 * comma separated list. `hidden=true` keeps only hidden notes, `false` drops them.
 */
export const listMyNotesQuerySchema = pageQuerySchema.extend({
  status: listOf(NOTE_STATUSES),
  category: listOf(NOTE_CATEGORIES),
  hidden: booleanQuery.optional(),
});

/** `GET /queue`: the waiting queue as a page based table, in queue order. `q` searches titles. */
export const listQueueQuerySchema = pageQuerySchema.extend({
  category: listOf(NOTE_CATEGORIES),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
export type CreateNoteInput = z.infer<typeof createNoteSchema>;
export type UpdateNoteInput = z.infer<typeof updateNoteSchema>;
export type ReorderQueueInput = z.infer<typeof reorderQueueSchema>;
export type ReviewNoteInput = z.infer<typeof reviewNoteSchema>;
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type ShareNoteInput = z.infer<typeof shareNoteSchema>;
export type ListNotesQuery = z.infer<typeof listNotesQuerySchema>;
export type ListPublicNotesQuery = z.infer<typeof listPublicNotesQuerySchema>;
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type ListCommentsQuery = z.infer<typeof listCommentsQuerySchema>;
export type ListAuditQuery = z.infer<typeof listAuditQuerySchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type UpdateTrustInput = z.infer<typeof updateTrustSchema>;
export type HideNoteInput = z.infer<typeof hideNoteSchema>;
export type ListUsersPageQuery = z.infer<typeof listUsersPageQuerySchema>;
export type ListAuditPageQuery = z.infer<typeof listAuditPageQuerySchema>;
export type ListModerationQuery = z.infer<typeof listModerationQuerySchema>;
export type MoveQueueItemInput = z.infer<typeof moveQueueItemSchema>;
export type RegisterAttachmentInput = z.infer<typeof registerAttachmentSchema>;
export type ListMyNotesQuery = z.infer<typeof listMyNotesQuerySchema>;
export type ListQueueQuery = z.infer<typeof listQueueQuerySchema>;
export type BanUserInput = z.infer<typeof banUserSchema>;
export type ListModerationUsersQuery = z.infer<typeof listModerationUsersQuerySchema>;
