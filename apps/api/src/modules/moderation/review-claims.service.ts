import { Injectable } from '@nestjs/common';
import { and, eq, isNotNull, sql, type SQL } from 'drizzle-orm';
import { SSE_EVENTS, type NoteReviewClaimEvent, type ReviewClaimDto } from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { notes } from '../../database/schema';
import { AppError } from '../../common/errors';
import type { AuthenticatedUser } from '../../common/auth.types';
import { EventBusPort } from '../../common/ports';
import { AuditService } from '../audit/audit.service';
import { claimExpiresAt } from '../notes/notes.rules';

/**
 * Review claims: a moderator opening a pending note locks it for its writer for
 * REVIEW_CLAIM_TTL_MS (or until released, decided, or hidden), so the text cannot change
 * under the moderator's eyes. The writer's edit is one conditional UPDATE that checks the
 * claim, so a claim and an edit landing together never both win.
 */
@Injectable()
export class ReviewClaimsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly events: EventBusPort,
  ) {}

  /** Claims (or refreshes the claim on) a note waiting for review. */
  async claim(actor: AuthenticatedUser, noteId: string): Promise<ReviewClaimDto> {
    const [claimed] = await this.database.db
      .update(notes)
      // Database clock, the same clock the edit check reads.
      .set({ reviewStartedAt: sql`now()`, reviewStartedBy: actor.id })
      .where(and(eq(notes.id, noteId), eq(notes.status, 'PENDING_REVIEW')))
      .returning({
        id: notes.id,
        authorId: notes.authorId,
        title: notes.title,
        reviewStartedAt: notes.reviewStartedAt,
      });

    if (!claimed || !claimed.reviewStartedAt) {
      const [exists] = await this.database.db
        .select({ status: notes.status })
        .from(notes)
        .where(eq(notes.id, noteId))
        .limit(1);
      if (!exists) throw new AppError('NOT_FOUND');
      await this.audit
        .record({
          actor,
          action: 'note.review_claimed',
          outcome: 'FAILURE',
          severity: 'WARN',
          messageCode: 'INVALID_TRANSITION',
          message: 'Only a note waiting for review can be opened for review.',
          entityType: 'note',
          entityId: noteId,
          metadata: { status: exists.status },
        })
        .catch(() => undefined);
      throw new AppError('INVALID_TRANSITION');
    }

    const reviewStartedAt = claimed.reviewStartedAt.toISOString();
    await this.audit
      .record({
        actor,
        action: 'note.review_claimed',
        outcome: 'SUCCESS',
        severity: 'INFO',
        messageCode: 'note.review_claimed',
        message: 'A moderator opened the note for review. The writer cannot change it meanwhile.',
        entityType: 'note',
        entityId: noteId,
        metadata: { title: claimed.title, authorId: claimed.authorId },
      })
      .catch(() => undefined);
    await this.tellWriter(claimed.authorId, { noteId, reviewStartedAt });

    return {
      noteId,
      reviewStartedAt,
      expiresAt: claimExpiresAt(claimed.reviewStartedAt).toISOString(),
    };
  }

  /**
   * Lets go of a claim. Only the moderator who holds it, or an admin, releases it; when
   * there is nothing to release this quietly does nothing.
   */
  async release(actor: AuthenticatedUser, noteId: string): Promise<void> {
    const [note] = await this.database.db
      .select({ id: notes.id })
      .from(notes)
      .where(eq(notes.id, noteId))
      .limit(1);
    if (!note) throw new AppError('NOT_FOUND');

    const conditions: SQL[] = [eq(notes.id, noteId), isNotNull(notes.reviewStartedAt)];
    if (actor.role !== 'ADMIN') conditions.push(eq(notes.reviewStartedBy, actor.id));
    const released = await this.database.db
      .update(notes)
      .set({ reviewStartedAt: null, reviewStartedBy: null })
      .where(and(...conditions))
      .returning({ id: notes.id, authorId: notes.authorId, title: notes.title });
    const row = released[0];
    if (!row) return;

    await this.audit
      .record({
        actor,
        action: 'note.review_released',
        outcome: 'SUCCESS',
        severity: 'INFO',
        messageCode: 'note.review_released',
        message: 'The moderator let go of the note. The writer can change it again.',
        entityType: 'note',
        entityId: noteId,
        metadata: { title: row.title, authorId: row.authorId },
      })
      .catch(() => undefined);
    await this.tellWriter(row.authorId, { noteId, reviewStartedAt: null });
  }

  /** SSE `note.review_claim` on the writer's channel. */
  private async tellWriter(authorId: string, payload: NoteReviewClaimEvent): Promise<void> {
    await this.events
      .publishToAuthor(authorId, { event: SSE_EVENTS.noteReviewClaim, payload: { ...payload } })
      .catch(() => undefined);
  }
}
