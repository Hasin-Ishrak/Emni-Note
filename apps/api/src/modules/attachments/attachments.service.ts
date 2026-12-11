import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import {
  canModerate,
  type AttachmentDto,
  type MediaSignatureDto,
  type RegisterAttachmentInput,
} from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { noteAttachments, notes, type NoteAttachmentRow } from '../../database/schema';
import { AppError } from '../../common/errors';
import { LOGGER } from '../../common/logger';
import type { AuthenticatedUser } from '../../common/auth.types';
import { AuditService } from '../audit/audit.service';
import { MediaStoragePort } from '../media/media-storage.port';
import { MediaError, isMediaError } from '../media/media-errors';
import {
  ALLOWED_IMAGE_FORMATS,
  MAX_ATTACHMENTS_PER_NOTE,
  MAX_ATTACHMENT_BYTES,
  MEDIA_TMP_FOLDER,
  MEDIA_TMP_MAX_AGE_MS,
  noteAssetPublicId,
  validateAsset,
} from '../media/media-rules';
import { PublishStepError } from '../publishing/publish-errors';
import { attachmentName, toAttachmentDto } from './attachments.mapper';
import { EDITABLE_STATUSES, attachmentRemovalVerdict, isClaimableTmpAsset } from './attachments.rules';

function isUniqueViolation(error: unknown): boolean {
  for (let current: unknown = error, depth = 0; current && depth < 4; depth += 1) {
    if (typeof current === 'object' && (current as { code?: unknown }).code === '23505') return true;
    current = typeof current === 'object' ? (current as { cause?: unknown }).cause : undefined;
  }
  return false;
}

type Db = DatabaseService['db'];

