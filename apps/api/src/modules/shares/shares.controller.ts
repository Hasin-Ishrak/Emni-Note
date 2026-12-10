import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { idSchema, shareNoteSchema, type ShareNoteInput } from '@emni/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Notice } from '../../common/decorators/notice.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../../common/auth.types';
import { SharesService, type ShareResult } from './shares.service';

@Controller('notes/:id/shares')
export class SharesController {
  constructor(private readonly shares: SharesService) {}

  @Public()
  @Post()
  @Notice('SHARE_RECORDED')
  create(
    @CurrentUser() viewer: AuthenticatedUser | undefined,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(shareNoteSchema)) body: ShareNoteInput,
  ): Promise<ShareResult> {
    return this.shares.create(viewer, id, body);
  }

  @Public()
  @Get('count')
  count(@Param('id', new ZodValidationPipe(idSchema)) id: string): Promise<{ count: number }> {
    return this.shares.count(id);
  }
}
