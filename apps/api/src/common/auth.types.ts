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
  exp: number;
}

export interface JwtRefresh {
  sub: string;
  typ: 'refresh';
  jti: string;
  iat: number;
  exp: number;
}
