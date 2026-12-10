import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  idParamSchema,
  reorderQueueSchema,
  type ReorderQueueInput,
} from '@emni/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Notice } from '../../common/decorators/notice.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthGuard } from '../../common/guards/auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../../common/auth.types';
import { QueueService } from './queue.service';
import type { QueueView } from './queue-snapshot';

@Controller()
@UseGuards(AuthGuard, RolesGuard)
@Roles('AUTHOR')
export class QueueController {
  constructor(private readonly queue: QueueService) {}

  @Get('queue')
  getQueue(@CurrentUser() user: AuthenticatedUser): Promise<QueueView> {
    return this.queue.getQueue(user.id);
  }

  @Post('notes/:id/queue')
  @HttpCode(200)
  @Notice('NOTE_QUEUED')
  addToQueue(
    @Param(new ZodValidationPipe(idParamSchema)) params: { id: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.queue.addToQueue(params.id, user);
  }

  @Delete('notes/:id/queue')
  @Notice('NOTE_DEQUEUED')
  removeFromQueue(
    @Param(new ZodValidationPipe(idParamSchema)) params: { id: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.queue.removeFromQueue(params.id, user);
  }

  @Patch('queue/reorder')
  @Notice('QUEUE_REORDERED')
  reorder(
    @Body(new ZodValidationPipe(reorderQueueSchema)) body: ReorderQueueInput,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.queue.reorder(body.noteIds, user);
  }

  @Post('queue/post-all')
  @HttpCode(202)
  @Notice('QUEUE_POSTED')
  postAll(@CurrentUser() user: AuthenticatedUser) {
    return this.queue.postAll(user);
  }
}
