import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AppError } from '../errors';
import type { AuthenticatedUser } from '../auth.types';
import { ALLOW_WHILE_BANNED_KEY } from '../decorators/allow-while-banned.decorator';
import { isRefusedWhileBanned } from './ban.rules';

/**
 * Global guard, registered right after the auth guard (which loads `bannedAt`). A banned
 * account keeps reading everything it could read before, but every request that writes
 * (notes, queue, images, comments, likes, shares, moderation) is refused with
 * `USER_BANNED`, in one place instead of in each controller.
 */
@Injectable()
export class BanGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const allowWhileBanned =
      this.reflector.getAllAndOverride<boolean | undefined>(ALLOW_WHILE_BANNED_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) === true;

    if (isRefusedWhileBanned({ method: request.method, bannedAt: request.user?.bannedAt, allowWhileBanned })) {
      throw new AppError('USER_BANNED');
    }
    return true;
  }
}
