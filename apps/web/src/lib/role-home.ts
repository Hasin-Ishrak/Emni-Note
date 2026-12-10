import type { UserRole } from '@emni/shared';

export function homeForRole(role: UserRole): string {
  if (role === 'AUTHOR') return '/dashboard';
  if (role === 'ADMIN') return '/admin/review';
  return '/';
}

export function safeNext(value: string | null): string | null {
  if (!value) return null;
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  return value;
}
