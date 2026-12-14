import { Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import {
  USER_ROLE_LABELS,
  type ListUsersPageQuery,
  type PagedResult,
  type PublicUserDto,
  type UpdateRoleInput,
  type UserRole,
} from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { auditLogs, users } from '../../database/schema';
import { AppError } from '../../common/errors';
import { currentRequestId } from '../../common/request-context';
import type { AuditActor } from '../audit/audit.service';
import { AuditService } from '../audit/audit.service';
import { resolvePublicUser } from '../auth/auth.mapper';
import { TrustService } from '../trust/trust.service';
import { listUsersPage } from './users.query';

@Injectable()
export class UsersService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly trust: TrustService,
  ) {}

  /** `?page&perPage&sort&q&role&trusted&banned`. Sort fields: createdAt, name, email, role, bannedAt. */
  async list(query: ListUsersPageQuery): Promise<PagedResult<PublicUserDto>> {
    return listUsersPage(this.database.db, query);
  }

  async setTrust(actor: AuditActor, userId: string, trusted: boolean): Promise<PublicUserDto> {
    return resolvePublicUser(this.database.db, await this.trust.setTrusted(actor, userId, trusted));
  }

  async updateRole(
    actor: AuditActor,
    userId: string,
    input: UpdateRoleInput,
  ): Promise<PublicUserDto> {
    try {
      const updated = await this.database.db.transaction(async (tx) => {
        const [target] = await tx
          .select()
          .from(users)
          .where(eq(users.id, userId))
          .limit(1)
          .for('update');
        if (!target) throw new AppError('NOT_FOUND');
        if (target.id === actor.id) {
          throw new AppError('FORBIDDEN', 'You cannot change your own role');
        }

        if (target.role === 'ADMIN' && input.role !== 'ADMIN') {
          const [admins] = await tx
            .select({ value: sql<number>`count(*)::int` })
            .from(users)
            .where(eq(users.role, 'ADMIN'));
          if (Number(admins?.value ?? 0) <= 1) {
            throw new AppError('CONFLICT', 'The last admin cannot be demoted');
          }
        }

        const [row] = await tx
          .update(users)
          .set({ role: input.role, updatedAt: new Date() })
          .where(eq(users.id, userId))
          .returning();
        if (!row) throw new AppError('NOT_FOUND');

        await tx.insert(auditLogs).values({
          actorId: actor.id,
          actorRole: actor.role,
          action: 'user.role_changed',
          entityType: 'user',
          entityId: row.id,
          outcome: 'SUCCESS',
          severity: 'INFO',
          messageCode: 'user.role_changed',
          message: `Role changed from ${USER_ROLE_LABELS[target.role]} to ${USER_ROLE_LABELS[input.role]}.`,
          metadata: { from: target.role, to: input.role, email: target.email },
          requestId: currentRequestId() ?? null,
        });

        return row;
      });

      return await resolvePublicUser(this.database.db, updated);
    } catch (error) {
      await this.recordFailure(actor, userId, input.role, error);
      throw error;
    }
  }

  async remove(actor: AuditActor, userId: string): Promise<void> {
    try {
      await this.database.db.transaction(async (tx) => {
        const [target] = await tx
          .select()
          .from(users)
          .where(eq(users.id, userId))
          .limit(1)
          .for('update');
        if (!target) throw new AppError('NOT_FOUND');
        if (target.id === actor.id) {
          throw new AppError('FORBIDDEN', 'You cannot delete your own account');
        }

        if (target.role === 'ADMIN') {
          const [admins] = await tx
            .select({ value: sql<number>`count(*)::int` })
            .from(users)
            .where(eq(users.role, 'ADMIN'));
          if (Number(admins?.value ?? 0) <= 1) {
            throw new AppError('CONFLICT', 'The last admin cannot be deleted');
          }
        }

        const deleted = await tx
          .delete(users)
          .where(eq(users.id, userId))
          .returning({ id: users.id });
        if (deleted.length === 0) throw new AppError('NOT_FOUND');

        await tx.insert(auditLogs).values({
          actorId: actor.id,
          actorRole: actor.role,
          action: 'user.deleted',
          entityType: 'user',
          entityId: target.id,
          outcome: 'SUCCESS',
          severity: 'INFO',
          messageCode: 'user.deleted',
          message: 'User account deleted.',
          metadata: { email: target.email, role: target.role },
          requestId: currentRequestId() ?? null,
        });
      });
    } catch (error) {
      await this.recordFailure(actor, userId, undefined, error, 'user.deleted');
      throw error;
    }
  }

  private async recordFailure(
    actor: AuditActor,
    userId: string,
    role: UserRole | undefined,
    error: unknown,
    action = 'user.role_changed',
  ): Promise<void> {
    if (!(error instanceof AppError)) return;
    if (error.code !== 'FORBIDDEN' && error.code !== 'CONFLICT') return;

    await this.audit.record({
      actor,
      action,
      outcome: 'FAILURE',
      severity: 'WARN',
      messageCode: error.code,
      message: error.message,
      entityType: 'user',
      entityId: userId,
      metadata: role ? { to: role } : {},
    });
  }
}
