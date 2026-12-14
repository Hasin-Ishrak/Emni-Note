import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  WRITER_ROLES,
  idParamSchema,
  idSchema,
  listQueueQuerySchema,
  moveQueueItemSchema,
  reorderQueueSchema,
  type ListQueueQuery,
  type MoveQueueItemInput,
  type PagedResult,
  type PostAllResultDto,
  type QueueBatchDto,
  type QueueMoveResultDto,
  type QueueRowDto,
  type QueueSnapshotDto,
  type ReorderQueueInput,
} from '@emni/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Notice } from '../../common/decorators/notice.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../../common/auth.types';
import { QueueService } from './queue.service';

@Controller()
@Roles(...WRITER_ROLES)
export class QueueController {
  constructor(private readonly queue: QueueService) {}

  /** Page based queue table, in queue order. */
  @Get('queue')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listQueueQuerySchema)) query: ListQueueQuery,
  ): Promise<PagedResult<QueueRowDto>> {
    return this.queue.listQueue(user.id, query);
  }

  /** Same payload as the SSE snapshot event. */
  @Get('queue/snapshot')
  snapshot(@CurrentUser() user: AuthenticatedUser): Promise<QueueSnapshotDto> {
    return this.queue.getSnapshot(user.id);
  }

  /** The running or most recent Post all batch; `data` is null when there never was one. */
  @Get('queue/batch')
  async batch(@CurrentUser() user: AuthenticatedUser): Promise<{ batch: QueueBatchDto | null }> {
    return { batch: await this.queue.getBatch(user.id) };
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

  /**
   * Posts one note straight from the editor: no waiting room step. It goes through the
   * same publish worker (images are verified and moved), then live or to review.
   */
  @Post('notes/:id/post')
  @HttpCode(202)
  @Notice('NOTE_POSTED')
  post(
    @Param(new ZodValidationPipe(idParamSchema)) params: { id: string },
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PostAllResultDto> {
    return this.queue.postNote(params.id, user);
  }

  /** Sends a failed note again (Retry action). */
  @Post('notes/:id/retry')
  @HttpCode(202)
  @Notice('NOTE_RETRIED')
  retry(
    @Param(new ZodValidationPipe(idParamSchema)) params: { id: string },
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PostAllResultDto> {
    return this.queue.retryNote(params.id, user);
  }

  @Patch('queue/:noteId/position')
  @Notice('QUEUE_MOVED')
  move(
    @Param('noteId', new ZodValidationPipe(idSchema)) noteId: string,
    @Body(new ZodValidationPipe(moveQueueItemSchema)) body: MoveQueueItemInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<QueueMoveResultDto> {
    return this.queue.move(noteId, body, user);
  }

  /** @deprecated Use PATCH /queue/:noteId/position. */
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
  postAll(@CurrentUser() user: AuthenticatedUser): Promise<PostAllResultDto> {
    return this.queue.postAll(user);
  }
}
