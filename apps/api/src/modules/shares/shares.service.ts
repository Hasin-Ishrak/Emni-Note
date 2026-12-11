import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { ShareNoteInput } from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { notes, shares } from '../../database/schema';
import { AppError } from '../../common/errors';
import type { AuthenticatedUser } from '../../common/auth.types';
import { AuditService } from '../audit/audit.service';

export interface ShareResult {
  shareUrl: string;
  shareCount: number;
}

@Injectable()
export class SharesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  async create(
    viewer: AuthenticatedUser | undefined,
    noteId: string,
    input: ShareNoteInput,
  ): Promise<ShareResult> {
    await this.assertPublished(noteId);

    await this.database.db.insert(shares).values({
      noteId,
      userId: viewer?.id ?? null,
      channel: input.channel,
    });

    const shareCount = await this.countShares(noteId);
    const webOrigin =
      (this.config.get<string>('WEB_ORIGIN') ?? 'http://localhost:3000')
        .split(',')[0]
        ?.trim()
        .replace(/\/+$/, '') || 'http://localhost:3000';

    await this.audit.record({
      actor: viewer ?? null,
      action: 'note.shared',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'note.shared',
      message: 'Share recorded.',
      entityType: 'note',
      entityId: noteId,
      metadata: { channel: input.channel },
    });

    return { shareUrl: `${webOrigin}/notes/${noteId}`, shareCount };
  }

  async count(noteId: string): Promise<{ count: number }> {
    await this.assertPublished(noteId);
    return { count: await this.countShares(noteId) };
  }

  private async countShares(noteId: string): Promise<number> {
    const [row] = await this.database.db
      .select({ value: sql<number>`count(*)::int` })
      .from(shares)
      .where(eq(shares.noteId, noteId));
    return Number(row?.value ?? 0);
  }

  private async assertPublished(noteId: string): Promise<void> {
    const [note] = await this.database.db
      .select({ id: notes.id })
      .from(notes)
      .where(and(eq(notes.id, noteId), eq(notes.status, 'PUBLISHED'), isNull(notes.hiddenAt)))
      .limit(1);
    if (!note) throw new AppError('NOT_FOUND');
  }
}
