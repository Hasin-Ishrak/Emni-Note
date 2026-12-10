import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { CSRF_COOKIE, CSRF_HEADER } from '@emni/shared';
import type { Request } from 'express';
import { AppError } from '../errors';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const EXEMPT_PATHS = [
  '/api/v1/auth/login',
  '/api/v1/auth/register',
  '/api/v1/auth/refresh',
  '/api/v1/auth/csrf',
];

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method)) return true;
    if (EXEMPT_PATHS.some((path) => request.path.startsWith(path))) return true;

    const cookie = request.cookies?.[CSRF_COOKIE];
    const header = request.header(CSRF_HEADER);
    if (!cookie || !header || cookie !== header) {
      throw new AppError('FORBIDDEN', 'Missing or invalid CSRF token');
    }
    return true;
  }
}
