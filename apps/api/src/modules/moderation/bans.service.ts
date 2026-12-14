import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { and, eq, isNotNull } from 'drizzle-orm';
import {
  SSE_EVENTS,
  type AccountStatusEvent,
  type BanUserInput,
  type ListModerationUsersQuery,
  type NoteReviewClaimEvent,
  type PagedResult,
  type PublicUserDto,
} from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { auditLogs, notes, users, type UserRow } from '../../database/schema';
import { AppError } from '../../common/errors';
import { LOGGER } from '../../common/logger';
import { currentRequestId } from '../../common/request-context';
import type { AuthenticatedUser } from '../../common/auth.types';
import { EventBusPort } from '../../common/ports';
import { AuditService } from '../audit/audit.service';
import { resolvePublicUser, toPublicUser } from '../auth/auth.mapper';
import { QueueService } from '../queue/queue.service';
import { listUsersPage } from '../users/users.query';
import { canBan, canUnban } from './ban.rules';

interface ReleasedClaim {
  id: string;
  authorId: string;
}

/**
 * Account bans. A banned account keeps reading; the global ban guard refuses every
 * write. Banning takes the person's waiting notes out of the waiting room, lets a send
 * that already started finish, and leaves notes waiting for review alone.
 */
@Injectable()
export class BansService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly queue: QueueService,
    private readonly events: EventBusPort,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  /** `GET /moderation/users`. Sort fields: createdAt, name, email, role, bannedAt. */
  listUsers(query: ListModerationUsersQuery): Promise<PagedResult<PublicUserDto>> {
    return listUsersPage(this.database.db, query);
  }

  /** Bans an account, or updates the message of an account that is already banned. */
  async ban(actor: AuthenticatedUser, userId: string, input: BanUserInput): Promise<PublicUserDto> {
    const message = input?.message ?? '';
    const now = new Date();
    let outcome: { row: UserRow; previous: UserRow; released: ReleasedClaim[] };

    try {
      outcome = await this.database.db.transaction(async (tx) => {
        const [target] = await tx.select().from(users).where(eq(users.id, userId)).limit(1).for('update');
        if (!target) throw new AppError('NOT_FOUND');
        if (!canBan(actor, target)) throw new AppError('BAN_NOT_ALLOWED');

        // Banning again only changes the message (and who left it); the ban time stays.
        const [row] = await tx
          .update(users)
          .set({ bannedAt: target.bannedAt ?? now, banReason: message, bannedBy: actor.id, updatedAt: now })
          .where(eq(users.id, userId))
          .returning();
        if (!row) throw new AppError('NOT_FOUND');

        // A banned moderator cannot finish a review: let go of their claims at once so
        // the writers are not locked out until the claims lapse.
        const released = await tx
          .update(notes)
          .set({ reviewStartedAt: null, reviewStartedBy: null })
          .where(and(eq(notes.reviewStartedBy, userId), isNotNull(notes.reviewStartedAt)))
          .returning({ id: notes.id, authorId: notes.authorId });

        return { row, previous: target, released };
      });
    } catch (error) {
      await this.recordRefusal(actor, userId, 'user.banned', error);
      throw error;
    }

    const repeated = outcome.previous.bannedAt !== null;
    let dequeued: string[] = [];
    try {
      dequeued = await this.queue.dequeueAllForAuthor(userId);
    } catch (error) {
      // The ban stands either way; the writer can no longer send, and the recovery cron
      // never restarts a chain whose notes are not waiting.
      this.logger.error(
        { event: 'moderation.ban.dequeue_failed', userId, err: error instanceof Error ? error.message : String(error) },
        'Account banned but its waiting notes could not be taken out of the waiting room',
      );
    }

    await this.audit
      .record({
        actor,
        action: 'user.banned',
        outcome: 'SUCCESS',
        severity: 'INFO',
        messageCode: 'USER_BANNED',
        message: repeated ? 'Ban message updated.' : 'Account banned. It can only read now.',
        entityType: 'user',
        entityId: userId,
        metadata: {
          message,
          email: outcome.row.email,
          role: outcome.row.role,
          repeated,
          ...(repeated ? { previousMessage: outcome.previous.banReason ?? '' } : {}),
          dequeuedNotes: dequeued.length,
          releasedClaims: outcome.released.length,
        },
      })
      .catch(() => undefined);

    await this.tellAccount(outcome.row);
    await this.tellClaimsReleased(outcome.released);

    return toPublicUser(outcome.row, actor.name);
  }

  /** Lifts a ban. Lifting a ban that is not there changes nothing. */
  async unban(actor: AuthenticatedUser, userId: string): Promise<PublicUserDto> {
    let outcome: { row: UserRow; previous: UserRow };
    try {
      outcome = await this.database.db.transaction(async (tx) => {
        const [target] = await tx.select().from(users).where(eq(users.id, userId)).limit(1).for('update');
        if (!target) throw new AppError('NOT_FOUND');
        if (!canUnban(actor, target)) throw new AppError('BAN_NOT_ALLOWED');
        if (!target.bannedAt) return { row: target, previous: target };

        const [row] = await tx
          .update(users)
          .set({ bannedAt: null, banReason: null, bannedBy: null, updatedAt: new Date() })
          .where(eq(users.id, userId))
          .returning();
        if (!row) throw new AppError('NOT_FOUND');

        await tx.insert(auditLogs).values({
          actorId: actor.id,
          actorRole: actor.role,
          action: 'user.unbanned',
          entityType: 'user',
          entityId: userId,
          outcome: 'SUCCESS',
          severity: 'INFO',
          messageCode: 'USER_UNBANNED',
          message: 'Ban lifted. The account can write again.',
          metadata: {
            message: target.banReason ?? '',
            email: target.email,
            role: target.role,
            bannedAt: target.bannedAt.toISOString(),
            bannedBy: target.bannedBy,
          },
          requestId: currentRequestId() ?? null,
        });
        return { row, previous: target };
      });
    } catch (error) {
      await this.recordRefusal(actor, userId, 'user.unbanned', error);
      throw error;
    }

    if (outcome.previous.bannedAt) await this.tellAccount(outcome.row);
    return resolvePublicUser(this.database.db, outcome.row);
  }

  /** SSE `account.status` on the person's own channel, so open tabs switch at once. */
  private async tellAccount(row: UserRow): Promise<void> {
    const payload: AccountStatusEvent = {
      userId: row.id,
      bannedAt: row.bannedAt ? row.bannedAt.toISOString() : null,
      banReason: row.bannedAt ? (row.banReason ?? '') : null,
      at: new Date().toISOString(),
    };
    await this.events
      .publishToAuthor(row.id, { event: SSE_EVENTS.accountStatus, payload: { ...payload } })
      .catch(() => undefined);
  }

  private async tellClaimsReleased(released: ReleasedClaim[]): Promise<void> {
    for (const note of released) {
      const payload: NoteReviewClaimEvent = { noteId: note.id, reviewStartedAt: null };
      await this.events
        .publishToAuthor(note.authorId, { event: SSE_EVENTS.noteReviewClaim, payload: { ...payload } })
        .catch(() => undefined);
    }
  }

  private async recordRefusal(
    actor: AuthenticatedUser,
    userId: string,
    action: 'user.banned' | 'user.unbanned',
    error: unknown,
  ): Promise<void> {
    if (!(error instanceof AppError) || error.code !== 'BAN_NOT_ALLOWED') return;
    await this.audit
      .record({
        actor,
        action,
        outcome: 'FAILURE',
        severity: 'WARN',
        messageCode: 'BAN_NOT_ALLOWED',
        message: 'A ban was refused: own account, or a role the actor may not ban.',
        entityType: 'user',
        entityId: userId,
      })
      .catch(() => undefined);
  }
}
