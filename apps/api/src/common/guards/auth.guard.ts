import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { eq } from 'drizzle-orm';
import { ACCESS_COOKIE } from '@emni/shared';
import type { Request } from 'express';
import { DatabaseService } from '../../database/database.module';
import { users } from '../../database/schema';
import { AppError } from '../errors';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { requestContext } from '../request-context';
import type { AuthenticatedUser } from '../auth.types';
import { TokenService } from '../security/token.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    private readonly database: DatabaseService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const token = request.cookies?.[ACCESS_COOKIE];

    if (!token) {
      if (isPublic) return true;
      throw new AppError('UNAUTHENTICATED');
    }

    try {
      const payload = this.tokens.verifyAccess(token);
      const [row] = await this.database.db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          role: users.role,
          timezone: users.timezone,
        })
        .from(users)
        .where(eq(users.id, payload.sub))
        .limit(1);

      if (!row) throw new AppError('UNAUTHENTICATED');
      request.user = row;

      const store = requestContext.getStore();
      if (store) {
        store.userId = row.id;
        store.role = row.role;
      }
      return true;
    } catch (error) {
      if (isPublic) return true;
      if (error instanceof AppError) throw error;
      throw new AppError('UNAUTHENTICATED');
    }
  }
}
