import type { AuthenticatedUser } from '../common/auth.types';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      cookies: Record<string, string>;
    }
  }
}

export {};
