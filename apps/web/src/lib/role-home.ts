import type { UserRole } from '@emni/shared';

/** Where each role lands after signing in. */
export function homeForRole(role: UserRole): string {
  if (role === 'AUTHOR' || role === 'MODERATOR') return '/dashboard';
  if (role === 'ADMIN') return '/moderation/review';
  return '/';
}

export function safeNext(value: string | null): string | null {
  if (!value) return null;
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  return value;
}
