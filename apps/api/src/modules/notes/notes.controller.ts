import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  WRITER_ROLES,
  createNoteSchema,
  idSchema,
  listMyNotesQuerySchema,
  listNotesQuerySchema,
  listPublicNotesQuerySchema,
  updateNoteSchema,
  type CreateNoteInput,
  type ListMyNotesQuery,
  type ListNotesQuery,
  type MyNoteCountsDto,
  type PagedResult,
  type PublishRunDto,
  type ListPublicNotesQuery,
  type NoteDto,
  type NoteSummaryDto,
  type PageInfo,
  type UpdateNoteInput,
} from '@emni/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Notice } from '../../common/decorators/notice.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../../common/auth.types';
import { NotesService, type PublicNoteDto } from './notes.service';

@Controller('notes')
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Post()
  @Roles(...WRITER_ROLES)
  @Notice('NOTE_CREATED')
  create(
    @CurrentUser() author: AuthenticatedUser,
    @Body(new ZodValidationPipe(createNoteSchema)) body: CreateNoteInput,
  ): Promise<NoteDto> {
    return this.notes.create(author, body);
  }

  @Get()
  list(
    @CurrentUser() author: AuthenticatedUser,
    @Query(new ZodValidationPipe(listNotesQuerySchema)) query: ListNotesQuery,
  ): Promise<{ items: NoteSummaryDto[]; pageInfo: PageInfo }> {
    return this.notes.listMine(author, query);
  }

  /** "My posts" log: `?page&perPage&sort&q&status&category&hidden`. */
  @Get('mine')
  listMinePaged(
    @CurrentUser() author: AuthenticatedUser,
    @Query(new ZodValidationPipe(listMyNotesQuerySchema)) query: ListMyNotesQuery,
  ): Promise<PagedResult<NoteSummaryDto>> {
    return this.notes.listMinePaged(author, query);
  }

  @Get('mine/counts')
  countMine(@CurrentUser() author: AuthenticatedUser): Promise<MyNoteCountsDto> {
    return this.notes.countMine(author);
  }

  @Public()
  @Get('public')
  listPublic(
    @Query(new ZodValidationPipe(listPublicNotesQuerySchema)) query: ListPublicNotesQuery,
  ): Promise<{ items: NoteSummaryDto[]; pageInfo: PageInfo }> {
    return this.notes.listPublic(query);
  }

  @Public()
  @Get('public/:id')
  getPublic(
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @CurrentUser() viewer: AuthenticatedUser | undefined,
  ): Promise<PublicNoteDto> {
    return this.notes.getPublic(id, viewer);
  }

  @Get(':id')
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ): Promise<NoteDto> {
    return this.notes.get(user, id);
  }

  @Get(':id/jobs')
  jobs(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ): Promise<PublishRunDto[]> {
    return this.notes.listJobs(user, id);
  }

  @Patch(':id')
  @Notice('NOTE_UPDATED')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
    @Body(new ZodValidationPipe(updateNoteSchema)) body: UpdateNoteInput,
  ): Promise<NoteDto> {
    return this.notes.update(user, id, body);
  }

  /** New DRAFT with the same title, text and kind (no images). Owner only, any status. */
  @Post(':id/duplicate')
  @Roles(...WRITER_ROLES)
  @Notice('NOTE_DUPLICATED')
  duplicate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ): Promise<NoteDto> {
    return this.notes.duplicate(user, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Notice('NOTE_DELETED')
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ZodValidationPipe(idSchema)) id: string,
  ): Promise<void> {
    await this.notes.remove(user, id);
  }
}
