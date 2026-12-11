import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import {
  idSchema,
  listUsersPageQuerySchema,
  updateRoleSchema,
  updateTrustSchema,
  type ListUsersPageQuery,
  type PagedResult,
  type PublicUserDto,
  type UpdateRoleInput,
  type UpdateTrustInput,
} from '@emni/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Notice } from '../../common/decorators/notice.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../../common/auth.types';
import { UsersService } from './users.service';

@Controller('users')
@Roles('ADMIN')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(listUsersPageQuerySchema)) query: ListUsersPageQuery,
  ): Promise<PagedResult<PublicUserDto>> {
    return this.users.list(query);
  }

  @Patch(':id/role')
  @Notice('ROLE_UPDATED')
  updateRole(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateRoleSchema)) body: UpdateRoleInput,
  ): Promise<PublicUserDto> {
    return this.users.updateRole(actor, id, body);
  }

  @Patch(':id/trust')
  @Notice('TRUST_UPDATED')
  updateTrust(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateTrustSchema)) body: UpdateTrustInput,
  ): Promise<PublicUserDto> {
    return this.users.setTrust(actor, id, body.trusted);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ): Promise<void> {
    await this.users.remove(actor, id);
  }
}
