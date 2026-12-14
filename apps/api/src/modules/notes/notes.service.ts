import { Injectable, Optional } from '@nestjs/common';
import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import {
  JOB_ATTEMPTS,
  NOTE_STATUSES,
  buildPageInfo,
  buildPageNumberInfo,
  pageOffset,
  parseSort,
  type AttachmentDto,
  type ErrorCode,
  type ListMyNotesQuery,
  type MyNoteCountsDto,
  type NoteStatus,
  type PagedResult,
  type PublishRunDto,
  canModerate,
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
  errors,
} from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { likes, notes, publishJobs, reviews, users, type NoteRow } from '../../database/schema';
import { AppError } from '../../common/errors';
import { sanitizeNoteHtml } from '../../common/sanitize';
import type { AuthenticatedUser } from '../../common/auth.types';
import { NoteCachePort } from '../../common/ports';
import { AuditService } from '../audit/audit.service';
import { toReviewDto } from '../reviews/reviews.mapper';
import { loadAttachments } from '../attachments/attachments.service';
import { toAttachmentDto } from '../attachments/attachments.mapper';
import {
  claimActiveSql,
  noteAuthorColumns,
  noteCountColumns,
  toNoteDto,
  toNoteSummary,
  type NoteViewRow,
} from './notes.mapper';
import { editRefusalCode, noteLock } from './notes.rules';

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

