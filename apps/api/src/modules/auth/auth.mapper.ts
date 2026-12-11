import type { PublicUserDto } from '@emni/shared';
import type { UserRow } from '../../database/schema';
import { deriveTimezone } from '../../common/timezone/derive-timezone';

export function toPublicUser(row: UserRow): PublicUserDto {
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
  };
}
