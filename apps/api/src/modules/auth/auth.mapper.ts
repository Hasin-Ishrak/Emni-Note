import { eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { PublicUserDto } from '@emni/shared';
import type { DatabaseService } from '../../database/database.module';
import { users, type UserRow } from '../../database/schema';
import { deriveTimezone } from '../../common/timezone/derive-timezone';

/** The moderator who banned a user. Join it with `leftJoin(banner, eq(banner.id, users.bannedBy))`. */
export const banner = alias(users, 'banner');

/** Shown when the moderator who banned the account has since been deleted. */
export const FORMER_MODERATOR = 'Former moderator';

/**
 * Maps a user row. `bannerName` is the name of the moderator in `banned_by` (a join on
 * `banner` or `loadBannerName`); ignored while the account is not banned.
 */
export function toPublicUser(row: UserRow, bannerName: string | null): PublicUserDto {
  const derived = deriveTimezone({ city: row.city, country: row.country });
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    timezone: row.timezone,
    // The stored zone wins; the source explains how it was found for the profile hint.
    timezoneSource: derived.timezone === row.timezone ? derived.source : 'default',
    phone: row.phone,
    address: row.address,
    city: row.city,
    country: row.country,
    trusted: row.trusted,
    approvedCount: row.approvedCount,
    bio: row.bio,
    profession: row.profession,
    details: row.details,
    createdAt: row.createdAt.toISOString(),
    bannedAt: row.bannedAt ? row.bannedAt.toISOString() : null,
    banReason: row.bannedAt ? (row.banReason ?? '') : null,
    bannedBy: row.bannedAt
      ? { id: row.bannedBy, name: row.bannedBy ? (bannerName ?? FORMER_MODERATOR) : FORMER_MODERATOR }
      : null,
  };
}

type Db = Pick<DatabaseService['db'], 'select'>;

/** Name of the moderator who banned this account, or null when it is not banned. */
export async function loadBannerName(db: Db, row: UserRow): Promise<string | null> {
  if (!row.bannedAt || !row.bannedBy) return null;
  const [found] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, row.bannedBy))
    .limit(1);
  return found?.name ?? null;
}

/** `toPublicUser` with the banning moderator looked up (one extra query, only when banned). */
export async function resolvePublicUser(db: Db, row: UserRow): Promise<PublicUserDto> {
  return toPublicUser(row, await loadBannerName(db, row));
}
