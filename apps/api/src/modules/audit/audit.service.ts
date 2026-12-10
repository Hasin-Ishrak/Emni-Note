import { Injectable } from '@nestjs/common';
import { and, desc, eq, gte, lt, or, sql, type SQL } from 'drizzle-orm';
import { AUDIT_ACTIONS, type AuditOutcome, type AuditSeverity, type UserRole } from '@emni/shared';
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

  async list(query: {
    limit: number;
    cursor?: string;
    action?: string;
    outcome?: 'SUCCESS' | 'FAILURE';
    severity?: 'INFO' | 'WARN' | 'ERROR';
    actorId?: string;
    entityType?: string;
    days?: number;
  }) {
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
    if (query.cursor) {
      const [createdAt, id] = query.cursor.split('|');
      if (createdAt && id) {
        const date = new Date(createdAt);
        const cursorCondition = or(
          lt(auditLogs.createdAt, date),
          and(eq(auditLogs.createdAt, date), lt(auditLogs.id, id)),
        );
        if (cursorCondition) conditions.push(cursorCondition);
      }
    }

    const rows = await this.database.db
      .select({
        log: auditLogs,
        actorName: sql<string | null>`${users.name}`,
      })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorId))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(query.limit + 1);

    return rows;
  }

  actions(): readonly string[] {
    return AUDIT_ACTIONS;
  }
}
