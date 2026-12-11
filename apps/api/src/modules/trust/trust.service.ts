import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.module';
import { auditLogs, users, type UserRow } from '../../database/schema';
import { AppError } from '../../common/errors';
import { currentRequestId } from '../../common/request-context';
import type { AuditActor } from '../audit/audit.service';
import { afterApproval, afterStrike, resolveTrustThreshold, type TrustChange } from './trust.rules';

export type Tx = Parameters<Parameters<DatabaseService['db']['transaction']>[0]>[0];

export type StrikeReason = 'declined' | 'hidden';

/**
 * Keeps `users.trusted` and `users.approved_count` in step with review outcomes.
 * Every method that takes a transaction runs inside the caller's transaction, so the
 * trust change commits or rolls back together with the review or hide.
 */
@Injectable()
export class TrustService {
  readonly threshold: number;

  constructor(
    private readonly database: DatabaseService,
    config: ConfigService,
  ) {
    this.threshold = resolveTrustThreshold(config.get<unknown>('TRUST_THRESHOLD'));
  }

  /** Counts an approval. Grants trust (audited with the system as actor) at the threshold. */
  async recordApproval(tx: Tx, authorId: string, noteId: string): Promise<TrustChange | null> {
    const author = await this.lockUser(tx, authorId);
    if (!author) return null;

    const change = afterApproval(author, this.threshold);
    await tx
      .update(users)
      .set({ trusted: change.trusted, approvedCount: change.approvedCount, updatedAt: new Date() })
      .where(eq(users.id, authorId));

    if (change.becameTrusted) {
      await tx.insert(auditLogs).values({
        actorId: null,
        actorRole: null,
        action: 'user.trusted',
        entityType: 'user',
        entityId: authorId,
        outcome: 'SUCCESS',
        severity: 'INFO',
        messageCode: 'user.trusted',
        message: `Now trusted after ${change.approvedCount} approved notes. New notes go live without review.`,
        metadata: {
          approvedCount: change.approvedCount,
          threshold: this.threshold,
          noteId,
          email: author.email,
          automatic: true,
        },
        requestId: currentRequestId() ?? null,
      });
    }
    return change;
  }

  /** A decline or hide. Trust and the approval count start over. */
  async recordStrike(
    tx: Tx,
    authorId: string,
    actor: AuditActor,
    reason: StrikeReason,
    noteId: string,
  ): Promise<TrustChange | null> {
    const author = await this.lockUser(tx, authorId);
    if (!author) return null;

    const change = afterStrike(author);
    if (!change.lostTrust) return change;

    await tx
      .update(users)
      .set({ trusted: false, approvedCount: 0, updatedAt: new Date() })
      .where(eq(users.id, authorId));

    await tx.insert(auditLogs).values({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'user.untrusted',
      entityType: 'user',
      entityId: authorId,
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'user.untrusted',
      message:
        reason === 'hidden'
          ? 'Trust reset because one of their notes was hidden.'
          : 'Trust reset because one of their notes was sent back.',
      metadata: {
        reason,
        noteId,
        wasTrusted: author.trusted,
        previousApprovedCount: author.approvedCount,
        email: author.email,
      },
      requestId: currentRequestId() ?? null,
    });
    return change;
  }

  /** Admin override from `PATCH /users/:id/trust`. Turning trust off also resets progress. */
  async setTrusted(actor: AuditActor, userId: string, trusted: boolean): Promise<UserRow> {
    return this.database.db.transaction(async (tx) => {
      const target = await this.lockUser(tx, userId);
      if (!target) throw new AppError('NOT_FOUND');

      const [row] = await tx
        .update(users)
        .set({
          trusted,
          ...(trusted ? {} : { approvedCount: 0 }),
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId))
        .returning();
      if (!row) throw new AppError('NOT_FOUND');

      await tx.insert(auditLogs).values({
        actorId: actor.id,
        actorRole: actor.role,
        action: trusted ? 'user.trusted' : 'user.untrusted',
        entityType: 'user',
        entityId: userId,
        outcome: 'SUCCESS',
        severity: 'INFO',
        messageCode: trusted ? 'user.trusted' : 'user.untrusted',
        message: trusted
          ? 'Marked as trusted by an admin. New notes go live without review.'
          : 'Trust removed by an admin. New notes go to review.',
        metadata: {
          manual: true,
          from: target.trusted,
          to: trusted,
          approvedCount: row.approvedCount,
          email: target.email,
        },
        requestId: currentRequestId() ?? null,
      });

      return row;
    });
  }

  private async lockUser(tx: Tx, userId: string): Promise<UserRow | null> {
    const [row] = await tx.select().from(users).where(eq(users.id, userId)).limit(1).for('update');
    return row ?? null;
  }
}
