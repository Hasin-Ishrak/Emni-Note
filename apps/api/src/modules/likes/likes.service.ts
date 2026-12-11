import { Injectable } from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.module';
import { likes, notes } from '../../database/schema';
import { AppError } from '../../common/errors';
import type { AuthenticatedUser } from '../../common/auth.types';
import { AuditService } from '../audit/audit.service';

export interface LikeState {
  liked: boolean;
  likeCount: number;
}

@Injectable()
export class LikesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async like(user: AuthenticatedUser, noteId: string): Promise<LikeState> {
    await this.assertPublished(noteId);

    const inserted = await this.database.db
      .insert(likes)
      .values({ userId: user.id, noteId })
      .onConflictDoNothing({ target: [likes.userId, likes.noteId] })
      .returning({ noteId: likes.noteId });

    const likeCount = await this.count(noteId);

    if (inserted.length > 0) {
      await this.audit.record({
        actor: user,
        action: 'note.liked',
        outcome: 'SUCCESS',
        severity: 'INFO',
        messageCode: 'note.liked',
        message: 'Note liked.',
        entityType: 'note',
        entityId: noteId,
        metadata: { likeCount },
      });
    }

    return { liked: true, likeCount };
  }

  async unlike(user: AuthenticatedUser, noteId: string): Promise<LikeState> {
    await this.assertPublished(noteId);

    await this.database.db
      .delete(likes)
      .where(and(eq(likes.userId, user.id), eq(likes.noteId, noteId)));

    return { liked: false, likeCount: await this.count(noteId) };
  }

  private async count(noteId: string): Promise<number> {
    const [row] = await this.database.db
      .select({ value: sql<number>`count(*)::int` })
      .from(likes)
      .where(eq(likes.noteId, noteId));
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
