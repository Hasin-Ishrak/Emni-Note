import { Injectable, Optional } from '@nestjs/common';
import { and, asc, desc, eq, ilike, inArray, lt, ne, or, type SQL } from 'drizzle-orm';
import {
  buildPageInfo,
  decodeCursor,
  encodeCursor,
  type CreateNoteInput,
  type ListNotesQuery,
  type ListPublicNotesQuery,
  type NoteCategory,
  type NoteDto,
  type NoteSummaryDto,
  type ReviewDto,
  type UpdateNoteInput,
} from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { likes, notes, reviews, users, type NoteRow } from '../../database/schema';
import { AppError } from '../../common/errors';
import { sanitizeNoteHtml } from '../../common/sanitize';
import type { AuthenticatedUser } from '../../common/auth.types';
import { NoteCachePort } from '../../common/ports';
import { AuditService } from '../audit/audit.service';
import { toReviewDto } from '../reviews/reviews.mapper';
import { noteCountColumns, toNoteDto, toNoteSummary, type NoteViewRow } from './notes.mapper';

export interface PublicNoteDto extends NoteDto {
  liked: boolean;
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
): { items: T[]; pageInfo: ReturnType<typeof buildPageInfo>['pageInfo'] } {
  const { hasExtra, pageInfo } = buildPageInfo(rows, limit, (row) => cursorOf(row as T));
  return { items: hasExtra ? rows.slice(0, limit) : rows, pageInfo };
}

