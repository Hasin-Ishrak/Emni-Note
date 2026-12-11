import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  MODERATION_ROLES,
  hideNoteSchema,
  idSchema,
  listModerationQuerySchema,
  type HiddenNoteDto,
  type HideNoteInput,
  type ListModerationQuery,
  type ModerationResultDto,
  type NoteSummaryDto,
  type PagedResult,
} from '@emni/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Notice } from '../../common/decorators/notice.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../../common/auth.types';
import { ModerationService } from './moderation.service';

@Controller('moderation')
@Roles(...MODERATION_ROLES)
export class ModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @Get('pending')
  pending(
    @Query(new ZodValidationPipe(listModerationQuerySchema)) query: ListModerationQuery,
  ): Promise<PagedResult<NoteSummaryDto>> {
    return this.moderation.listPending(query);
  }

  @Get('hidden')
  hidden(
    @Query(new ZodValidationPipe(listModerationQuerySchema)) query: ListModerationQuery,
  ): Promise<PagedResult<HiddenNoteDto>> {
    return this.moderation.listHidden(query);
  }

  @Post('notes/:id/hide')
  @HttpCode(HttpStatus.OK)
  @Notice('NOTE_HIDDEN')
  hide(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(hideNoteSchema)) body: HideNoteInput,
  ): Promise<ModerationResultDto> {
    return this.moderation.hide(actor, id, body);
  }

  @Post('notes/:id/unhide')
  @HttpCode(HttpStatus.OK)
  @Notice('NOTE_UNHIDDEN')
  unhide(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ): Promise<ModerationResultDto> {
    return this.moderation.unhide(actor, id);
  }
}
