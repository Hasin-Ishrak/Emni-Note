import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import type { Logger } from 'pino';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { SSE_EVENTS, redisKeys, type NotesAnnouncedEvent } from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { notes, users } from '../../database/schema';
import { LOGGER, plural } from '../../common/logger';
import { EventBusPort } from '../../common/ports';
import { RedisService } from '../../common/redis/redis.module';
import { AuditService } from '../audit/audit.service';
import { runScheduledJob } from '../scheduler/scheduled-run';
import { SCHEDULES } from '../scheduler/schedules';
import { buildAnnouncement } from './announce.rules';

const LOCK_TTL_MS = 120_000;

/**
 * Every 10 minutes: notes that went live since the last run are announced once on the
 * public channel. Notes are readable as soon as they are live; this only tells people.
 */
@Injectable()
export class AnnounceService {
  private readonly enabled: boolean;

  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly events: EventBusPort,
    private readonly audit: AuditService,
    config: ConfigService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    this.enabled = config.get<string>('SCHEDULER_ENABLED') !== 'false';
  }

  @Cron(SCHEDULES.announce.cron, { name: SCHEDULES.announce.name })
  async tick(): Promise<void> {
    if (!this.enabled) return;
    // Logs start, lock, "announce: 2 notes announced in 41 ms" and failures with stack.
    await runScheduledJob(this.redis, this.logger, {
      job: 'announce',
      lockKey: redisKeys.announceLock,
      lockTtlMs: LOCK_TTL_MS,
      work: () => this.announce(),
      summarize: (event) => `${plural(event?.count ?? 0, 'note')} announced`,
      fields: (event) => ({ count: event?.count ?? 0 }),
    });
  }

  /** Claims every unannounced live note and broadcasts one event. Returns it, or null. */
  async announce(): Promise<NotesAnnouncedEvent | null> {
    const now = new Date();
    const claimed = await this.database.db.transaction(async (tx) => {
      const rows = await tx
        .select({ id: notes.id })
        .from(notes)
        .where(and(eq(notes.status, 'PUBLISHED'), isNull(notes.hiddenAt), isNull(notes.announcedAt)))
        .for('update', { skipLocked: true });
      if (rows.length === 0) return [];
      const ids = rows.map((row) => row.id);
      await tx.update(notes).set({ announcedAt: now }).where(inArray(notes.id, ids));
      return tx
        .select({
          id: notes.id,
          title: notes.title,
          authorName: users.name,
          publishedAt: notes.publishedAt,
        })
        .from(notes)
        .innerJoin(users, eq(users.id, notes.authorId))
        .where(inArray(notes.id, ids))
        .orderBy(sql`${notes.publishedAt} desc nulls last`);
    });

    const event = buildAnnouncement(claimed, now);
    if (!event) return null;

    await this.events.publishToPublic({ event: SSE_EVENTS.notesAnnounced, payload: { ...event } });
    this.logger.info({ event: 'announce.sent', count: event.count }, 'New notes announced');
    await this.audit
      .recordSystem({
        action: 'notes.announced',
        outcome: 'SUCCESS',
        severity: 'INFO',
        messageCode: 'NOTES_ANNOUNCED',
        message: 'New live notes were announced.',
        entityType: 'note',
        metadata: { count: event.count, noteIds: claimed.map((row) => row.id).slice(0, 50) },
      })
      .catch(() => undefined);
    return event;
  }
}
