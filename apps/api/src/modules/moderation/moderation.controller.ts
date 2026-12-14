import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  MODERATION_ROLES,
  banUserSchema,
  hideNoteSchema,
  idSchema,
  listModerationQuerySchema,
  listModerationUsersQuerySchema,
  type BanUserInput,
  type HiddenNoteDto,
  type HideNoteInput,
  type ListModerationQuery,
  type ListModerationUsersQuery,
  type ModerationResultDto,
  type NoteSummaryDto,
  type PagedResult,
  type PublicUserDto,
  type ReviewClaimDto,
} from '@emni/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Notice } from '../../common/decorators/notice.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../../common/auth.types';
import { ModerationService } from './moderation.service';
import { BansService } from './bans.service';
import { ReviewClaimsService } from './review-claims.service';

@Controller('moderation')
@Roles(...MODERATION_ROLES)
export class ModerationController {
  constructor(
    private readonly moderation: ModerationService,
    private readonly bans: BansService,
    private readonly claims: ReviewClaimsService,
  ) {}

  /** People table: `?page&perPage&sort&q&role&banned`. Sort: createdAt, name, email, role, bannedAt. */
  @Get('users')
  users(
    @Query(new ZodValidationPipe(listModerationUsersQuerySchema)) query: ListModerationUsersQuery,
  ): Promise<PagedResult<PublicUserDto>> {
    return this.bans.listUsers(query);
  }

  /** Bans an account (message optional). Banning again updates the message. */
  @Post('users/:id/ban')
  @HttpCode(HttpStatus.OK)
  @Notice('USER_BANNED')
  ban(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(banUserSchema)) body: BanUserInput,
  ): Promise<PublicUserDto> {
    return this.bans.ban(actor, id, body);
  }

  @Post('users/:id/unban')
  @HttpCode(HttpStatus.OK)
  @Notice('USER_UNBANNED')
  unban(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ): Promise<PublicUserDto> {
    return this.bans.unban(actor, id);
  }

  /** Opens a pending note for review: the writer cannot change it while the claim holds. */
  @Post('notes/:id/claim')
  @HttpCode(HttpStatus.OK)
  claim(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ): Promise<ReviewClaimDto> {
    return this.claims.claim(actor, id);
  }

  /** Lets go of a claim (own claim, or any claim for admins). 204 even when there is none. */
  @Delete('notes/:id/claim')
  @HttpCode(HttpStatus.NO_CONTENT)
  async release(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ): Promise<void> {
    await this.claims.release(actor, id);
  }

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
