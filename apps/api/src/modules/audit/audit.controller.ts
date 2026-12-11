import { Controller, Get, Query } from '@nestjs/common';
import {
  listAuditPageQuerySchema,
  type AuditLogDto,
  type ListAuditPageQuery,
  type PagedResult,
} from '@emni/shared';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AuditService } from './audit.service';

@Controller('audit')
@Roles('ADMIN')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get('actions')
  actions(): { actions: readonly string[] } {
    return { actions: this.audit.actions() };
  }

  @Get()
  async list(
    @Query(new ZodValidationPipe(listAuditPageQuerySchema)) query: ListAuditPageQuery,
  ): Promise<PagedResult<AuditLogDto>> {
    const { rows, pageInfo } = await this.audit.list(query);
    return {
      items: rows.map((row) => ({
        id: row.log.id,
        actorId: row.log.actorId,
        actorName: row.actorName,
        actorRole: row.log.actorRole,
        action: row.log.action,
        entityType: row.log.entityType,
        entityId: row.log.entityId,
        outcome: row.log.outcome,
        severity: row.log.severity,
        messageCode: row.log.messageCode,
        message: row.log.message,
        metadata: row.log.metadata ?? null,
        requestId: row.log.requestId,
        createdAt: row.log.createdAt.toISOString(),
      })),
      pageInfo,
    };
  }
}
