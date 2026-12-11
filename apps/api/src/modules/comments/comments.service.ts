import { Injectable } from '@nestjs/common';
import { and, asc, eq, gt, isNull, or, type SQL } from 'drizzle-orm';
import {
  buildPageInfo,
  decodeCursor,
  encodeCursor,
  type CommentDto,
  type CreateCommentInput,
  type ListCommentsQuery,
  type PageInfo,
} from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { comments, notes, users, type CommentRow } from '../../database/schema';
import { AppError } from '../../common/errors';
import type { AuthenticatedUser } from '../../common/auth.types';
import { AuditService } from '../audit/audit.service';

interface CommentViewRow {
  comment: CommentRow;
  authorName: string;
}

function toCommentDto(row: CommentViewRow): CommentDto {
  return {
    id: row.comment.id,
    noteId: row.comment.noteId,
    body: row.comment.body,
    createdAt: row.comment.createdAt.toISOString(),
    author: { id: row.comment.userId, name: row.authorName },
  };
}

interface TimestampCursor {
  at: Date;
  id: string;
}

function parseCursor(cursor: string): TimestampCursor {
  const parts = decodeCursor(cursor);
  const [at, id] = parts ?? [];
  const date = at ? new Date(at) : new Date(Number.NaN);
  if (!id || Number.isNaN(date.getTime())) {
    throw new AppError('VALIDATION_FAILED', 'Invalid pagination cursor');
  }
  return { at: date, id };
}

function paginate<T>(
  rows: T[],
  limit: number,
  cursorOf: (row: T) => string,
): { items: T[]; pageInfo: PageInfo } {
  const { hasExtra, pageInfo } = buildPageInfo(rows, limit, (row) => cursorOf(row as T));
  return { items: hasExtra ? rows.slice(0, limit) : rows, pageInfo };
}

@Injectable()
export class CommentsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async list(
    noteId: string,
    query: ListCommentsQuery,
  ): Promise<{ items: CommentDto[]; pageInfo: PageInfo }> {
    await this.assertPublished(noteId);

    const conditions: SQL[] = [eq(comments.noteId, noteId)];
    if (query.cursor) {
      const cursor = parseCursor(query.cursor);
      const after = or(
        gt(comments.createdAt, cursor.at),
        and(eq(comments.createdAt, cursor.at), gt(comments.id, cursor.id)),
      );
      if (after) conditions.push(after);
    }

    const rows = await this.database.db
      .select({ comment: comments, authorName: users.name })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.userId))
      .where(and(...conditions))
      .orderBy(asc(comments.createdAt), asc(comments.id))
      .limit(query.limit + 1);

    const { items, pageInfo } = paginate(rows, query.limit, (row) =>
      encodeCursor([row.comment.createdAt, row.comment.id]),
    );
    return { items: items.map(toCommentDto), pageInfo };
  }

  async create(
    author: AuthenticatedUser,
    noteId: string,
    input: CreateCommentInput,
  ): Promise<CommentDto> {
    await this.assertPublished(noteId);

    const [row] = await this.database.db
      .insert(comments)
      .values({ noteId, userId: author.id, body: input.body })
      .returning();
    if (!row) throw new AppError('INTERNAL');

    await this.audit.record({
      actor: author,
      action: 'comment.created',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'comment.created',
      message: 'Comment posted.',
      entityType: 'comment',
      entityId: row.id,
      metadata: { noteId },
    });

    return toCommentDto({ comment: row, authorName: author.name });
  }

  async remove(user: AuthenticatedUser, commentId: string): Promise<void> {
    const [row] = await this.database.db
      .select()
      .from(comments)
      .where(eq(comments.id, commentId))
      .limit(1);
    if (!row) throw new AppError('NOT_FOUND');
    if (row.userId !== user.id && user.role !== 'ADMIN') throw new AppError('FORBIDDEN');

    await this.database.db.delete(comments).where(eq(comments.id, commentId));

    await this.audit.record({
      actor: user,
      action: 'comment.deleted',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'comment.deleted',
      message: 'Comment deleted.',
      entityType: 'comment',
      entityId: commentId,
      metadata: { noteId: row.noteId, authorId: row.userId },
    });
  }

  private async assertPublished(noteId: string): Promise<void> {
    const [note] = await this.database.db
      .select({ id: notes.id })
      .from(notes)
      .where(and(eq(notes.id, noteId), eq(notes.status, 'PUBLISHED'), isNull(notes.hiddenAt)))
      .limit(1);
    if (!note) throw new AppError('NOT_FOUND');
  }
}
