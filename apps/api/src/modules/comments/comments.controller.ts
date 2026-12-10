import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  createCommentSchema,
  idSchema,
  listCommentsQuerySchema,
  type CommentDto,
  type CreateCommentInput,
  type ListCommentsQuery,
  type PageInfo,
} from '@emni/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Notice } from '../../common/decorators/notice.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../../common/auth.types';
import { CommentsService } from './comments.service';

@Controller()
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Public()
  @Get('notes/:id/comments')
  list(
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Query(new ZodValidationPipe(listCommentsQuerySchema)) query: ListCommentsQuery,
  ): Promise<{ items: CommentDto[]; pageInfo: PageInfo }> {
    return this.comments.list(id, query);
  }

  @Post('notes/:id/comments')
  @Notice('COMMENT_ADDED')
  create(
    @CurrentUser() author: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(createCommentSchema)) body: CreateCommentInput,
  ): Promise<CommentDto> {
    return this.comments.create(author, id, body);
  }

  @Delete('comments/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Notice('COMMENT_DELETED')
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ): Promise<void> {
    await this.comments.remove(user, id);
  }
}
