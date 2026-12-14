import {
  Inject,
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { SSE_EVENTS, canModerate, redisKeys, type NotesAnnouncedEvent, type QueueSnapshotDto } from '@emni/shared';
import type { MessageEvent } from '@nestjs/common';
import type { Logger } from 'pino';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { Observable } from 'rxjs';
import { AuthorEvent, EventBusPort } from '../../common/ports';
import { LOGGER } from '../../common/logger';
import { RedisService } from '../../common/redis/redis.module';
import { DatabaseService } from '../../database/database.module';
import type { AuthenticatedUser } from '../../common/auth.types';
import { loadQueueSnapshot } from '../queue/queue-snapshot';
import { notes, users } from '../../database/schema';
import { streamSessionEnded } from '../auth/session.rules';
import { announcedNoteIds, filterVisibleAnnouncements, type LoggedAnnouncement } from './public-log';

const EVENTS_LOG_TTL_SECONDS = 3_600;
const EVENTS_LOG_MAX_LENGTH = 99;
const HEARTBEAT_MS = 15_000;
const PUBLIC_LOG_MAX_LENGTH = 49;
const PUBLIC_LOG_TTL_SECONDS = 7 * 86_400;

export interface SerializedEvent {
  id: string;
  event: string;
  payload: Record<string, unknown>;
  at: string;
}

type ChannelListener = (raw: string) => void;

/**
 * Redis-backed event bus + SSE fan-out. Author events are also appended to a
 * capped replay log so a reconnecting EventSource can resume from Last-Event-ID.
 */
@Injectable()
export class EventsService implements EventBusPort, OnModuleInit, OnModuleDestroy {
  private readonly listeners = new Map<string, Set<ChannelListener>>();
  private lastEventTimestamp = 0;
  private eventCounter = 0;

  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  onModuleInit(): void {
    this.redis.subscriber.on('message', this.onRedisMessage);
  }

  async onModuleDestroy(): Promise<void> {
    this.redis.subscriber.off('message', this.onRedisMessage);
    const channels = [...this.listeners.keys()];
    this.listeners.clear();
    if (channels.length > 0) {
      await this.redis.subscriber.unsubscribe(...channels).catch(() => undefined);
    }
  }

  async publishToAuthor(authorId: string, input: AuthorEvent): Promise<void> {
    const envelope = this.envelope(input);
    const raw = JSON.stringify(envelope);
    const channel = redisKeys.authorChannel(authorId);
    const logKey = this.logKey(authorId);

    try {
      await this.redis.client
        .multi()
        .lpush(logKey, raw)
        .ltrim(logKey, 0, EVENTS_LOG_MAX_LENGTH)
        .expire(logKey, EVENTS_LOG_TTL_SECONDS)
        .publish(channel, raw)
        .exec();
      this.debugMessage('published', channel, raw);
    } catch (error) {
      this.logger.error(
        { event: 'redis.command.failed', op: 'events.publish', channel, err: this.describe(error) },
        'Failed to publish author event',
      );
    }
  }

  async publishToAdmins(input: AuthorEvent): Promise<void> {
    const raw = JSON.stringify(this.envelope(input));
    try {
      await this.redis.client.publish(redisKeys.adminChannel, raw);
      this.debugMessage('published', redisKeys.adminChannel, raw);
    } catch (error) {
      this.logger.error(
        {
          event: 'redis.command.failed',
          op: 'events.publish_admin',
          channel: redisKeys.adminChannel,
          err: this.describe(error),
        },
        'Failed to publish admin event',
      );
    }
  }

  /**
   * Broadcasts on the global public channel (`GET /events/public`) and keeps the last
   * announcements in a capped list for the notification bell.
   */
  async publishToPublic(input: AuthorEvent): Promise<void> {
    const raw = JSON.stringify(this.envelope(input));
    try {
      await this.redis.client
        .multi()
        .lpush(redisKeys.publicLog, raw)
        .ltrim(redisKeys.publicLog, 0, PUBLIC_LOG_MAX_LENGTH)
        .expire(redisKeys.publicLog, PUBLIC_LOG_TTL_SECONDS)
        .publish(redisKeys.publicChannel, raw)
        .exec();
      this.debugMessage('published', redisKeys.publicChannel, raw);
    } catch (error) {
      this.logger.error(
        { event: 'redis.command.failed', op: 'events.publish_public', err: this.describe(error) },
        'Failed to publish public event',
      );
    }
  }

  /**
   * Recent public announcements, newest first. The log is written once and never
   * edited, so notes hidden or taken down since are filtered out here against the
   * database: only PUBLISHED notes with no hidden_at are listed.
   */
  async recentPublic(limit = 20): Promise<Array<NotesAnnouncedEvent & { id: string }>> {
    let events: LoggedAnnouncement[];
    try {
      const raw = await this.redis.client.lrange(redisKeys.publicLog, 0, Math.max(0, limit - 1));
      events = raw
        .map((entry) => this.parse(entry))
        .filter((event): event is SerializedEvent => event !== null)
        .map((event) => ({ ...(event.payload as unknown as NotesAnnouncedEvent), id: event.id }));
    } catch (error) {
      this.logger.error(
        { event: 'redis.command.failed', op: 'events.public_recent', err: this.describe(error) },
        'Failed to read public announcements',
      );
      return [];
    }
    const ids = announcedNoteIds(events);
    if (ids.length === 0) return [];
    const visible = await this.database.db
      .select({ id: notes.id })
      .from(notes)
      .where(and(inArray(notes.id, ids), eq(notes.status, 'PUBLISHED'), isNull(notes.hiddenAt)));
    return filterVisibleAnnouncements(events, new Set(visible.map((row) => row.id)));
  }

  /** Global stream for every signed in role: `ready`, then `notes.announced` events. */
  streamPublic(user?: AuthenticatedUser): Observable<MessageEvent> {
    return new Observable<MessageEvent>((subscriber) => {
      let closed = false;
      const openedAtMs = Date.now();
      const onMessage: ChannelListener = (raw) => {
        const event = this.parse(raw);
        if (!event || closed) return;
        subscriber.next({ id: event.id, type: event.event, data: event.payload });
      };
      this.subscribe(redisKeys.publicChannel, onMessage);
      subscriber.next({ type: SSE_EVENTS.ready, retry: 3000, data: { at: new Date().toISOString() } });
      const heartbeat = setInterval(() => {
        if (closed) return;
        void this.heartbeatOrClose(user?.id, openedAtMs, () => closed, subscriber);
      }, HEARTBEAT_MS);
      return () => {
        closed = true;
        clearInterval(heartbeat);
        this.unsubscribe(redisKeys.publicChannel, onMessage);
      };
    });
  }

  stream(user: AuthenticatedUser, lastEventId?: string): Observable<MessageEvent> {
    return new Observable<MessageEvent>((subscriber) => {
      let closed = false;
      let ready = false;
      const buffered: SerializedEvent[] = [];
      const seen = new Set<string>();
      const openedAtMs = Date.now();

      const channels =
        canModerate(user.role)
          ? [redisKeys.authorChannel(user.id), redisKeys.adminChannel]
          : [redisKeys.authorChannel(user.id)];

      const deliver = (event: SerializedEvent): void => {
        if (closed || seen.has(event.id)) return;
        seen.add(event.id);
        subscriber.next({ id: event.id, type: event.event, data: event.payload });
      };

      const onMessage: ChannelListener = (raw) => {
        const event = this.parse(raw);
        if (!event) return;
        if (ready) deliver(event);
        else buffered.push(event);
      };

      for (const channel of channels) this.subscribe(channel, onMessage);

      const heartbeat = setInterval(() => {
        if (closed) return;
        void this.heartbeatOrClose(user.id, openedAtMs, () => closed, subscriber);
      }, HEARTBEAT_MS);

      void (async () => {
        let snapshot: QueueSnapshotDto;
        try {
          snapshot = await loadQueueSnapshot(this.database.db, user.id);
        } catch (error) {
          this.logger.error(
            { event: 'db.query.failed', op: 'events.snapshot', userId: user.id, err: this.describe(error) },
            'Queue snapshot query failed for SSE stream',
          );
          snapshot = { slots: [], used: 0, waiting: 0, sending: 0, capacity: 0, batch: null };
        }
        if (closed) return;

        subscriber.next({
          id: '1',
          type: SSE_EVENTS.snapshot,
          retry: 3000,
          data: { ...snapshot, at: new Date().toISOString() },
        });

        const replay = await this.replay(user.id, lastEventId);
        if (closed) return;
        for (const event of replay) deliver(event);

        ready = true;
        for (const event of buffered.splice(0)) deliver(event);
      })().catch((error: unknown) => {
        if (closed) return;
        this.logger.error(
          { event: 'redis.command.failed', op: 'events.stream', userId: user.id, err: this.describe(error) },
          'SSE stream setup failed',
        );
        subscriber.error(error);
      });

      return () => {
        closed = true;
        clearInterval(heartbeat);
        for (const channel of channels) this.unsubscribe(channel, onMessage);
      };
    });
  }

  /**
   * Sends a heartbeat, unless the session behind the stream ended (password changed
   * after the stream opened, or the account is gone): then the stream is closed. The
   * browser reconnects and the auth guard refuses its old access token.
   */
  private async heartbeatOrClose(
    userId: string | undefined,
    openedAtMs: number,
    isClosed: () => boolean,
    subscriber: { next: (event: MessageEvent) => void; complete: () => void },
  ): Promise<void> {
    if (userId) {
      try {
        const [row] = await this.database.db
          .select({ passwordChangedAt: users.passwordChangedAt })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1);
        if (isClosed()) return;
        if (streamSessionEnded(row, openedAtMs)) {
          this.logger.info({ event: 'sse.session_ended', userId }, 'Closing stream; the session ended');
          subscriber.complete();
          return;
        }
      } catch (error) {
        // A database blip must not drop live streams; check again next beat.
        this.logger.warn(
          { event: 'db.query.failed', op: 'events.session_check', userId, err: this.describe(error) },
          'Could not check the stream session',
        );
      }
    }
    if (isClosed()) return;
    subscriber.next({ type: 'heartbeat', data: { at: new Date().toISOString() } });
  }

  private subscribe(channel: string, listener: ChannelListener): void {
    let set = this.listeners.get(channel);
    if (!set) {
      set = new Set();
      this.listeners.set(channel, set);
      void this.redis.subscriber
        .subscribe(channel)
        .then((count) =>
          this.logger.info(
            { event: 'sse.subscribed', channel, channels: count },
            `sse: subscribed to ${channel} (${count} channel${count === 1 ? '' : 's'} on redis:sub)`,
          ),
        )
        .catch((error: unknown) => {
          this.logger.error(
            { event: 'redis.command.failed', op: 'events.subscribe', channel, err: this.describe(error) },
            `sse: subscribe to ${channel} FAILED: ${this.describe(error)}`,
          );
        });
    }
    set.add(listener);
  }

  private unsubscribe(channel: string, listener: ChannelListener): void {
    const set = this.listeners.get(channel);
    if (!set) return;
    set.delete(listener);
    if (set.size > 0) return;
    this.listeners.delete(channel);
    void this.redis.subscriber
      .unsubscribe(channel)
      .then(() =>
        this.logger.info(
          { event: 'sse.unsubscribed', channel },
          `sse: unsubscribed from ${channel} (no streams left)`,
        ),
      )
      .catch((error: unknown) => {
        this.logger.error(
          { event: 'redis.command.failed', op: 'events.unsubscribe', channel, err: this.describe(error) },
          'Failed to unsubscribe from SSE channel',
        );
      });
  }

  /** Per-message detail, debug only: `sse: queue.updated on emni:events:author:… → 2 streams`. */
  private debugMessage(direction: 'published' | 'received', channel: string, raw: string, streams?: number): void {
    if (!this.logger.isLevelEnabled('debug')) return;
    const type = this.parse(raw)?.event ?? 'unknown';
    const target = streams === undefined ? '' : ` → ${streams} stream${streams === 1 ? '' : 's'}`;
    this.logger.debug(
      { event: `sse.message.${direction}`, channel, type, bytes: raw.length, streams },
      `sse: ${direction} ${type} on ${channel}${target}`,
    );
  }

  private onRedisMessage = (channel: string, message: string): void => {
    const set = this.listeners.get(channel);
    if (!set) return;
    this.debugMessage('received', channel, message, set.size);
    for (const listener of set) {
      try {
        listener(message);
      } catch (error) {
        this.logger.error(
          { event: 'redis.command.failed', op: 'events.dispatch', channel, err: this.describe(error) },
          'SSE listener failed',
        );
      }
    }
  };

  private async replay(authorId: string, lastEventId?: string): Promise<SerializedEvent[]> {
    if (!lastEventId) return [];
    try {
      const raw = await this.redis.client.lrange(this.logKey(authorId), 0, EVENTS_LOG_MAX_LENGTH);
      return raw
        .map((entry) => this.parse(entry))
        .filter((event): event is SerializedEvent => event !== null)
        .sort((left, right) => left.id.localeCompare(right.id))
        .filter((event) => event.id > lastEventId);
    } catch (error) {
      this.logger.error(
        { event: 'redis.command.failed', op: 'events.replay', authorId, err: this.describe(error) },
        'Failed to read SSE replay log',
      );
      return [];
    }
  }

  private parse(raw: string): SerializedEvent | null {
    try {
      const parsed = JSON.parse(raw) as Partial<SerializedEvent>;
      if (
        typeof parsed.id !== 'string' ||
        typeof parsed.event !== 'string' ||
        typeof parsed.payload !== 'object' ||
        parsed.payload === null
      ) {
        return null;
      }
      return {
        id: parsed.id,
        event: parsed.event,
        payload: parsed.payload as Record<string, unknown>,
        at: typeof parsed.at === 'string' ? parsed.at : new Date().toISOString(),
      };
    } catch {
      return null;
    }
  }

  private envelope(input: AuthorEvent): SerializedEvent {
    return {
      id: this.nextEventId(),
      event: input.event,
      payload: input.payload,
      at: new Date().toISOString(),
    };
  }

  /** Fixed-width ids so lexicographic order matches time order across reconnects. */
  private nextEventId(): string {
    const now = Date.now();
    if (now === this.lastEventTimestamp) {
      this.eventCounter += 1;
    } else {
      this.lastEventTimestamp = now;
      this.eventCounter = 0;
    }
    return `${now.toString().padStart(13, '0')}-${this.eventCounter.toString().padStart(5, '0')}`;
  }

  private logKey(authorId: string): string {
    return `emni:events:log:${authorId}`;
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
