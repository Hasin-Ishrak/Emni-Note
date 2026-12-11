import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import {
  MODERATION_ROLES,
  idSchema,
  listCommentsQuerySchema,
  listNotesQuerySchema,
  reviewNoteSchema,
  type ListCommentsQuery,
  type ListNotesQuery,
  type NoteSummaryDto,
  type PageInfo,
  type ReviewDto,
  type ReviewNoteInput,
} from '@emni/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Notice } from '../../common/decorators/notice.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../../common/auth.types';
import { ReviewsService, type ReviewResult } from './reviews.service';
import { ReviewNoticeGuard } from './review-notice.guard';

@Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  /** @deprecated Cursor list kept for older clients. Use `GET /moderation/pending`. */
  @Get('reviews/pending')
  @Roles(...MODERATION_ROLES)
  listPending(
    @Query(new ZodValidationPipe(listNotesQuerySchema)) query: ListNotesQuery,
  ): Promise<{ items: NoteSummaryDto[]; pageInfo: PageInfo }> {
    return this.reviews.listPending(query);
  }

  @Get('notes/:id/reviews')
  listForNote(
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @CurrentUser() viewer: AuthenticatedUser | undefined,
    @Query(new ZodValidationPipe(listCommentsQuerySchema)) query: ListCommentsQuery,
  ): Promise<{ items: ReviewDto[]; pageInfo: PageInfo }> {
    return this.reviews.listForNote(id, viewer, query);
  }

  @Post('notes/:id/review')
  @Roles(...MODERATION_ROLES)
  @UseGuards(ReviewNoticeGuard)
  @Notice('NOTE_APPROVED')
  review(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(reviewNoteSchema)) body: ReviewNoteInput,
  ): Promise<ReviewResult> {
    return this.reviews.review(admin, id, body);
  }
}