@Injectable()
export class NotesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    @Optional() private readonly cache?: NoteCachePort,
  ) {}

  async create(author: AuthenticatedUser, input: CreateNoteInput): Promise<NoteDto> {
    const [row] = await this.database.db
      .insert(notes)
      .values({
        authorId: author.id,
        title: input.title,
        content: sanitizeNoteHtml(input.content),
        category: input.category,
        status: 'DRAFT',
      })
      .returning();
    if (!row) throw new AppError('INTERNAL');

    await this.audit.record({
      actor: author,
      action: 'note.created',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'note.created',
      message: 'Note created as a draft.',
      entityType: 'note',
      entityId: row.id,
      metadata: { category: row.category, title: row.title },
    });

    return {
      ...toNoteSummary({
        note: row,
        authorName: author.name,
        likeCount: 0,
        commentCount: 0,
        shareCount: 0,
      }),
      content: row.content,
      reviews: [],
    };
  }

  async listMine(
    author: AuthenticatedUser,
    query: ListNotesQuery,
  ): Promise<{ items: NoteSummaryDto[]; pageInfo: ReturnType<typeof buildPageInfo>['pageInfo'] }> {
    const conditions: SQL[] = [eq(notes.authorId, author.id)];
    if (query.status) conditions.push(eq(notes.status, query.status));
    if (query.category) conditions.push(eq(notes.category, query.category));
    if (query.q) {
      const pattern = `%${query.q}%`;
      const search = or(ilike(notes.title, pattern), ilike(notes.content, pattern));
      if (search) conditions.push(search);
    }
    if (query.cursor) {
      const cursor = parseCursor(query.cursor);
      const after = or(
        lt(notes.updatedAt, cursor.at),
        and(eq(notes.updatedAt, cursor.at), lt(notes.id, cursor.id)),
      );
      if (after) conditions.push(after);
    }

    const rows = await this.database.db
      .select({ note: notes, authorName: users.name, ...noteCountColumns })
      .from(notes)
      .innerJoin(users, eq(users.id, notes.authorId))
      .where(and(...conditions))
      .orderBy(desc(notes.updatedAt), desc(notes.id))
      .limit(query.limit + 1);

    const { items, pageInfo } = paginate(rows, query.limit, (row) =>
      encodeCursor([row.note.updatedAt, row.note.id]),
    );
    return { items: items.map(toNoteSummary), pageInfo };
  }

  async get(user: AuthenticatedUser, id: string): Promise<NoteDto> {
    const row = await this.loadNote(id);
    if (!row) throw new AppError('NOT_FOUND');
    if (row.note.authorId !== user.id && user.role !== 'ADMIN') {
      throw new AppError('NOTE_NOT_OWNED');
    }
    const reviews = await this.loadReviews(id);
    return toNoteDto(row, reviews);
  }

  async update(user: AuthenticatedUser, id: string, input: UpdateNoteInput): Promise<NoteDto> {
    const [existing] = await this.database.db.select().from(notes).where(eq(notes.id, id)).limit(1);
    if (!existing) throw new AppError('NOT_FOUND');
    if (existing.authorId !== user.id) throw new AppError('NOTE_NOT_OWNED');

    if (existing.status !== 'DRAFT' && existing.status !== 'REJECTED') {
      await this.recordTransitionFailure(user, id, 'note.updated', existing.status, {
        fields: Object.keys(input),
      });
      throw new AppError('INVALID_TRANSITION');
    }

    const values: {
      title?: string;
      content?: string;
      category?: NoteCategory;
      updatedAt: Date;
    } = { updatedAt: new Date() };
    if (input.title !== undefined) values.title = input.title;
    if (input.content !== undefined) values.content = sanitizeNoteHtml(input.content);
    if (input.category !== undefined) values.category = input.category;

    const [updated] = await this.database.db
      .update(notes)
      .set(values)
      .where(and(eq(notes.id, id), inArray(notes.status, ['DRAFT', 'REJECTED'])))
      .returning();
    if (!updated) {
      await this.recordTransitionFailure(user, id, 'note.updated', existing.status, {
        fields: Object.keys(input),
      });
      throw new AppError('INVALID_TRANSITION');
    }

    await this.invalidateCache(id, updated.authorId);

    await this.audit.record({
      actor: user,
      action: 'note.updated',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'note.updated',
      message: 'Note updated.',
      entityType: 'note',
      entityId: id,
      metadata: { fields: Object.keys(input) },
    });

    return this.get(user, id);
  }

  async remove(user: AuthenticatedUser, id: string): Promise<void> {
    const [existing] = await this.database.db.select().from(notes).where(eq(notes.id, id)).limit(1);
    if (!existing) throw new AppError('NOT_FOUND');
    if (existing.authorId !== user.id && user.role !== 'ADMIN') {
      throw new AppError('NOTE_NOT_OWNED');
    }
    if (existing.status === 'PUBLISHING') {
      await this.recordTransitionFailure(user, id, 'note.deleted', existing.status);
      throw new AppError('INVALID_TRANSITION');
    }

    const deleted = await this.database.db
      .delete(notes)
      .where(and(eq(notes.id, id), ne(notes.status, 'PUBLISHING')))
      .returning({ id: notes.id });
    if (deleted.length === 0) {
      await this.recordTransitionFailure(user, id, 'note.deleted', existing.status);
      throw new AppError('INVALID_TRANSITION');
    }

    await this.invalidateCache(id, existing.authorId);

    await this.audit.record({
      actor: user,
      action: 'note.deleted',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'note.deleted',
      message: 'Note deleted.',
      entityType: 'note',
      entityId: id,
      metadata: { title: existing.title, authorId: existing.authorId },
    });
  }

  async listPublic(
    query: ListPublicNotesQuery,
  ): Promise<{ items: NoteSummaryDto[]; pageInfo: ReturnType<typeof buildPageInfo>['pageInfo'] }> {
    const conditions: SQL[] = [eq(notes.status, 'PUBLISHED')];
    if (query.category) conditions.push(eq(notes.category, query.category));
    if (query.authorId) conditions.push(eq(notes.authorId, query.authorId));
    if (query.q) {
      const pattern = `%${query.q}%`;
      const search = or(ilike(notes.title, pattern), ilike(notes.content, pattern));
      if (search) conditions.push(search);
    }
    if (query.cursor) {
      const cursor = parseCursor(query.cursor);
      const after = or(
        lt(notes.publishedAt, cursor.at),
        and(eq(notes.publishedAt, cursor.at), lt(notes.id, cursor.id)),
      );
      if (after) conditions.push(after);
    }

    const rows = await this.database.db
      .select({ note: notes, authorName: users.name, ...noteCountColumns })
      .from(notes)
      .innerJoin(users, eq(users.id, notes.authorId))
      .where(and(...conditions))
      .orderBy(desc(notes.publishedAt), desc(notes.id))
      .limit(query.limit + 1);

    const { items, pageInfo } = paginate(rows, query.limit, (row) =>
      encodeCursor([row.note.publishedAt ?? row.note.createdAt, row.note.id]),
    );
    // The summary mapper emits an excerpt only; raw content never leaves this service.
    return { items: items.map(toNoteSummary), pageInfo };
  }

  async getPublic(id: string, viewer?: AuthenticatedUser): Promise<PublicNoteDto> {
    let note = await this.readCached(id);
    if (note && note.status !== 'PUBLISHED') note = null;

    if (!note) {
      const row = await this.loadNote(id);
      if (!row || row.note.status !== 'PUBLISHED') throw new AppError('NOT_FOUND');
      // Public payload never carries admin review messages; the author reads them
      // through GET /notes/:id/reviews or their authenticated note view.
      note = { ...toNoteDto(row, []), reviews: [] };

      if (this.cache && row.note.category === 'DAILY') {
        const ttl = this.cache.ttlSecondsUntilEndOfDay(viewer?.timezone ?? 'UTC');
        await this.cache.set(id, JSON.stringify(note), ttl).catch(() => undefined);
      }
    }

    const liked = viewer ? await this.hasLiked(id, viewer.id) : false;
    return { ...note, content: sanitizeNoteHtml(note.content), liked };
  }

  private async readCached(id: string): Promise<NoteDto | null> {
    if (!this.cache) return null;
    const raw = await this.cache.get(id).catch(() => null);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<NoteDto>;
      if (typeof parsed.id !== 'string' || typeof parsed.content !== 'string') return null;
      if (parsed.category !== 'DAILY') return null;
      return parsed as NoteDto;
    } catch {
      return null;
    }
  }

  private async loadNote(id: string): Promise<NoteViewRow | null> {
    const [row] = await this.database.db
      .select({ note: notes, authorName: users.name, ...noteCountColumns })
      .from(notes)
      .innerJoin(users, eq(users.id, notes.authorId))
      .where(eq(notes.id, id))
      .limit(1);
    return row ?? null;
  }

  private async loadReviews(noteId: string): Promise<ReviewDto[]> {
    const rows = await this.database.db
      .select({ review: reviews, adminName: users.name })
      .from(reviews)
      .innerJoin(users, eq(users.id, reviews.adminId))
      .where(eq(reviews.noteId, noteId))
      .orderBy(asc(reviews.createdAt), asc(reviews.id));
    return rows.map(toReviewDto);
  }

  private async hasLiked(noteId: string, userId: string): Promise<boolean> {
    const [row] = await this.database.db
      .select({ noteId: likes.noteId })
      .from(likes)
      .where(and(eq(likes.noteId, noteId), eq(likes.userId, userId)))
      .limit(1);
    return Boolean(row);
  }

  private async invalidateCache(noteId: string, authorId: string): Promise<void> {
    if (!this.cache) return;
    await this.cache.invalidate(noteId, authorId).catch(() => undefined);
  }

  private async recordTransitionFailure(
    actor: AuthenticatedUser,
    noteId: string,
    action: string,
    status: NoteRow['status'],
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    await this.audit.record({
      actor,
      action,
      outcome: 'FAILURE',
      severity: 'WARN',
      messageCode: 'INVALID_TRANSITION',
      message: 'Requested status transition is not allowed from the current status.',
      entityType: 'note',
      entityId: noteId,
      metadata: { status, ...metadata },
    });
  }
}
