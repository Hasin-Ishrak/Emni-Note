import type { UserRole } from '@emni/shared';

export interface BanParty {
  id: string;
  role: UserRole;
}

/** Roles each role may ban. Nobody bans an admin; writers and readers ban nobody. */
export const BANNABLE_ROLES: Readonly<Record<UserRole, readonly UserRole[]>> = {
  ADMIN: ['AUTHOR', 'VIEWER', 'MODERATOR'],
  MODERATOR: ['AUTHOR', 'VIEWER'],
  AUTHOR: [],
  VIEWER: [],
};

/**
 * Who may ban whom:
 * - nobody bans their own account;
 * - moderators ban writers (AUTHOR) and readers (VIEWER);
 * - admins also ban moderators;
 * - nobody bans an admin.
 * Anything else is refused with BAN_NOT_ALLOWED.
 */
export function canBan(actor: BanParty, target: BanParty): boolean {
  if (actor.id === target.id) return false;
  return BANNABLE_ROLES[actor.role].includes(target.role);
}

/**
 * Lifting a ban follows the same rule, with one exception: an admin may lift any ban on
 * another account, including one on an account that became an admin after it was banned.
 */
export function canUnban(actor: BanParty, target: BanParty): boolean {
  if (actor.id === target.id) return false;
  if (actor.role === 'ADMIN') return true;
  return canBan(actor, target);
}
