import { Injectable, Optional } from '@nestjs/common';
import { and, asc, desc, eq, ilike, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  SSE_EVENTS,
  buildPageNumberInfo,
  type NoteVisibilityEvent,
  pageOffset,
  parseSort,
  type HiddenNoteDto,
  type HideNoteInput,
  type ListModerationQuery,
  type ModerationResultDto,
  type NoteSummaryDto,
  type PagedResult,
} from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { auditLogs, notes, users, type NoteRow } from '../../database/schema';
import { AppError } from '../../common/errors';
import { currentRequestId } from '../../common/request-context';
import type { AuthenticatedUser } from '../../common/auth.types';
import { EventBusPort, NoteCachePort } from '../../common/ports';
import { AuditService } from '../audit/audit.service';
import { noteAuthorColumns, noteCountColumns, toNoteSummary } from '../notes/notes.mapper';
import { TrustService } from '../trust/trust.service';

const PENDING_SORT_FIELDS = ['updatedAt', 'createdAt', 'title'] as const;
const HIDDEN_SORT_FIELDS = ['hiddenAt', 'title'] as const;
const hider = alias(users, 'hider');

@Injectable()
export class ModerationService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly trust: TrustService,
    @Optional() private readonly cache?: NoteCachePort,
    @Optional() private readonly events?: EventBusPort,
  ) {}

  /** Review queue: notes waiting for a decision, oldest first by default. */
  async listPending(query: ListModerationQuery): Promise<PagedResult<NoteSummaryDto>> {
    const conditions = this.filters(query, [eq(notes.status, 'PENDING_REVIEW')]);
    const where = and(...conditions);
    const sort = parseSort(query.sort, PENDING_SORT_FIELDS, {
      field: 'updatedAt',
      direction: 'asc',
    });
    const column = { updatedAt: notes.updatedAt, createdAt: notes.createdAt, title: notes.title }[
      sort.field
    ];
    const order = sort.direction === 'asc' ? asc : desc;

    const [rows, [count]] = await Promise.all([
      this.database.db
        .select({ note: notes, ...noteAuthorColumns, ...noteCountColumns })
        .from(notes)
        .innerJoin(users, eq(users.id, notes.authorId))
        .where(where)
        .orderBy(order(column), order(notes.id))
        .limit(query.perPage)
        .offset(pageOffset(query.page, query.perPage)),
      this.database.db
        .select({ value: sql<number>`count(*)::int` })
        .from(notes)
        .innerJoin(users, eq(users.id, notes.authorId))
        .where(where),
    ]);

    return {
      items: rows.map(toNoteSummary),
      pageInfo: buildPageNumberInfo(query.page, query.perPage, Number(count?.value ?? 0)),
    };
  }

  /** Hidden notes, most recently hidden first by default. */
  async listHidden(query: ListModerationQuery): Promise<PagedResult<HiddenNoteDto>> {
    const conditions = this.filters(query, [isNotNull(notes.hiddenAt)]);
    const where = and(...conditions);
    const sort = parseSort(query.sort, HIDDEN_SORT_FIELDS, {
      field: 'hiddenAt',
      direction: 'desc',
    });
    const column = { hiddenAt: notes.hiddenAt, title: notes.title }[sort.field];
    const order = sort.direction === 'asc' ? asc : desc;

    const [rows, [count]] = await Promise.all([
      this.database.db
        .select({
          note: notes,
          ...noteAuthorColumns,
          hiderName: hider.name,
          ...noteCountColumns,
        })
        .from(notes)
        .innerJoin(users, eq(users.id, notes.authorId))
        .leftJoin(hider, eq(hider.id, notes.hiddenBy))
        .where(where)
        .orderBy(order(column), order(notes.id))
        .limit(query.perPage)
        .offset(pageOffset(query.page, query.perPage)),
      this.database.db
        .select({ value: sql<number>`count(*)::int` })
        .from(notes)
        .innerJoin(users, eq(users.id, notes.authorId))
        .where(where),
    ]);

    return {
      items: rows.map((row) => ({
        ...toNoteSummary(row),
        hiddenAt: (row.note.hiddenAt ?? row.note.updatedAt).toISOString(),
        hiddenBy: { id: row.note.hiddenBy, name: row.hiderName ?? 'Former moderator' },
      })),
      pageInfo: buildPageNumberInfo(query.page, query.perPage, Number(count?.value ?? 0)),
    };
  }

  /** Hides a live note from readers. The writer still sees it with the reason. */
  async hide(
    actor: AuthenticatedUser,
    noteId: string,
    input: HideNoteInput,
  ): Promise<ModerationResultDto> {
    const reason = input.reason ?? '';
    const now = new Date();
    let result: { note: NoteRow; trusted: boolean; approvedCount: number };

    try {
      result = await this.database.db.transaction(async (tx) => {
        const [note] = await tx.select().from(notes).where(eq(notes.id, noteId)).limit(1).for('update');
        if (!note) throw new AppError('NOT_FOUND');
        if (note.status !== 'PUBLISHED' || note.hiddenAt) throw new AppError('INVALID_TRANSITION');

        const [updated] = await tx
          .update(notes)
          // Hiding also clears any leftover review claim.
          .set({
            hiddenAt: now,
            hiddenBy: actor.id,
            hiddenReason: reason,
            reviewStartedAt: null,
            reviewStartedBy: null,
            updatedAt: now,
          })
          .where(and(eq(notes.id, noteId), isNull(notes.hiddenAt)))
          .returning();
        if (!updated) throw new AppError('INVALID_TRANSITION');

        await tx.insert(auditLogs).values({
          actorId: actor.id,
          actorRole: actor.role,
          action: 'note.hidden',
          entityType: 'note',
          entityId: noteId,
          outcome: 'SUCCESS',
          severity: 'INFO',
          messageCode: 'NOTE_HIDDEN',
          message: 'Note hidden from readers.',
          metadata: { title: updated.title, reason, authorId: updated.authorId },
          requestId: currentRequestId() ?? null,
        });

        const trust = await this.trust.recordStrike(tx, updated.authorId, actor, 'hidden', noteId);
        return {
          note: updated,
          trusted: trust?.trusted ?? false,
          approvedCount: trust?.approvedCount ?? 0,
        };
      });
    } catch (error) {
      await this.recordRefusal(actor, noteId, 'note.hidden', error);
      throw error;
    }

    await this.purge(result.note);
    await this.tellWriter(result.note, 'note.hidden', reason);
    return this.toResult(result);
  }

  /** Puts a hidden note back on the public shelf. Trust is not restored. */
  async unhide(actor: AuthenticatedUser, noteId: string): Promise<ModerationResultDto> {
    const now = new Date();
    let result: { note: NoteRow; trusted: boolean; approvedCount: number };

    try {
      result = await this.database.db.transaction(async (tx) => {
        const [note] = await tx.select().from(notes).where(eq(notes.id, noteId)).limit(1).for('update');
        if (!note) throw new AppError('NOT_FOUND');
        if (!note.hiddenAt) throw new AppError('INVALID_TRANSITION');

        const [updated] = await tx
          .update(notes)
          .set({
            hiddenAt: null,
            hiddenBy: null,
            hiddenReason: null,
            reviewStartedAt: null,
            reviewStartedBy: null,
            updatedAt: now,
          })
          .where(eq(notes.id, noteId))
          .returning();
        if (!updated) throw new AppError('INVALID_TRANSITION');

        await tx.insert(auditLogs).values({
          actorId: actor.id,
          actorRole: actor.role,
          action: 'note.unhidden',
          entityType: 'note',
          entityId: noteId,
          outcome: 'SUCCESS',
          severity: 'INFO',
          messageCode: 'NOTE_UNHIDDEN',
          message: 'Note visible to readers again.',
          metadata: {
            title: updated.title,
            previousReason: note.hiddenReason,
            authorId: updated.authorId,
          },
          requestId: currentRequestId() ?? null,
        });

        const [author] = await tx
          .select({ trusted: users.trusted, approvedCount: users.approvedCount })
          .from(users)
          .where(eq(users.id, updated.authorId))
          .limit(1);
        return {
          note: updated,
          trusted: author?.trusted ?? false,
          approvedCount: author?.approvedCount ?? 0,
        };
      });
    } catch (error) {
      await this.recordRefusal(actor, noteId, 'note.unhidden', error);
      throw error;
    }

    await this.purge(result.note);
    await this.tellWriter(result.note, 'note.unhidden', null);
    return this.toResult(result);
  }

  /** Live SSE notice on the writer's channel. */
  private async tellWriter(
    note: NoteRow,
    type: NoteVisibilityEvent['type'],
    reason: string | null,
  ): Promise<void> {
    if (!this.events) return;
    const payload: NoteVisibilityEvent = {
      type,
      noteId: note.id,
      title: note.title,
      reason,
      at: new Date().toISOString(),
    };
    await this.events
      .publishToAuthor(note.authorId, {
        event: type === 'note.hidden' ? SSE_EVENTS.noteHidden : SSE_EVENTS.noteUnhidden,
        payload: { ...payload },
      })
      .catch(() => undefined);
  }

  private filters(query: ListModerationQuery, base: SQL[]): SQL[] {
    const conditions = [...base];
    if (query.category) conditions.push(eq(notes.category, query.category));
    if (query.authorId) conditions.push(eq(notes.authorId, query.authorId));
    if (query.q) {
      const pattern = `%${query.q}%`;
      const search = or(ilike(notes.title, pattern), ilike(users.name, pattern));
      if (search) conditions.push(search);
    }
    return conditions;
  }

  private async purge(note: NoteRow): Promise<void> {
    if (!this.cache) return;
    await this.cache.invalidate(note.id, note.authorId).catch(() => undefined);
  }

  private toResult(result: {
    note: NoteRow;
    trusted: boolean;
    approvedCount: number;
  }): ModerationResultDto {
    return {
      note: {
        id: result.note.id,
        status: result.note.status,
        hiddenAt: result.note.hiddenAt ? result.note.hiddenAt.toISOString() : null,
        hiddenReason: result.note.hiddenAt ? (result.note.hiddenReason ?? '') : null,
        updatedAt: result.note.updatedAt.toISOString(),
      },
      author: {
        id: result.note.authorId,
        trusted: result.trusted,
        approvedCount: result.approvedCount,
      },
    };
  }

  private async recordRefusal(
    actor: AuthenticatedUser,
    noteId: string,
    action: 'note.hidden' | 'note.unhidden',
    error: unknown,
  ): Promise<void> {
    if (!(error instanceof AppError) || error.code !== 'INVALID_TRANSITION') return;
    await this.audit
      .record({
        actor,
        action,
        outcome: 'FAILURE',
        severity: 'WARN',
        messageCode: 'INVALID_TRANSITION',
        message:
          action === 'note.hidden'
            ? 'Only a live note that is not already hidden can be hidden.'
            : 'Only a hidden note can be made visible again.',
        entityType: 'note',
        entityId: noteId,
      })
      .catch(() => undefined);
  }
}
