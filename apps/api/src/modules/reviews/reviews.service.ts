import { Injectable, Optional } from '@nestjs/common';
import { and, asc, eq, gt, or, type SQL } from 'drizzle-orm';
import {
  SSE_EVENTS,
  buildPageInfo,
  canModerate,
  type NoteReviewClaimEvent,
  decodeCursor,
  encodeCursor,
  type ListCommentsQuery,
  type ListNotesQuery,
  type NoteStatus,
  type NoteSummaryDto,
  type PageInfo,
  type ReviewDto,
  type ReviewNoteInput,
} from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import {
  auditLogs,
  notes,
  reviews,
  users,
  type NoteRow,
  type ReviewRow,
} from '../../database/schema';
import { AppError } from '../../common/errors';
import { currentRequestId } from '../../common/request-context';
import type { AuthenticatedUser } from '../../common/auth.types';
import { EventBusPort, NoteCachePort } from '../../common/ports';
import { AuditService } from '../audit/audit.service';
import { noteAuthorColumns, noteCountColumns, toNoteSummary } from '../notes/notes.mapper';
import { toReviewDto } from './reviews.mapper';
import { TrustService } from '../trust/trust.service';

export interface ReviewResult {
  review: ReviewDto;
  note: {
    id: string;
    status: NoteStatus;
    publishedAt: string | null;
    updatedAt: string;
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
export class ReviewsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly trust: TrustService,
    @Optional() private readonly cache?: NoteCachePort,
    @Optional() private readonly events?: EventBusPort,
  ) {}

  async listPending(
    query: ListNotesQuery,
  ): Promise<{ items: NoteSummaryDto[]; pageInfo: PageInfo }> {
    const conditions: SQL[] = [eq(notes.status, 'PENDING_REVIEW')];
    if (query.cursor) {
      const cursor = parseCursor(query.cursor);
      const after = or(
        gt(notes.updatedAt, cursor.at),
        and(eq(notes.updatedAt, cursor.at), gt(notes.id, cursor.id)),
      );
      if (after) conditions.push(after);
    }

    const rows = await this.database.db
      .select({ note: notes, ...noteAuthorColumns, ...noteCountColumns })
      .from(notes)
      .innerJoin(users, eq(users.id, notes.authorId))
      .where(and(...conditions))
      .orderBy(asc(notes.updatedAt), asc(notes.id))
      .limit(query.limit + 1);

    const { items, pageInfo } = paginate(rows, query.limit, (row) =>
      encodeCursor([row.note.updatedAt, row.note.id]),
    );
    return { items: items.map(toNoteSummary), pageInfo };
  }