@Injectable()
export class AttachmentsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly media: MediaStoragePort,
    private readonly audit: AuditService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  sign(): MediaSignatureDto {
    if (!this.media.isConfigured()) throw new AppError('MEDIA_NOT_CONFIGURED');
    const signed = this.media.signUpload({ folder: MEDIA_TMP_FOLDER });
    return {
      ...signed,
      uploadUrl: `https://api.cloudinary.com/v1_1/${signed.cloudName}/image/upload`,
      maxBytes: MAX_ATTACHMENT_BYTES,
      allowedFormats: [...ALLOWED_IMAGE_FORMATS],
      maxPerNote: MAX_ATTACHMENTS_PER_NOTE,
    };
  }

  async list(user: AuthenticatedUser, noteId: string): Promise<AttachmentDto[]> {
    const note = await this.loadNote(noteId);
    if (note.authorId !== user.id && !canModerate(user.role)) throw new AppError('NOTE_NOT_OWNED');
    return (await loadAttachments(this.database.db, noteId)).map(toAttachmentDto);
  }

  /**
   * Registers an image the browser already uploaded to emni/tmp. The server checks it
   * with the storage Admin API (exists, format, size) before keeping it.
   */
  async register(
    user: AuthenticatedUser,
    noteId: string,
    input: RegisterAttachmentInput,
  ): Promise<AttachmentDto> {
    const note = await this.loadNote(noteId);
    if (note.authorId !== user.id) throw new AppError('NOTE_NOT_OWNED');
    if (!EDITABLE_STATUSES.includes(note.status)) throw new AppError('INVALID_TRANSITION');
    if (!this.media.isConfigured()) throw new AppError('MEDIA_NOT_CONFIGURED');

    const existing = await loadAttachments(this.database.db, noteId);
    if (existing.some((row) => row.publicId === input.publicId)) {
      return toAttachmentDto(existing.find((row) => row.publicId === input.publicId)!);
    }
    if (existing.length >= MAX_ATTACHMENTS_PER_NOTE) {
      await this.refuse(user, noteId, 'ATTACHMENT_LIMIT_REACHED', input);
      throw new AppError('ATTACHMENT_LIMIT_REACHED');
    }
    // An image already kept by another note belongs to that note: never claim it
    // (and never delete it below if it fails validation).
    const [claimed] = await this.database.db
      .select({ id: noteAttachments.id })
      .from(noteAttachments)
      .where(and(eq(noteAttachments.publicId, input.publicId), ne(noteAttachments.noteId, noteId)))
      .limit(1);
    if (claimed) {
      await this.refuse(user, noteId, 'CONFLICT', input);
      throw new AppError('CONFLICT');
    }

    let asset;
    try {
      asset = await this.media.getAsset(input.publicId);
    } catch (error) {
      throw this.toAppError(error);
    }
    if (!asset || !isClaimableTmpAsset(input.publicId, asset.publicId)) {
      await this.refuse(user, noteId, 'ATTACHMENT_UPLOAD_INCOMPLETE', input);
      throw new AppError('ATTACHMENT_UPLOAD_INCOMPLETE');
    }

    const verdict = validateAsset(asset, existing.length);
    if (!verdict.ok) {
      // The image can never be used; free the storage straight away.
      await this.media.deleteAsset(asset.publicId).catch(() => undefined);
      await this.refuse(user, noteId, verdict.code, input);
      throw new AppError(verdict.code, undefined, { format: asset.format, bytes: asset.bytes });
    }

    const [row] = await this.database.db
      .transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`attach:${noteId}`}))`);
        const [count] = await tx
          .select({ value: sql<number>`count(*)::int`, top: sql<number | null>`max(${noteAttachments.position})` })
          .from(noteAttachments)
          .where(eq(noteAttachments.noteId, noteId));
        if ((count?.value ?? 0) >= MAX_ATTACHMENTS_PER_NOTE) throw new AppError('ATTACHMENT_LIMIT_REACHED');
        return tx
          .insert(noteAttachments)
          .values({
            noteId,
            publicId: asset.publicId,
            url: asset.secureUrl,
            format: asset.format,
            bytes: asset.bytes,
            width: asset.width ?? null,
            height: asset.height ?? null,
            originalName: input.originalName ?? null,
            position: (count?.top ?? 0) + 1,
            status: 'VERIFIED',
          })
          .returning();
      })
      .catch((error: unknown) => {
        // Another note kept the same image between the check above and the insert.
        if (isUniqueViolation(error)) throw new AppError('CONFLICT');
        throw error;
      });
    if (!row) throw new AppError('INTERNAL');

    await this.audit.record({
      actor: user,
      action: 'attachment.added',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'ATTACHMENT_ADDED',
      message: 'An image was added to a note.',
      entityType: 'note',
      entityId: noteId,
      metadata: { attachmentId: row.id, format: row.format, bytes: row.bytes },
    });
    return toAttachmentDto(row);
  }

  async remove(user: AuthenticatedUser, noteId: string, attachmentId: string): Promise<void> {
    const note = await this.loadNote(noteId);
    const verdict = attachmentRemovalVerdict(user, note);
    if (verdict !== 'OK') throw new AppError(verdict);

    const [row] = await this.database.db
      .delete(noteAttachments)
      .where(and(eq(noteAttachments.id, attachmentId), eq(noteAttachments.noteId, noteId)))
      .returning();
    if (!row) throw new AppError('NOT_FOUND');

    try {
      await this.media.deleteAsset(row.publicId);
    } catch (error) {
      // The hourly cleanup removes leftovers in emni/tmp; log anything else.
      this.logger.warn(
        { event: 'media.delete_failed', attachmentId, code: isMediaError(error) ? error.code : undefined },
        'Could not delete an image from storage',
      );
    }

    await this.audit.record({
      actor: user,
      action: 'attachment.removed',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'ATTACHMENT_REMOVED',
      message: 'An image was removed from a note.',
      entityType: 'note',
      entityId: noteId,
      metadata: { attachmentId },
    });
  }

  /**
   * Publish step: for every image, check it in storage and move it from emni/tmp to
   * emni/notes/{noteId}. Throws PublishStepError naming the image that failed.
   */
  async finalizeForPublish(noteId: string): Promise<number> {
    const rows = await loadAttachments(this.database.db, noteId);
    if (rows.length === 0) return 0;

    if (!this.media.isConfigured()) {
      const first = rows[0]!;
      await this.markFailed(rows.map((row) => row.id), 'MEDIA_NOT_CONFIGURED', 'Image storage settings are missing');
      throw new PublishStepError('MEDIA_NOT_CONFIGURED', {
        attachment: { id: first.id, name: attachmentName(first) },
      });
    }

    for (const row of rows) {
      const name = attachmentName(row);
      try {
        const target = noteAssetPublicId(noteId, row.publicId);
        let asset = await this.media.getAsset(row.publicId);
        if (!asset && row.publicId !== target) asset = await this.media.getAsset(target);
        if (!asset) {
          throw new MediaError('ATTACHMENT_UPLOAD_INCOMPLETE', { detail: 'Image not found in storage', status: 404 });
        }
        const verdict = validateAsset(asset, 0);
        if (!verdict.ok) throw new MediaError(verdict.code, { transient: false });

        const moved = asset.publicId === target ? asset : await this.media.moveAsset(asset.publicId, target);
        await this.database.db
          .update(noteAttachments)
          .set({
            publicId: moved.publicId,
            url: moved.secureUrl,
            format: moved.format,
            bytes: moved.bytes,
            width: moved.width ?? null,
            height: moved.height ?? null,
            status: 'VERIFIED',
            errorCode: null,
            errorDetail: null,
          })
          .where(eq(noteAttachments.id, row.id));
      } catch (error) {
        const media = isMediaError(error)
          ? error
          : new MediaError('STORAGE_UNAVAILABLE', { detail: error instanceof Error ? error.message : String(error) });
        await this.markFailed([row.id], media.code, media.detail ?? media.message);
        throw new PublishStepError(media.code, {
          permanent: !media.transient,
          detail: media.detail,
          attachment: { id: row.id, name },
        });
      }
    }
    return rows.length;
  }

  /**
   * Hourly cleanup: deletes emni/tmp images older than 24 hours that no note uses.
   * Returns the number deleted.
   */
  async cleanupTmp(now = new Date()): Promise<number> {
    if (!this.media.isConfigured()) return 0;
    const old = await this.media.listOlderThan(`${MEDIA_TMP_FOLDER}/`, new Date(now.getTime() - MEDIA_TMP_MAX_AGE_MS));
    if (old.length === 0) return 0;
    const used = await this.database.db
      .select({ publicId: noteAttachments.publicId })
      .from(noteAttachments)
      .where(inArray(noteAttachments.publicId, old.map((asset) => asset.publicId)));
    const keep = new Set(used.map((row) => row.publicId));
    let deleted = 0;
    for (const asset of old) {
      if (keep.has(asset.publicId)) continue;
      try {
        await this.media.deleteAsset(asset.publicId);
        deleted += 1;
      } catch (error) {
        this.logger.warn(
          { event: 'media.cleanup.delete_failed', code: isMediaError(error) ? error.code : undefined },
          'Could not delete an old temporary image',
        );
      }
    }
    return deleted;
  }

  private async markFailed(ids: string[], code: string, detail: string): Promise<void> {
    await this.database.db
      .update(noteAttachments)
      .set({ status: 'FAILED', errorCode: code, errorDetail: detail.slice(0, 500) })
      .where(inArray(noteAttachments.id, ids));
  }

  private async loadNote(noteId: string) {
    const [note] = await this.database.db
      .select({ id: notes.id, authorId: notes.authorId, status: notes.status })
      .from(notes)
      .where(eq(notes.id, noteId))
      .limit(1);
    if (!note) throw new AppError('NOT_FOUND');
    return note;
  }

  private async refuse(
    user: AuthenticatedUser,
    noteId: string,
    code: string,
    input: RegisterAttachmentInput,
  ): Promise<void> {
    await this.audit
      .record({
        actor: user,
        action: 'attachment.added',
        outcome: 'FAILURE',
        severity: 'WARN',
        messageCode: code,
        message: 'An image was refused.',
        entityType: 'note',
        entityId: noteId,
        metadata: { publicId: input.publicId, originalName: input.originalName ?? null },
      })
      .catch(() => undefined);
  }

  private toAppError(error: unknown): AppError {
    if (isMediaError(error)) return new AppError(error.code, undefined, undefined, error);
    if (error instanceof AppError) return error;
    return new AppError('STORAGE_UNAVAILABLE', undefined, undefined, error);
  }
}

export async function loadAttachments(db: Db, noteId: string): Promise<NoteAttachmentRow[]> {
  return db
    .select()
    .from(noteAttachments)
    .where(eq(noteAttachments.noteId, noteId))
    .orderBy(asc(noteAttachments.position), asc(noteAttachments.createdAt));
}
