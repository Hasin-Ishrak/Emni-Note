import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  WRITER_ROLES,
  idSchema,
  registerAttachmentSchema,
  type AttachmentDto,
  type MediaSignatureDto,
  type RegisterAttachmentInput,
} from '@emni/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Notice } from '../../common/decorators/notice.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../../common/auth.types';
import { AttachmentsService } from './attachments.service';

@Controller()
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Post('media/sign')
  @Roles(...WRITER_ROLES)
  @HttpCode(HttpStatus.OK)
  sign(): MediaSignatureDto {
    return this.attachments.sign();
  }

  @Get('notes/:id/attachments')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ): Promise<AttachmentDto[]> {
    return this.attachments.list(user, id);
  }

  @Post('notes/:id/attachments')
  @Roles(...WRITER_ROLES)
  @Notice('ATTACHMENT_ADDED')
  register(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(registerAttachmentSchema)) body: RegisterAttachmentInput,
  ): Promise<AttachmentDto> {
    return this.attachments.register(user, id, body);
  }

  @Delete('notes/:id/attachments/:attachmentId')
  @Roles(...WRITER_ROLES)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Notice('ATTACHMENT_REMOVED')
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Param('attachmentId', new ZodValidationPipe(idSchema)) attachmentId: string,
  ): Promise<void> {
    await this.attachments.remove(user, id, attachmentId);
  }
}