const MY_NOTES_SORT_FIELDS = ['updatedAt', 'createdAt', 'publishedAt', 'title', 'status'] as const;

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
        authorBannedAt: author.bannedAt,
        likeCount: 0,
        commentCount: 0,
        shareCount: 0,
      }),
      content: row.content,
      reviews: [],
      attachments: [],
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
      .select({ note: notes, ...noteAuthorColumns, ...noteCountColumns })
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
    // Moderators read any note so they can review, hide, and unhide it.
    if (row.note.authorId !== user.id && !canModerate(user.role)) {
      throw new AppError('NOTE_NOT_OWNED');
    }
    const reviews = await this.loadReviews(id);
    return toNoteDto(row, reviews, await this.loadAttachmentDtos(id));
  }

  /** "My posts" log: page based with totals, filters, and sort. */
  async listMinePaged(
    author: AuthenticatedUser,
    query: ListMyNotesQuery,
  ): Promise<PagedResult<NoteSummaryDto>> {
    const conditions: SQL[] = [eq(notes.authorId, author.id)];
    if (query.status?.length) conditions.push(inArray(notes.status, query.status));
    if (query.category?.length) conditions.push(inArray(notes.category, query.category));
    if (query.hidden === true) conditions.push(isNotNull(notes.hiddenAt));
    if (query.hidden === false) conditions.push(isNull(notes.hiddenAt));
    if (query.q) {
      const pattern = `%${query.q}%`;
      const search = or(ilike(notes.title, pattern), ilike(notes.content, pattern));
      if (search) conditions.push(search);
    }
    const where = and(...conditions);

    const sort = parseSort(query.sort, MY_NOTES_SORT_FIELDS, { field: 'updatedAt', direction: 'desc' });
    const column = {
      updatedAt: notes.updatedAt,
      createdAt: notes.createdAt,
      publishedAt: notes.publishedAt,
      title: notes.title,
      status: notes.status,
    }[sort.field];
    const order =
      sort.direction === 'asc' ? sql`${column} asc nulls last` : sql`${column} desc nulls last`;

    const [count] = await this.database.db
      .select({ value: sql<number>`count(*)::int` })
      .from(notes)
      .where(where);
    const rows = await this.database.db
      .select({ note: notes, ...noteAuthorColumns, ...noteCountColumns })
      .from(notes)
      .innerJoin(users, eq(users.id, notes.authorId))
      .where(where)
      .orderBy(order, desc(notes.id))
      .limit(query.perPage)
      .offset(pageOffset(query.page, query.perPage));

    return {
      items: rows.map(toNoteSummary),
      pageInfo: buildPageNumberInfo(query.page, query.perPage, Number(count?.value ?? 0)),
    };
  }

  async countMine(author: AuthenticatedUser): Promise<MyNoteCountsDto> {
    const rows = await this.database.db
      .select({
        status: notes.status,
        value: sql<number>`count(*)::int`,
        hidden: sql<number>`count(${notes.hiddenAt})::int`,
      })
      .from(notes)
      .where(eq(notes.authorId, author.id))
      .groupBy(notes.status);
    const byStatus = Object.fromEntries(NOTE_STATUSES.map((status) => [status, 0])) as Record<
      NoteStatus,
      number
    >;
    let total = 0;
    let hidden = 0;
    for (const row of rows) {
      byStatus[row.status] = Number(row.value);
      total += Number(row.value);
      hidden += Number(row.hidden);
    }
    return { total, byStatus, hidden };
  }

  /** Publish history of one note, newest send first. Writer and moderators only. */
  async listJobs(user: AuthenticatedUser, id: string): Promise<PublishRunDto[]> {
    const [note] = await this.database.db
      .select({ authorId: notes.authorId })
      .from(notes)
      .where(eq(notes.id, id))
      .limit(1);
    if (!note) throw new AppError('NOT_FOUND');
    if (note.authorId !== user.id && !canModerate(user.role)) throw new AppError('NOTE_NOT_OWNED');

    const runs = await this.database.db
      .select()
      .from(publishJobs)
      .where(eq(publishJobs.noteId, id))
      .orderBy(desc(publishJobs.createdAt), desc(publishJobs.id));

    return runs.map((run) => ({
      id: run.id,
      batchId: run.batchId,
      status: run.status,
      attempts: run.attempts,
      maxAttempts: JOB_ATTEMPTS,
      errorCode: (run.errorCode as ErrorCode | null) ?? null,
      attachmentName: run.attachmentName,
      queuedAt: run.createdAt.toISOString(),
      dispatchedAt: run.dispatchedAt ? run.dispatchedAt.toISOString() : null,
      startedAt: run.startedAt ? run.startedAt.toISOString() : null,
      finishedAt: run.finishedAt ? run.finishedAt.toISOString() : null,
      attemptLog: (run.attemptLog ?? []).map((entry) => ({
        attempt: entry.attempt,
        startedAt: entry.startedAt,
        finishedAt: entry.finishedAt,
        outcome: entry.outcome,
        errorCode: (entry.errorCode as ErrorCode | null) ?? null,
        attachmentName: entry.attachmentName,
      })),
    }));
  }

  private async loadAttachmentDtos(noteId: string): Promise<AttachmentDto[]> {
    return (await loadAttachments(this.database.db, noteId)).map(toAttachmentDto);
  }

  async update(user: AuthenticatedUser, id: string, input: UpdateNoteInput): Promise<NoteDto> {
    const [existing] = await this.database.db.select().from(notes).where(eq(notes.id, id)).limit(1);
    if (!existing) throw new AppError('NOT_FOUND');
    if (existing.authorId !== user.id) throw new AppError('NOTE_NOT_OWNED');

    const values: {
      title?: string;
      content?: string;
      category?: NoteCategory;
      updatedAt: Date;
    } = { updatedAt: new Date() };
    if (input.title !== undefined) values.title = input.title;
    if (input.content !== undefined) values.content = sanitizeNoteHtml(input.content);
    if (input.category !== undefined) values.category = input.category;

    // One conditional UPDATE decides: DRAFT and FAILED, or PENDING_REVIEW with no active
    // review claim, and never hidden. A claim landing at the same moment cannot race it:
    // Postgres re-checks this WHERE against the claimed row and the edit matches nothing.
    // A pending note stays PENDING_REVIEW; only its text changes.
    const [updated] = await this.database.db
      .update(notes)
      .set(values)
      .where(
        and(
          eq(notes.id, id),
          eq(notes.authorId, user.id),
          isNull(notes.hiddenAt),
          or(
            inArray(notes.status, ['DRAFT', 'FAILED']),
            and(eq(notes.status, 'PENDING_REVIEW'), sql`not ${claimActiveSql}`),
          ),
        ),
      )
      .returning();
    if (!updated) {
      // Re-read: the status or claim may have changed since the first read.
      const [current] = await this.database.db.select().from(notes).where(eq(notes.id, id)).limit(1);
      if (!current) throw new AppError('NOT_FOUND');
      const lock = noteLock(current, { authorBanned: user.bannedAt !== null, now: new Date() });
      const code = lock.lockReason ? editRefusalCode(lock.lockReason) : 'INVALID_TRANSITION';
      await this.recordTransitionFailure(user, id, 'note.updated', current.status, {
        fields: Object.keys(input),
        lockReason: lock.lockReason,
      }, code);
      throw new AppError(code);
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
      metadata: { fields: Object.keys(input), status: updated.status },
    });

    return this.get(user, id);
  }

  /**
   * "Start a new draft from it": copies title, text and kind of one of the writer's own
   * notes (any status) into a fresh DRAFT. Images are not copied.
   */
  async duplicate(user: AuthenticatedUser, id: string): Promise<NoteDto> {
    const [source] = await this.database.db.select().from(notes).where(eq(notes.id, id)).limit(1);
    if (!source) throw new AppError('NOT_FOUND');
    if (source.authorId !== user.id) throw new AppError('NOTE_NOT_OWNED');

    const [row] = await this.database.db
      .insert(notes)
      .values({
        authorId: user.id,
        title: source.title,
        content: sanitizeNoteHtml(source.content),
        category: source.category,
        status: 'DRAFT',
      })
      .returning();
    if (!row) throw new AppError('INTERNAL');

    await this.audit.record({
      actor: user,
      action: 'note.duplicated',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'NOTE_DUPLICATED',
      message: 'Note copied into a new draft.',
      entityType: 'note',
      entityId: row.id,
      metadata: { sourceId: source.id, sourceStatus: source.status, title: row.title },
    });

    return {
      ...toNoteSummary({
        note: row,
        authorName: user.name,
        authorBannedAt: user.bannedAt,
        likeCount: 0,
        commentCount: 0,
        shareCount: 0,
      }),
      content: row.content,
      reviews: [],
      attachments: [],
    };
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
    // Hidden notes never reach the public feed.
    const conditions: SQL[] = [eq(notes.status, 'PUBLISHED'), isNull(notes.hiddenAt)];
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
      .select({ note: notes, ...noteAuthorColumns, ...noteCountColumns })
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
    if (note && (note.status !== 'PUBLISHED' || note.hiddenAt)) note = null;

    if (!note) {
      const row = await this.loadNote(id);
      // Hidden notes read as missing to the public; the cache entry was purged on hide.
      if (!row || row.note.status !== 'PUBLISHED' || row.note.hiddenAt) {
        throw new AppError('NOT_FOUND');
      }
      // Public payload never carries admin review messages; the author reads them
      // through GET /notes/:id/reviews or their authenticated note view.
      const images = (await this.loadAttachmentDtos(id)).filter((image) => image.status === 'VERIFIED');
      note = { ...toNoteDto(row, [], images), reviews: [] };

      if (this.cache && row.note.category === 'DAILY') {
        const ttl = this.cache.ttlSecondsUntilEndOfDay(viewer?.timezone ?? 'UTC');
        await this.cache.set(id, JSON.stringify(note), ttl).catch(() => undefined);
      }
    }

    const liked = viewer ? await this.hasLiked(id, viewer.id) : false;
    return {
      ...note,
      attachments: note.attachments ?? [],
      content: sanitizeNoteHtml(note.content),
      liked,
    };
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
      .select({ note: notes, ...noteAuthorColumns, ...noteCountColumns })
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
      .leftJoin(users, eq(users.id, reviews.adminId))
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
    code: ErrorCode = 'INVALID_TRANSITION',
  ): Promise<void> {
    await this.audit.record({
      actor,
      action,
      outcome: 'FAILURE',
      severity: code === 'INVALID_TRANSITION' ? 'WARN' : errors[code].severity,
      messageCode: code,
      message:
        code === 'INVALID_TRANSITION'
          ? 'Requested status transition is not allowed from the current status.'
          : errors[code].admin,
      entityType: 'note',
      entityId: noteId,
      metadata: { status, ...metadata },
    });
  }
}
