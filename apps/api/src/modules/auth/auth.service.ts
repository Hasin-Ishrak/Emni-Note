import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { LoginInput, PublicUserDto, RegisterInput, UpdateProfileInput } from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { refreshTokens, users, type UserRow } from '../../database/schema';
import { AppError } from '../../common/errors';
import { AuditService } from '../audit/audit.service';
import { TokenService } from '../../common/security/token.service';
import type { AuthenticatedUser } from '../../common/auth.types';
import { toPublicUser } from './auth.mapper';

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthSession {
  user: PublicUserDto;
  tokens: SessionTokens;
}

/**
 * A valid argon2id hash of a throwaway value. Verified when the email is unknown so
 * login latency does not reveal whether an account exists.
 */
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$srBYAMYKRXxfv3uyoTU7Gg$kLuIr6ItKJvwgWpAM1IfGDvfg0r9pU4CW+1IqmJTuYg';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === '23505'
  );
}

@Injectable()
export class AuthService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly tokens: TokenService,
  ) {}

  async register(input: RegisterInput, meta: RequestMeta): Promise<AuthSession> {
    const passwordHash = await hash(input.password);

    let row: UserRow;
    try {
      const [created] = await this.database.db
        .insert(users)
        .values({
          email: input.email,
          passwordHash,
          name: input.name,
          role: 'AUTHOR',
          timezone: input.timezone,
        })
        .returning();
      if (!created) throw new AppError('INTERNAL');
      row = created;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('CONFLICT', 'An account with this email already exists');
      }
      throw error;
    }

    const tokens = await this.issueSession(row, meta);

    await this.audit.record({
      actor: { id: row.id, role: row.role },
      action: 'auth.register',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'auth.register',
      message: 'Account created.',
      entityType: 'user',
      entityId: row.id,
      metadata: { email: row.email, role: row.role },
    });

    return { user: toPublicUser(row), tokens };
  }

  async login(input: LoginInput, meta: RequestMeta): Promise<AuthSession> {
    const [row] = await this.database.db
      .select()
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);

    const passwordHash = row?.passwordHash ?? DUMMY_PASSWORD_HASH;
    const valid = await verify(passwordHash, input.password).catch(() => false);

    if (!row || !valid) {
      await this.audit.record({
        actor: row ? { id: row.id, role: row.role } : null,
        action: 'auth.login_failed',
        outcome: 'FAILURE',
        severity: 'WARN',
        messageCode: 'UNAUTHENTICATED',
        message: 'Login attempt rejected.',
        entityType: 'user',
        ...(row ? { entityId: row.id } : {}),
        metadata: { email: input.email, reason: 'invalid_credentials' },
      });
      // Same error for unknown email and wrong password.
      throw new AppError('UNAUTHENTICATED');
    }

    const tokens = await this.issueSession(row, meta);

    await this.audit.record({
      actor: { id: row.id, role: row.role },
      action: 'auth.login',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'auth.login',
      message: 'Signed in.',
      entityType: 'user',
      entityId: row.id,
      metadata: { email: row.email },
    });

    return { user: toPublicUser(row), tokens };
  }

  async refresh(presented: string | undefined, meta: RequestMeta): Promise<AuthSession> {
    if (!presented) throw new AppError('UNAUTHENTICATED');

    const payload = this.tokens.verifyRefresh(presented);
    const tokenHash = this.tokens.hash(presented);
    const now = new Date();

    return this.database.db.transaction(async (tx) => {
      const [found] = await tx
        .select({ token: refreshTokens, user: users })
        .from(refreshTokens)
        .innerJoin(users, eq(users.id, refreshTokens.userId))
        .where(
          and(
            eq(refreshTokens.tokenHash, tokenHash),
            isNull(refreshTokens.revokedAt),
            gt(refreshTokens.expiresAt, now),
          ),
        )
        .limit(1)
        .for('update');

      if (!found || found.user.id !== payload.sub) throw new AppError('UNAUTHENTICATED');

      await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(eq(refreshTokens.id, found.token.id));

      const jti = randomUUID();
      const refreshToken = this.tokens.signRefresh(found.user.id, found.user.role, jti);
      const accessToken = this.tokens.signAccess(found.user.id, found.user.role);

      await tx.insert(refreshTokens).values({
        userId: found.user.id,
        tokenHash: this.tokens.hash(refreshToken),
        expiresAt: new Date(now.getTime() + this.tokens.refreshTtlSeconds * 1000),
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return {
        user: toPublicUser(found.user),
        tokens: { accessToken, refreshToken },
      };
    });
  }

  async logout(user: AuthenticatedUser, presented: string | undefined): Promise<void> {
    if (presented) {
      try {
        this.tokens.verifyRefresh(presented);
        await this.database.db
          .update(refreshTokens)
          .set({ revokedAt: new Date() })
          .where(
            and(
              eq(refreshTokens.tokenHash, this.tokens.hash(presented)),
              eq(refreshTokens.userId, user.id),
              isNull(refreshTokens.revokedAt),
            ),
          );
      } catch {
        // An invalid or already-revoked refresh token still logs the user out.
      }
    }

    await this.audit.record({
      actor: { id: user.id, role: user.role },
      action: 'auth.logout',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'auth.logout',
      message: 'Signed out.',
      entityType: 'user',
      entityId: user.id,
      metadata: { refreshTokenPresented: Boolean(presented) },
    });
  }

  async me(userId: string): Promise<PublicUserDto> {
    const [row] = await this.database.db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!row) throw new AppError('NOT_FOUND');
    return toPublicUser(row);
  }

  async updateProfile(user: AuthenticatedUser, input: UpdateProfileInput): Promise<PublicUserDto> {
    const updates: Partial<
      Pick<
        UserRow,
        | 'name'
        | 'timezone'
        | 'passwordHash'
        | 'phone'
        | 'address'
        | 'bio'
        | 'profession'
        | 'details'
        | 'updatedAt'
      >
    > = {
      updatedAt: new Date(),
    };
    if (input.name !== undefined) updates.name = input.name;
    if (input.timezone !== undefined) updates.timezone = input.timezone;
    if (input.password !== undefined) updates.passwordHash = await hash(input.password);
    if (input.phone !== undefined) updates.phone = input.phone;
    if (input.address !== undefined) updates.address = input.address;
    if (input.bio !== undefined) updates.bio = input.bio;
    if (input.profession !== undefined) updates.profession = input.profession;
    if (input.details !== undefined) updates.details = input.details;

    const [row] = await this.database.db
      .update(users)
      .set(updates)
      .where(eq(users.id, user.id))
      .returning();
    if (!row) throw new AppError('NOT_FOUND');

    const fields = Object.keys(input).filter((key) => key !== 'password');

    await this.audit.record({
      actor: { id: row.id, role: row.role },
      action: 'user.profile_updated',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'user.profile_updated',
      message: 'Profile updated.',
      entityType: 'user',
      entityId: row.id,
      metadata: { fields },
    });

    return toPublicUser(row);
  }

  private async issueSession(user: UserRow, meta: RequestMeta): Promise<SessionTokens> {
    const jti = randomUUID();
    const refreshToken = this.tokens.signRefresh(user.id, user.role, jti);
    const accessToken = this.tokens.signAccess(user.id, user.role);

    await this.database.db.insert(refreshTokens).values({
      userId: user.id,
      tokenHash: this.tokens.hash(refreshToken),
      expiresAt: new Date(Date.now() + this.tokens.refreshTtlSeconds * 1000),
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return { accessToken, refreshToken };
  }
}
