import { SetMetadata } from '@nestjs/common';

export const ALLOW_WHILE_BANNED_KEY = 'allowWhileBanned';

/**
 * Account self service a banned person still needs: sign in and out, refresh the
 * session, edit their own profile and change their password. Everything else that
 * writes is refused by the ban guard.
 */
export const AllowWhileBanned = (): MethodDecorator & ClassDecorator =>
  SetMetadata(ALLOW_WHILE_BANNED_KEY, true);
