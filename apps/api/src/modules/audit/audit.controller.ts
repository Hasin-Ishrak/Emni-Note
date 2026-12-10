import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { listAuditQuerySchema, type ListAuditQuery } from '@emni/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthGuard } from '../../common/guards/auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../../common/auth.types';
import { AuditService } from './audit.service';

@Controller('audit')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ADMIN')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get('actions')
  actions(): { actions: readonly string[] } {
    return { actions: this.audit.actions() };
  }

  @Get()
  async list(
    @Query(new ZodValidationPipe(listAuditQuerySchema)) query: ListAuditQuery,
    @CurrentUser() _user: AuthenticatedUser,
  ) {
    const rows = await this.audit.list(query);
    const visible = rows.slice(0, query.limit);
    const last = visible.at(-1);
    const nextCursor =
      rows.length > query.limit && last
        ? `${last.log.createdAt.toISOString()}|${last.log.id}`
        : null;

    return {
      items: visible.map((row) => ({
        ...row.log,
        createdAt: row.log.createdAt.toISOString(),
        actorName: row.actorName,
      })),
      pageInfo: { nextCursor, prevCursor: null, hasNext: Boolean(nextCursor), limit: query.limit },
    };
  }
}
