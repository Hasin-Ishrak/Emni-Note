import { sql } from 'drizzle-orm';
import {
  REVIEW_CLAIM_TTL_MS,
  type AttachmentDto,
  type ErrorCode,
  type NoteDto,
  type NoteSummaryDto,
  type ReviewDto,
} from '@emni/shared';
import { toExcerpt, sanitizeNoteHtml } from '../../common/sanitize';
import { comments, likes, noteAttachments, notes, shares, users, type NoteRow } from '../../database/schema';
import { noteLock } from './notes.rules';

/** Correlated count subqueries shared by every note listing. */
export const noteCountColumns = {
  likeCount: sql<number>`(select count(*)::int from ${likes} where ${likes.noteId} = ${notes.id})`,
  commentCount: sql<number>`(select count(*)::int from ${comments} where ${comments.noteId} = ${notes.id})`,
  shareCount: sql<number>`(select count(*)::int from ${shares} where ${shares.noteId} = ${notes.id})`,
  attachmentCount: sql<number>`(select count(*)::int from ${noteAttachments} where ${noteAttachments.noteId} = ${notes.id})`,
} as const;

/**
 * SQL: the note has a review claim that is still within REVIEW_CLAIM_TTL_MS, on the
 * database clock (claims are stamped with the database `now()`).
 */
export const claimActiveSql = sql<boolean>`(${notes.reviewStartedAt} is not null and ${notes.reviewStartedAt} > now() - (${REVIEW_CLAIM_TTL_MS}::int * interval '1 millisecond'))`;

/** Author columns every note listing selects (joined as `users` on `notes.author_id`). */
export const noteAuthorColumns = {
  authorName: users.name,
  authorBannedAt: users.bannedAt,
} as const;

export interface NoteViewRow {
  note: NoteRow;
  authorName: string;
  /** The writer's ban time; a banned writer's notes are locked (`BANNED`). */
  authorBannedAt: Date | null;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  attachmentCount?: number;
}

export function toNoteSummary(row: NoteViewRow): NoteSummaryDto {
  return {
    id: row.note.id,
    title: row.note.title,
    excerpt: toExcerpt(row.note.content),
    category: row.note.category,
    status: row.note.status,
    queuePosition: row.note.queuePosition,
    publishedAt: row.note.publishedAt ? row.note.publishedAt.toISOString() : null,
    createdAt: row.note.createdAt.toISOString(),
    updatedAt: row.note.updatedAt.toISOString(),
    author: { id: row.note.authorId, name: row.authorName },
    hiddenAt: row.note.hiddenAt ? row.note.hiddenAt.toISOString() : null,
    hiddenReason: row.note.hiddenAt ? (row.note.hiddenReason ?? '') : null,
    likeCount: Number(row.likeCount),
    commentCount: Number(row.commentCount),
    shareCount: Number(row.shareCount),
    lastErrorCode: (row.note.lastErrorCode as ErrorCode | null) ?? null,
    attachmentCount: Number(row.attachmentCount ?? 0),
    ...noteLock(row.note, { authorBanned: row.authorBannedAt !== null, now: new Date() }),
  };
}

export function toNoteDto(
  row: NoteViewRow,
  reviews: ReviewDto[],
  attachments: AttachmentDto[] = [],
): NoteDto {
  return {
    ...toNoteSummary(row),
    content: sanitizeNoteHtml(row.note.content),
    reviews,
    attachments,
  };
}
