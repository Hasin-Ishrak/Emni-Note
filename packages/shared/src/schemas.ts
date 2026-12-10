import { z } from 'zod';
import { NOTE_CATEGORIES, NOTE_STATUSES, REVIEW_DECISIONS, USER_ROLES } from './enums';
import { PAGINATION_DEFAULT_LIMIT, PAGINATION_MAX_LIMIT } from './constants';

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
  timezone: z.string().min(1).max(64).default('UTC'),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(128),
});

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    timezone: z.string().min(1).max(64).optional(),
    password: passwordSchema.optional(),
    phone: z.string().trim().max(32, 'Phone number is too long').optional(),
    address: z.string().trim().max(200, 'Address is too long').optional(),
    bio: z.string().trim().max(500, 'Bio is too long').optional(),
    profession: z.string().trim().max(120, 'Profession is too long').optional(),
    details: z.string().trim().max(2000, 'Details are too long').optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update');

export const updateRoleSchema = z.object({ role: z.enum(USER_ROLES) });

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

export const reorderQueueSchema = z.object({
  noteIds: z.array(idSchema).max(10).refine((ids) => new Set(ids).size === ids.length, 'Duplicate ids'),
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
