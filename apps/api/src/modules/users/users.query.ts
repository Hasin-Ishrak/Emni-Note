import { and, asc, desc, eq, ilike, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import {
  buildPageNumberInfo,
  pageOffset,
  parseSort,
  type PagedResult,
  type PublicUserDto,
  type UserRole,
} from '@emni/shared';
import type { DatabaseService } from '../../database/database.module';
import { users } from '../../database/schema';
import { banner, toPublicUser } from '../auth/auth.mapper';

/** Sort fields of every page based users table (admin users and moderation users). */
export const USER_SORT_FIELDS = ['createdAt', 'name', 'email', 'role', 'bannedAt'] as const;
const USER_SORT_COLUMNS = {
  createdAt: users.createdAt,
  name: users.name,
  email: users.email,
  role: users.role,
  bannedAt: users.bannedAt,
} as const;

export interface UsersPageQuery {
  page: number;
  perPage: number;
  sort?: string;
  /** Searches name and email. */
  q?: string;
  role?: UserRole;
  trusted?: boolean;
  banned?: boolean;
}

/**
 * Page based users table shared by `GET /users` (admins) and `GET /moderation/users`
 * (moderators and admins). The banning moderator's name comes from one left join.
 */
export async function listUsersPage(
  db: DatabaseService['db'],
  query: UsersPageQuery,
): Promise<PagedResult<PublicUserDto>> {
  const conditions: SQL[] = [];
  if (query.role) conditions.push(eq(users.role, query.role));
  if (query.trusted !== undefined) conditions.push(eq(users.trusted, query.trusted));
  if (query.banned === true) conditions.push(isNotNull(users.bannedAt));
  if (query.banned === false) conditions.push(isNull(users.bannedAt));
  if (query.q) {
    const pattern = `%${query.q}%`;
    const search = or(ilike(users.name, pattern), ilike(users.email, pattern));
    if (search) conditions.push(search);
  }
  const where = conditions.length ? and(...conditions) : undefined;
  const sort = parseSort(query.sort, USER_SORT_FIELDS, { field: 'createdAt', direction: 'desc' });
  const column = USER_SORT_COLUMNS[sort.field];
  // Nullable sort columns (bannedAt) keep accounts without a value at the end either way.
  const order =
    sort.direction === 'asc' ? sql`${column} asc nulls last` : sql`${column} desc nulls last`;
  const tieBreak = sort.direction === 'asc' ? asc(users.id) : desc(users.id);

  const [rows, [count]] = await Promise.all([
    db
      .select({ user: users, bannerName: banner.name })
      .from(users)
      .leftJoin(banner, eq(banner.id, users.bannedBy))
      .where(where)
      .orderBy(order, tieBreak)
      .limit(query.perPage)
      .offset(pageOffset(query.page, query.perPage)),
    db.select({ value: sql<number>`count(*)::int` }).from(users).where(where),
  ]);

  return {
    items: rows.map((row) => toPublicUser(row.user, row.bannerName)),
    pageInfo: buildPageNumberInfo(query.page, query.perPage, Number(count?.value ?? 0)),
  };
}
