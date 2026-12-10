import { Controller, Delete, Param, Post } from '@nestjs/common';
import { idSchema } from '@emni/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../../common/auth.types';
import { LikesService, type LikeState } from './likes.service';

@Controller('notes/:id/likes')
export class LikesController {
  constructor(private readonly likes: LikesService) {}

  @Post()
  like(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ): Promise<LikeState> {
    return this.likes.like(user, id);
  }

  @Delete()
  unlike(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ): Promise<LikeState> {
    return this.likes.unlike(user, id);
  }
}
