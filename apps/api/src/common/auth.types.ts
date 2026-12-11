import type { UserRole } from '@emni/shared';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  timezone: string;
}

export interface JwtUser {
  sub: string;
  role: UserRole;
  typ: 'access';
  iat: number;
  /** Issue time in milliseconds, compared with users.password_changed_at. */
  iatMs?: number;
  exp: number;
}

export interface JwtRefresh {
  sub: string;
  typ: 'refresh';
  jti: string;
  iat: number;
  exp: number;
}
