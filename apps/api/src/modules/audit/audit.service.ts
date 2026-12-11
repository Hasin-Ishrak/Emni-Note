import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte, ilike, or, sql, type SQL } from 'drizzle-orm';
import {
  AUDIT_ACTIONS,
  buildPageNumberInfo,
  pageOffset,
  parseSort,
  type AuditOutcome,
  type AuditSeverity,
  type ListAuditPageQuery,
  type PageNumberInfo,
  type UserRole,
} from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { auditLogs, users } from '../../database/schema';
import { currentRequestId } from '../../common/request-context';

export interface AuditActor {
  id: string;
  role: UserRole;
}

export interface AuditInput {
  actor?: AuditActor | null;
  action: string;
  outcome: AuditOutcome;
  severity?: AuditSeverity;
  messageCode: string;
  message: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown> | null;
  requestId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}

export interface AuditExecutor {
  insert: DatabaseService['db']['insert'];
}

@Injectable()
export class AuditService {
  constructor(private readonly database: DatabaseService) {}

  async record(input: AuditInput): Promise<void> {
    await this.database.db.insert(auditLogs).values({
      actorId: input.actor?.id ?? null,
      actorRole: input.actor?.role ?? null,
      action: input.action,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      outcome: input.outcome,
      severity: input.severity ?? (input.outcome === 'FAILURE' ? 'WARN' : 'INFO'),
      messageCode: input.messageCode,
      message: input.message,
      metadata: input.metadata ?? null,
      requestId: input.requestId ?? currentRequestId() ?? null,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
    });
  }

  /** Fire-and-forget variant for jobs and infrastructure failures that must not break the main path. */
  recordSystem(input: Omit<AuditInput, 'actor'> & { actor?: never }): Promise<void> {
    return this.record({ ...input, actor: null }).catch(() => undefined);
  }

  async list(query: ListAuditPageQuery): Promise<{
    rows: { log: typeof auditLogs.$inferSelect; actorName: string | null }[];
    pageInfo: PageNumberInfo;
  }> {
    const conditions: SQL[] = [];
    if (query.action) conditions.push(eq(auditLogs.action, query.action));
    if (query.outcome) conditions.push(eq(auditLogs.outcome, query.outcome));
    if (query.severity) conditions.push(eq(auditLogs.severity, query.severity));
    if (query.actorId) conditions.push(eq(auditLogs.actorId, query.actorId));
    if (query.entityType) conditions.push(eq(auditLogs.entityType, query.entityType));
    if (query.days) {
      const since = new Date(Date.now() - query.days * 86_400_000);
      conditions.push(gte(auditLogs.createdAt, since));
    }
    if (query.q) {
      const pattern = `%${query.q}%`;
      const search = or(ilike(auditLogs.action, pattern), ilike(auditLogs.message, pattern));
      if (search) conditions.push(search);
    }
    const where = conditions.length ? and(...conditions) : undefined;
    const sort = parseSort(query.sort, ['createdAt'] as const, {
      field: 'createdAt',
      direction: 'desc',
    });
    const order = sort.direction === 'asc' ? asc : desc;

    const [rows, [count]] = await Promise.all([
      this.database.db
        .select({
          log: auditLogs,
          actorName: sql<string | null>`${users.name}`,
        })
        .from(auditLogs)
        .leftJoin(users, eq(users.id, auditLogs.actorId))
        .where(where)
        .orderBy(order(auditLogs.createdAt), order(auditLogs.id))
        .limit(query.perPage)
        .offset(pageOffset(query.page, query.perPage)),
      this.database.db.select({ value: sql<number>`count(*)::int` }).from(auditLogs).where(where),
    ]);

    return {
      rows,
      pageInfo: buildPageNumberInfo(query.page, query.perPage, Number(count?.value ?? 0)),
    };
  }

  actions(): readonly string[] {
    return AUDIT_ACTIONS;
  }
}
