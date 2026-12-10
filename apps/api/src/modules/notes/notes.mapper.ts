import { sql } from 'drizzle-orm';
import type { NoteDto, NoteSummaryDto, ReviewDto } from '@emni/shared';
import { toExcerpt, sanitizeNoteHtml } from '../../common/sanitize';
import { comments, likes, notes, shares, type NoteRow } from '../../database/schema';

/** Correlated count subqueries shared by every note listing. */
export const noteCountColumns = {
  likeCount: sql<number>`(select count(*)::int from ${likes} where ${likes.noteId} = ${notes.id})`,
  commentCount: sql<number>`(select count(*)::int from ${comments} where ${comments.noteId} = ${notes.id})`,
  shareCount: sql<number>`(select count(*)::int from ${shares} where ${shares.noteId} = ${notes.id})`,
} as const;

export interface NoteViewRow {
  note: NoteRow;
  authorName: string;
  likeCount: number;
  commentCount: number;
  shareCount: number;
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
    likeCount: Number(row.likeCount),
    commentCount: Number(row.commentCount),
    shareCount: Number(row.shareCount),
  };
}

export function toNoteDto(row: NoteViewRow, reviews: ReviewDto[]): NoteDto {
  return {
    ...toNoteSummary(row),
    content: sanitizeNoteHtml(row.note.content),
    reviews,
  };
}
