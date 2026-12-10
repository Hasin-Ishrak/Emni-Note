import type { AuthenticatedUser } from '../common/auth.types';

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      cookies: Record<string, string>;
    }
  }
}

export {};
