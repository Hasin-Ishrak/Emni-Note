import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import type { Logger } from 'pino';
import { and, desc, eq, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import {
  DASHBOARD_ACTIVITY_DAYS,
  NOTE_CATEGORIES,
  QUEUE_NAME,
  USER_ROLES,
  canModerate,
  type DailyCountDto,
  type DashboardOverviewDto,
  type NoteCategory,
  type UserRole,
} from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { comments, likes, notes, reviews, shares, users } from '../../database/schema';
import { RedisService } from '../../common/redis/redis.module';
import { LOGGER } from '../../common/logger';
import type { AuthenticatedUser } from '../../common/auth.types';
import { NotesService } from '../notes/notes.service';
import { claimActiveSql, noteAuthorColumns, noteCountColumns, toNoteSummary } from '../notes/notes.mapper';
import { resolveTrustThreshold } from '../trust/trust.rules';
import { dayWindow, fillDailySeries, localDateKey, safeTimeZone } from './daily-series';

type Overview = DashboardOverviewDto;
type Writing = NonNullable<Overview['writing']>;
type Moderation = NonNullable<Overview['moderation']>;
type Platform = NonNullable<Overview['platform']>;

/** The caller's calendar: timezone and the activity window (oldest day first). */
interface Calendar {
  timeZone: string;
  window: string[];
}

const RECENT_LIMIT = 5;
const TOP_LIMIT = 3;
/** Live checks must answer quickly: a dead Redis must not hang the dashboard. */
const SYSTEM_CHECK_TIMEOUT_MS = 2_000;

function toIso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/**
 * `GET /dashboard/overview`: one call fills the whole dashboard. Every number is an
 * aggregate in Postgres; daily series come from `generate_series` in the caller's
 * timezone so days without activity read as zero.
 */
@Injectable()
export class DashboardService {
  private readonly trustThreshold: number;
  private readonly schedulerEnabled: boolean;

  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly notesService: NotesService,
    config: ConfigService,
    @InjectQueue(QUEUE_NAME) private readonly queue: Queue,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    this.trustThreshold = resolveTrustThreshold(config.get<unknown>('TRUST_THRESHOLD'));
    this.schedulerEnabled = config.get<string>('SCHEDULER_ENABLED') !== 'false';
  }

  async overview(user: AuthenticatedUser, now = new Date()): Promise<DashboardOverviewDto> {
    const timeZone = safeTimeZone(user.timezone);
    const calendar: Calendar = {
      timeZone,
      window: dayWindow(localDateKey(now, timeZone), DASHBOARD_ACTIVITY_DAYS),
    };

    const [writing, moderation, platform] = await Promise.all([
      user.role === 'VIEWER' ? null : this.writing(user, calendar),
      canModerate(user.role) ? this.moderation(calendar) : null,
      user.role === 'ADMIN' ? this.platform(calendar) : null,
    ]);

    return { role: user.role, generatedAt: now.toISOString(), writing, moderation, platform };
  }

  /* ------------------------------------------------------------------------ */
  /* Sections                                                                  */
  /* ------------------------------------------------------------------------ */

  private async writing(user: AuthenticatedUser, calendar: Calendar): Promise<Writing> {
    const mine = eq(notes.authorId, user.id);

    const [counts, [me], created, published, recent, top] = await Promise.all([
      this.notesService.countMine(user),
      // One row: trust plus engagement on this person's published notes.
      this.database.db
        .select({
          trusted: users.trusted,
          approvedCount: users.approvedCount,
          likes: sql<number>`(select count(*)::int from ${likes} where exists ${this.existsMyPublished(likes.noteId)})`,
          comments: sql<number>`(select count(*)::int from ${comments} where exists ${this.existsMyPublished(comments.noteId)})`,
          shares: sql<number>`(select count(*)::int from ${shares} where exists ${this.existsMyPublished(shares.noteId)})`,
        })
        .from(users)
        .where(eq(users.id, user.id))
        .limit(1),
      this.daily(notes, notes.createdAt, mine, calendar),
      this.daily(notes, notes.publishedAt, and(mine, isNotNull(notes.publishedAt)), calendar),
      this.database.db
        .select({ note: notes, ...noteAuthorColumns, ...noteCountColumns })
        .from(notes)
        .innerJoin(users, eq(users.id, notes.authorId))
        .where(mine)
        .orderBy(desc(notes.updatedAt), desc(notes.id))
        .limit(RECENT_LIMIT),
      this.database.db
        .select({ note: notes, ...noteAuthorColumns, ...noteCountColumns })
        .from(notes)
        .innerJoin(users, eq(users.id, notes.authorId))
        .where(and(mine, eq(notes.status, 'PUBLISHED'), isNull(notes.hiddenAt)))
        .orderBy(
          sql`(${noteCountColumns.likeCount} + ${noteCountColumns.commentCount} + ${noteCountColumns.shareCount}) desc`,
          desc(notes.publishedAt),
          desc(notes.id),
        )
        .limit(TOP_LIMIT),
    ]);

    return {
      notes: counts,
      engagement: {
        likes: Number(me?.likes ?? 0),
        comments: Number(me?.comments ?? 0),
        shares: Number(me?.shares ?? 0),
      },
      trust: {
        trusted: me?.trusted ?? false,
        approvedCount: me?.approvedCount ?? 0,
        threshold: this.trustThreshold,
      },
      queue: { waiting: counts.byStatus.QUEUED, sending: counts.byStatus.PUBLISHING },
      activity: { created, published },
      recent: recent.map(toNoteSummary),
      top: top.map(toNoteSummary),
    };
  }

  private async moderation(calendar: Calendar): Promise<Moderation> {
    const [[noteCounts], [banned], activity] = await Promise.all([
      // One pass over notes for every note count the desk shows.
      this.database.db
        .select({
          pendingReview: sql<number>`(count(*) filter (where ${notes.status} = 'PENDING_REVIEW'))::int`,
          inReview: sql<number>`(count(*) filter (where ${notes.status} = 'PENDING_REVIEW' and ${claimActiveSql}))::int`,
          hidden: sql<number>`(count(*) filter (where ${notes.hiddenAt} is not null))::int`,
          oldestPendingAt: sql<unknown>`min(${notes.updatedAt}) filter (where ${notes.status} = 'PENDING_REVIEW')`,
        })
        .from(notes),
      this.database.db
        .select({ value: sql<number>`count(*)::int` })
        .from(users)
        .where(isNotNull(users.bannedAt)),
      this.daily(reviews, reviews.createdAt, undefined, calendar),
    ]);

    return {
      pendingReview: Number(noteCounts?.pendingReview ?? 0),
      inReview: Number(noteCounts?.inReview ?? 0),
      hidden: Number(noteCounts?.hidden ?? 0),
      bannedUsers: Number(banned?.value ?? 0),
      // The window ends today in the caller's timezone.
      reviewedToday: activity.at(-1)?.count ?? 0,
      oldestPendingAt: toIso(noteCounts?.oldestPendingAt),
      activity,
    };
  }

  private async platform(calendar: Calendar): Promise<Platform> {
    const [userRows, noteRows, [engagement], signups, system] = await Promise.all([
      this.database.db
        .select({
          role: users.role,
          total: sql<number>`count(*)::int`,
          banned: sql<number>`(count(*) filter (where ${users.bannedAt} is not null))::int`,
          trusted: sql<number>`(count(*) filter (where ${users.trusted}))::int`,
        })
        .from(users)
        .groupBy(users.role),
      this.database.db
        .select({
          category: notes.category,
          total: sql<number>`count(*)::int`,
          published: sql<number>`(count(*) filter (where ${notes.status} = 'PUBLISHED'))::int`,
        })
        .from(notes)
        .groupBy(notes.category),
      this.database.db
        .execute<{ likes: number; comments: number; shares: number }>(
          sql`select (select count(*)::int from ${likes}) as likes, (select count(*)::int from ${comments}) as comments, (select count(*)::int from ${shares}) as shares`,
        )
        .then((result) => result.rows),
      this.daily(users, users.createdAt, undefined, calendar),
      this.system(),
    ]);

    const byRole = Object.fromEntries(USER_ROLES.map((role) => [role, 0])) as Record<UserRole, number>;
    let totalUsers = 0;
    let bannedUsers = 0;
    let trustedUsers = 0;
    for (const row of userRows) {
      byRole[row.role] = Number(row.total);
      totalUsers += Number(row.total);
      bannedUsers += Number(row.banned);
      trustedUsers += Number(row.trusted);
    }

    const byCategory = Object.fromEntries(NOTE_CATEGORIES.map((category) => [category, 0])) as Record<
      NoteCategory,
      number
    >;
    let totalNotes = 0;
    let publishedNotes = 0;
    for (const row of noteRows) {
      byCategory[row.category] = Number(row.total);
      totalNotes += Number(row.total);
      publishedNotes += Number(row.published);
    }

    return {
      users: { total: totalUsers, byRole, banned: bannedUsers, trusted: trustedUsers },
      notes: { total: totalNotes, published: publishedNotes, byCategory },
      engagement: {
        likes: Number(engagement?.likes ?? 0),
        comments: Number(engagement?.comments ?? 0),
        shares: Number(engagement?.shares ?? 0),
      },
      signups,
      system,
    };
  }

  /** Health of the moving parts, read now. Each check fails soft and fast. */
  private async system(): Promise<Platform['system']> {
    const [database, redis, queue] = await Promise.all([
      withTimeout(this.database.ping(), SYSTEM_CHECK_TIMEOUT_MS).then(
        () => 'up' as const,
        () => 'down' as const,
      ),
      withTimeout(this.redis.ping(), SYSTEM_CHECK_TIMEOUT_MS).then(
        () => 'up' as const,
        () => 'down' as const,
      ),
      withTimeout(
        this.queue.getJobCounts('waiting', 'prioritized', 'active', 'delayed', 'failed', 'completed'),
        SYSTEM_CHECK_TIMEOUT_MS,
      ).then(
        (counts) => ({
          waiting: (counts.waiting ?? 0) + (counts.prioritized ?? 0),
          active: counts.active ?? 0,
          delayed: counts.delayed ?? 0,
          failed: counts.failed ?? 0,
          completed: counts.completed ?? 0,
        }),
        (error: unknown) => {
          this.logger.warn(
            { event: 'dashboard.queue_counts_failed', err: error instanceof Error ? error.message : String(error) },
            'Could not read publish queue counts for the dashboard',
          );
          return { waiting: 0, active: 0, delayed: 0, failed: 0, completed: 0 };
        },
      ),
    ]);
    return { database, redis, queue, schedulerEnabled: this.schedulerEnabled };
  }

  /* ------------------------------------------------------------------------ */
  /* Helpers                                                                   */
  /* ------------------------------------------------------------------------ */

  /** Correlated `(select 1 ...)` for "this row belongs to one of the caller's published notes". */
  private existsMyPublished(noteId: AnyPgColumn): SQL {
    return sql`(select 1 from ${notes} where ${notes.id} = ${noteId} and ${notes.authorId} = ${users.id} and ${notes.status} = 'PUBLISHED')`;
  }

  /**
   * Rows per day over the caller's window, in the caller's timezone. `generate_series`
   * lists every day so empty days come back as zero; the window bounds the scan.
   */
  private async daily(
    table: PgTable,
    column: AnyPgColumn,
    where: SQL | undefined,
    calendar: Calendar,
  ): Promise<DailyCountDto[]> {
    const first = calendar.window[0];
    const last = calendar.window.at(-1);
    if (!first || !last) return [];
    const tz = calendar.timeZone;
    const result = await this.database.db.execute<{ date: string; count: number }>(sql`
      with days as (
        select day::date as day
        from generate_series(${first}::date, ${last}::date, interval '1 day') as day
      ),
      counts as (
        select (${column} at time zone ${tz})::date as day, count(*)::int as count
        from ${table}
        where ${column} >= (${first}::date)::timestamp at time zone ${tz}
          and ${where ?? sql`true`}
        group by 1
      )
      select to_char(days.day, 'YYYY-MM-DD') as date, coalesce(counts.count, 0)::int as count
      from days
      left join counts on counts.day = days.day
      order by days.day
    `);
    return fillDailySeries(calendar.window, result.rows);
  }
}