  async review(
    admin: AuthenticatedUser,
    noteId: string,
    input: ReviewNoteInput,
  ): Promise<ReviewResult> {
    const now = new Date();
    let outcome: {
      review: ReviewRow;
      note: NoteRow;
      authorName: string;
      hadClaim: boolean;
    };

    try {
      outcome = await this.database.db.transaction(async (tx) => {
        const [found] = await tx
          .select({ note: notes, authorName: users.name })
          .from(notes)
          .innerJoin(users, eq(users.id, notes.authorId))
          .where(eq(notes.id, noteId))
          .limit(1)
          .for('update');

        if (!found) throw new AppError('NOT_FOUND');
        if (found.note.status !== 'PENDING_REVIEW') throw new AppError('INVALID_TRANSITION');

        const [review] = await tx
          .insert(reviews)
          .values({
            noteId,
            adminId: admin.id,
            decision: input.decision,
            message: input.message ?? '',
          })
          .returning();
        if (!review) throw new AppError('INTERNAL');

        const approved = input.decision === 'APPROVED';
        const [updated] = await tx
          .update(notes)
          .set(
            // A decision ends the review claim, if one was open.
            approved
              ? {
                  status: 'PUBLISHED',
                  publishedAt: now,
                  updatedAt: now,
                  queuePosition: null,
                  reviewStartedAt: null,
                  reviewStartedBy: null,
                }
              : { status: 'REJECTED', updatedAt: now, reviewStartedAt: null, reviewStartedBy: null },
          )
          .where(eq(notes.id, noteId))
          .returning();
        if (!updated) throw new AppError('INTERNAL');

        await tx.insert(auditLogs).values({
          actorId: admin.id,
          actorRole: admin.role,
          action: 'note.reviewed',
          entityType: 'note',
          entityId: noteId,
          outcome: 'SUCCESS',
          severity: 'INFO',
          messageCode: approved ? 'NOTE_APPROVED' : 'NOTE_DECLINED',
          message: approved ? 'Note approved and published.' : 'Note sent back to its writer.',
          metadata: { decision: input.decision, message: input.message, title: updated.title },
          requestId: currentRequestId() ?? null,
        });

        // Approvals build trust; a decline resets it. Same transaction as the review.
        if (approved) {
          await this.trust.recordApproval(tx, updated.authorId, noteId);
        } else {
          await this.trust.recordStrike(tx, updated.authorId, admin, 'declined', noteId);
        }

        return {
          review,
          note: updated,
          authorName: found.authorName,
          hadClaim: found.note.reviewStartedAt !== null,
        };
      });
    } catch (error) {
      if (error instanceof AppError && error.code === 'INVALID_TRANSITION') {
        await this.audit.record({
          actor: admin,
          action: 'note.reviewed',
          outcome: 'FAILURE',
          severity: 'WARN',
          messageCode: 'INVALID_TRANSITION',
          message: 'Note is not awaiting review.',
          entityType: 'note',
          entityId: noteId,
          metadata: { decision: input.decision },
        });
      }
      throw error;
    }

    if (this.cache) {
      await this.cache.invalidate(noteId, outcome.note.authorId).catch(() => undefined);
    }

    if (this.events) {
      await this.events
        .publishToAuthor(outcome.note.authorId, {
          event: 'note.reviewed',
          payload: {
            noteId,
            title: outcome.note.title,
            decision: input.decision,
            message: input.message ?? '',
            at: now.toISOString(),
          },
        })
        .catch(() => undefined);
      if (outcome.hadClaim) {
        const released: NoteReviewClaimEvent = { noteId, reviewStartedAt: null };
        await this.events
          .publishToAuthor(outcome.note.authorId, { event: SSE_EVENTS.noteReviewClaim, payload: { ...released } })
          .catch(() => undefined);
      }
    }

    return {
      review: toReviewDto({ review: outcome.review, adminName: admin.name }),
      note: {
        id: outcome.note.id,
        status: outcome.note.status,
        publishedAt: outcome.note.publishedAt ? outcome.note.publishedAt.toISOString() : null,
        updatedAt: outcome.note.updatedAt.toISOString(),
      },
    };
  }

  async listForNote(
    noteId: string,
    viewer: AuthenticatedUser | undefined,
    query: ListCommentsQuery,
  ): Promise<{ items: ReviewDto[]; pageInfo: PageInfo }> {
    const [note] = await this.database.db
      .select({ id: notes.id, status: notes.status, authorId: notes.authorId })
      .from(notes)
      .where(eq(notes.id, noteId))
      .limit(1);
    if (!note) throw new AppError('NOT_FOUND');

    const canView = canModerate(viewer?.role) || viewer?.id === note.authorId;
    if (!canView) throw new AppError('NOT_FOUND');

    const conditions: SQL[] = [eq(reviews.noteId, noteId)];
    if (query.cursor) {
      const cursor = parseCursor(query.cursor);
      const after = or(
        gt(reviews.createdAt, cursor.at),
        and(eq(reviews.createdAt, cursor.at), gt(reviews.id, cursor.id)),
      );
      if (after) conditions.push(after);
    }

    const rows = await this.database.db
      .select({ review: reviews, adminName: users.name })
      .from(reviews)
      .leftJoin(users, eq(users.id, reviews.adminId))
      .where(and(...conditions))
      .orderBy(asc(reviews.createdAt), asc(reviews.id))
      .limit(query.limit + 1);

    const { items, pageInfo } = paginate(rows, query.limit, (row) =>
      encodeCursor([row.review.createdAt, row.review.id]),
    );
    return { items: items.map(toReviewDto), pageInfo };
  }
}
