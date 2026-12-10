import { Injectable } from '@nestjs/common';
import { and, desc, eq, ilike, lt, or, sql, type SQL } from 'drizzle-orm';
import {
  buildPageInfo,
  decodeCursor,
  encodeCursor,
  type ListUsersQuery,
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
import { toPublicUser } from '../auth/auth.mapper';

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
export class UsersService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListUsersQuery): Promise<{
    items: PublicUserDto[];
    pageInfo: ReturnType<typeof buildPageInfo>['pageInfo'];
  }> {
    const conditions: SQL[] = [];
    if (query.role) conditions.push(eq(users.role, query.role));
    if (query.q) {
      const pattern = `%${query.q}%`;
      const search = or(ilike(users.name, pattern), ilike(users.email, pattern));
      if (search) conditions.push(search);
    }
    if (query.cursor) {
      const cursor = parseCursor(query.cursor);
      const after = or(
        lt(users.createdAt, cursor.at),
        and(eq(users.createdAt, cursor.at), lt(users.id, cursor.id)),
      );
      if (after) conditions.push(after);
    }

    const rows = await this.database.db
      .select()
      .from(users)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(users.createdAt), desc(users.id))
      .limit(query.limit + 1);

    const { items, pageInfo } = paginate(rows, query.limit, (row) =>
      encodeCursor([row.createdAt, row.id]),
    );
    return { items: items.map(toPublicUser), pageInfo };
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
          message: `Role changed from ${target.role} to ${input.role}.`,
          metadata: { from: target.role, to: input.role, email: target.email },
          requestId: currentRequestId() ?? null,
        });

        return row;
      });

      return toPublicUser(updated);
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
