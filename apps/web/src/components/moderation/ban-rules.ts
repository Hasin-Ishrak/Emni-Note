import type { UserRole } from '@emni/shared';
// Relative import on purpose: unit tests run without the @/ alias.
import { formatDate } from '../../lib/format';

/**
 * Who may ban whom, mirroring the API so the UI never offers a button the
 * server will refuse:
 *
 * - moderators can ban (and unban) authors and viewers
 * - admins can also ban moderators
 * - nobody bans an admin, and nobody bans themselves
 * - a banned moderator or admin cannot moderate at all until the ban is lifted
 *
 * The same rule covers Unban.
 */
export type BanBlock = 'NOT_MODERATOR' | 'READ_ONLY' | 'SELF' | 'ADMIN' | 'MODERATOR';

export interface BanActor {
  id: string;
  role: UserRole;
  bannedAt?: string | null;
}

export interface BanSubject {
  id: string;
  /** Unknown when we only have a note's writer: the server then decides. */
  role?: UserRole | null;
}

export const BAN_BLOCK_REASONS: Record<BanBlock, string> = {
  NOT_MODERATOR: 'Only moderators and admins can ban accounts.',
  READ_ONLY: 'Moderation is paused while your account can only read.',
  SELF: 'This is your own account.',
  ADMIN: 'Admin accounts cannot be banned.',
  MODERATOR: 'Only an admin can ban or unban a moderator.',
};

/** Why the actor may not ban or unban the subject, or null when they may. */
export function banBlock(actor: BanActor | null | undefined, subject: BanSubject): BanBlock | null {
  if (!actor || (actor.role !== 'MODERATOR' && actor.role !== 'ADMIN')) return 'NOT_MODERATOR';
  if (actor.bannedAt) return 'READ_ONLY';
  if (actor.id === subject.id) return 'SELF';
  if (!subject.role) return null;
  if (subject.role === 'ADMIN') return 'ADMIN';
  if (subject.role === 'MODERATOR' && actor.role !== 'ADMIN') return 'MODERATOR';
  return null;
}

export function canBan(actor: BanActor | null | undefined, subject: BanSubject): boolean {
  return banBlock(actor, subject) === null;
}

/** Tooltip text for a disabled Ban or Unban, or null when the action is open. */
export function banBlockReason(
  actor: BanActor | null | undefined,
  subject: BanSubject,
): string | null {
  const block = banBlock(actor, subject);
  return block ? BAN_BLOCK_REASONS[block] : null;
}

export interface BanState {
  bannedAt: string | null;
  bannedBy?: { id: string | null; name: string } | null;
}

/** "Active", or "Banned 11 Dec 2026 by Maya" (without "by" once that account is gone). */
export function banStatusLine(user: BanState): string {
  if (!user.bannedAt) return 'Active';
  const by = user.bannedBy?.name?.trim();
  return `Banned ${formatDate(user.bannedAt)}${by ? ` by ${by}` : ''}`;
}

/** The tooltip under a banned status: the moderator's message, or a calm fallback. */
export function banMessageLine(reason: string | null | undefined): string {
  const message = reason?.trim();
  return message ? `Message: ${message}` : 'No message was left.';
}

/** "Maya Rahman" → "Maya", for warm, short dialog copy. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}
