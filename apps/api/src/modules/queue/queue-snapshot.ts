import { and, asc, eq, inArray } from 'drizzle-orm';
import { ConfigService } from '@nestjs/config';
import {
  DEFAULT_QUEUE_CAPACITY,
  type NoteStatus,
  type QueueSlotDto,
  type QueueSnapshotDto,
} from '@emni/shared';
import type { DatabaseService } from '../../database/database.module';
import { notes } from '../../database/schema';

/** The DB check constraint pins queue positions to 1..10. */
export const MAX_QUEUE_SLOTS = 10;

export const ACTIVE_QUEUE_STATUSES: NoteStatus[] = ['QUEUED', 'PUBLISHING'];

export interface PublishingNoteView {
  noteId: string;
  title: string;
  status: NoteStatus;
}

export interface QueueView extends QueueSnapshotDto {
  publishing: PublishingNoteView[];
}

export function resolveQueueCapacity(config: ConfigService): number {
  const raw = Number(config.get<string>('QUEUE_CAPACITY') ?? DEFAULT_QUEUE_CAPACITY);
  if (!Number.isFinite(raw)) return DEFAULT_QUEUE_CAPACITY;
  return Math.min(MAX_QUEUE_SLOTS, Math.max(1, Math.floor(raw)));
}

/**
 * Builds the 10-slot queue view for one author. Slots contain both QUEUED and
 * in-flight PUBLISHING notes so a slot stays occupied until the job finishes.
 * `used` counts the same rows, matching the queue cap.
 */
export async function loadQueueSnapshot(
  database: DatabaseService,
  authorId: string,
  capacity: number,
): Promise<QueueSnapshotDto> {
  const rows = await database.db
    .select({
      id: notes.id,
      title: notes.title,
      status: notes.status,
      category: notes.category,
      queuePosition: notes.queuePosition,
    })
    .from(notes)
    .where(and(eq(notes.authorId, authorId), inArray(notes.status, ACTIVE_QUEUE_STATUSES)))
    .orderBy(asc(notes.queuePosition));

  const queuedByPosition = new Map<number, (typeof rows)[number]>();
  for (const row of rows) {
    if (row.queuePosition !== null) {
      queuedByPosition.set(row.queuePosition, row);
    }
  }

  const slots: QueueSlotDto[] = [];
  for (let position = 1; position <= capacity; position += 1) {
    const note = queuedByPosition.get(position);
    slots.push({
      position,
      noteId: note?.id ?? null,
      title: note?.title ?? null,
      status: note?.status ?? null,
      category: note?.category ?? null,
    });
  }

  return { slots, used: rows.length, capacity };
}
