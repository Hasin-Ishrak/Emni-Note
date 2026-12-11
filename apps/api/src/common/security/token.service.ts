import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { UserRole } from '@emni/shared';
import { AppError } from '../errors';
import type { JwtRefresh, JwtUser } from '../auth.types';

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function parseTtl(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value.trim());
  if (!match) throw new Error(`Invalid TTL: ${value}`);
  const amount = Number(match[1]);
  const unit = match[2] as 's' | 'm' | 'h' | 'd';
  const multiplier = { s: 1, m: 60, h: 3600, d: 86_400 }[unit];
  return amount * multiplier;
}

@Injectable()
export class TokenService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  private readonly accessTtl: number;
  private readonly refreshTtl: number;

  constructor(config: ConfigService) {
    this.accessSecret = config.getOrThrow<string>('JWT_ACCESS_SECRET');
    this.refreshSecret = config.getOrThrow<string>('JWT_REFRESH_SECRET');
    this.accessTtl = parseTtl(config.get<string>('ACCESS_TOKEN_TTL') ?? '15m');
    this.refreshTtl = parseTtl(config.get<string>('REFRESH_TOKEN_TTL') ?? '7d');
  }

  get refreshTtlSeconds(): number {
    return this.refreshTtl;
  }

  get accessTtlSeconds(): number {
    return this.accessTtl;
  }

  signAccess(userId: string, role: UserRole): string {
    const nowMs = Date.now();
    const now = Math.floor(nowMs / 1000);
    const payload: JwtUser = {
      sub: userId,
      role,
      typ: 'access',
      iat: now,
      iatMs: nowMs,
      exp: now + this.accessTtl,
    };
    return this.sign(payload, this.accessSecret);
  }

  signRefresh(userId: string, role: UserRole, jti: string): string {
    const now = Math.floor(Date.now() / 1000);
    const payload: JwtRefresh = {
      sub: userId,
      role,
      typ: 'refresh',
      jti,
      iat: now,
      exp: now + this.refreshTtl,
    } as JwtRefresh;
    return this.sign(payload, this.refreshSecret);
  }

  verifyAccess(token: string): JwtUser {
    const payload = this.verify<JwtUser>(token, this.accessSecret);
    if (payload.typ !== 'access') throw new AppError('UNAUTHENTICATED');
    return payload;
  }

  verifyRefresh(token: string): JwtRefresh {
    const payload = this.verify<JwtRefresh>(token, this.refreshSecret);
    if (payload.typ !== 'refresh') throw new AppError('UNAUTHENTICATED');
    return payload;
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private sign(payload: object, secret: string): string {
    const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const body = base64url(JSON.stringify(payload));
    const signature = base64url(createHmac('sha256', secret).update(`${header}.${body}`).digest());
    return `${header}.${body}.${signature}`;
  }

  private verify<T extends { exp: number }>(token: string, secret: string): T {
    const parts = token.split('.');
    if (parts.length !== 3) throw new AppError('UNAUTHENTICATED');
    const [header, body, signature] = parts as [string, string, string];
    const expected = base64url(createHmac('sha256', secret).update(`${header}.${body}`).digest());
    const actualBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expected);
    if (
      actualBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(actualBuffer, expectedBuffer)
    ) {
      throw new AppError('UNAUTHENTICATED');
    }
    let payload: T;
    try {
      payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
    } catch {
      throw new AppError('UNAUTHENTICATED');
    }
    if (typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) {
      throw new AppError('UNAUTHENTICATED');
    }
    return payload;
  }
}
