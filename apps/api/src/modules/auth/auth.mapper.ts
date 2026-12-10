import type { PublicUserDto } from '@emni/shared';
import type { UserRow } from '../../database/schema';

export function toPublicUser(row: UserRow): PublicUserDto {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    timezone: row.timezone,
    createdAt: row.createdAt.toISOString(),
  };
}
