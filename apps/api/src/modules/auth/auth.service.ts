import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type {
  ChangePasswordInput,
  LoginInput,
  PasswordChangedDto,
  PublicUserDto,
  RegisterInput,
  UpdateProfileInput,
} from '@emni/shared';
import { DatabaseService } from '../../database/database.module';
import { refreshTokens, users, type UserRow } from '../../database/schema';
import { AppError } from '../../common/errors';
import { AuditService } from '../audit/audit.service';
import { TokenService } from '../../common/security/token.service';
import type { AuthenticatedUser } from '../../common/auth.types';
import { banner, resolvePublicUser, toPublicUser } from './auth.mapper';
import { refreshTokenPredatesPasswordChange, sessionLockKey } from './session.rules';
import { DEFAULT_TIMEZONE, deriveTimezone } from '../../common/timezone/derive-timezone';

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
          timezone: DEFAULT_TIMEZONE,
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

    return { user: toPublicUser(row, null), tokens };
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

    return { user: await resolvePublicUser(this.database.db, row), tokens };
  }

  async refresh(presented: string | undefined, meta: RequestMeta): Promise<AuthSession> {
    if (!presented) throw new AppError('UNAUTHENTICATED');

    const payload = this.tokens.verifyRefresh(presented);
    const tokenHash = this.tokens.hash(presented);
    const now = new Date();

    return this.database.db.transaction(async (tx) => {
      // Same lock as changePassword: a rotation either lands before the change (and is
      // revoked by it) or after it (and is refused below).
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${sessionLockKey(payload.sub)}))`);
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
      if (refreshTokenPredatesPasswordChange(found.token.createdAt, found.user.passwordChangedAt)) {
        await tx.update(refreshTokens).set({ revokedAt: now }).where(eq(refreshTokens.id, found.token.id));
        throw new AppError('UNAUTHENTICATED');
      }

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
        createdAt: now,
      });

      return {
        user: await resolvePublicUser(tx, found.user),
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
    const [row] = await this.database.db
      .select({ user: users, bannerName: banner.name })
      .from(users)
      .leftJoin(banner, eq(banner.id, users.bannedBy))
      .where(eq(users.id, userId))
      .limit(1);
    if (!row) throw new AppError('NOT_FOUND');
    return toPublicUser(row.user, row.bannerName);
  }

  async updateProfile(user: AuthenticatedUser, input: UpdateProfileInput): Promise<PublicUserDto> {
    const [current] = await this.database.db
      .select()
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    if (!current) throw new AppError('NOT_FOUND');

    const blankToNull = (value: string): string | null => (value === '' ? null : value);
    const updates: Partial<
      Pick<
        UserRow,
        | 'name'
        | 'timezone'
        | 'phone'
        | 'address'
        | 'city'
        | 'country'
        | 'bio'
        | 'profession'
        | 'details'
        | 'updatedAt'
      >
    > = {
      updatedAt: new Date(),
    };
    if (input.name !== undefined) updates.name = input.name;
    if (input.phone !== undefined) updates.phone = input.phone;
    if (input.address !== undefined) updates.address = input.address;
    if (input.city !== undefined) updates.city = blankToNull(input.city);
    if (input.country !== undefined) updates.country = blankToNull(input.country);
    if (input.bio !== undefined) updates.bio = input.bio;
    if (input.profession !== undefined) updates.profession = input.profession;
    if (input.details !== undefined) updates.details = input.details;

    // Timezone is always derived from the stored address, never taken from the client.
    const derived = deriveTimezone({
      city: updates.city !== undefined ? updates.city : current.city,
      country: updates.country !== undefined ? updates.country : current.country,
    });
    updates.timezone = derived.timezone;

    const [row] = await this.database.db
      .update(users)
      .set(updates)
      .where(eq(users.id, user.id))
      .returning();
    if (!row) throw new AppError('NOT_FOUND');

    const fields = Object.keys(input);

    await this.audit.record({
      actor: { id: row.id, role: row.role },
      action: 'user.profile_updated',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'user.profile_updated',
      message: 'Profile updated.',
      entityType: 'user',
      entityId: row.id,
      metadata: {
        fields,
        ...(current.timezone !== row.timezone
          ? { timezone: { from: current.timezone, to: row.timezone, source: derived.source } }
          : {}),
      },
    });

    return resolvePublicUser(this.database.db, row);
  }

  /**
   * Changes the password after checking the current one. Every refresh token is
   * revoked; the session that made the request gets a fresh refresh token (minted after
   * the change) so it stays signed in.
   */
  async changePassword(
    user: AuthenticatedUser,
    input: ChangePasswordInput,
    presentedRefresh: string | undefined,
    meta: RequestMeta = { ip: null, userAgent: null },
  ): Promise<PasswordChangedDto & { accessToken: string; refreshToken: string | null }> {
    const [row] = await this.database.db
      .select()
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    if (!row) throw new AppError('NOT_FOUND');

    const valid = await verify(row.passwordHash, input.currentPassword).catch(() => false);
    if (!valid) {
      await this.audit.record({
        actor: { id: row.id, role: row.role },
        action: 'user.password_changed',
        outcome: 'FAILURE',
        severity: 'WARN',
        messageCode: 'INVALID_CURRENT_PASSWORD',
        message: 'Password change refused because the current password was wrong.',
        entityType: 'user',
        entityId: row.id,
      });
      throw new AppError('INVALID_CURRENT_PASSWORD');
    }

    const passwordHash = await hash(input.newPassword);
    const keepHash = presentedRefresh ? this.tokens.hash(presentedRefresh) : null;
    const now = new Date();

    const { revoked, refreshToken } = await this.database.db.transaction(async (tx) => {
      // Serialised with refresh rotation, so no token minted concurrently survives.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${sessionLockKey(user.id)}))`);
      await tx
        .update(users)
        .set({ passwordHash, passwordChangedAt: now, updatedAt: now })
        .where(eq(users.id, user.id));

      const all = await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(
          and(eq(refreshTokens.userId, user.id), isNull(refreshTokens.revokedAt), gt(refreshTokens.expiresAt, now)),
        )
        .returning({ id: refreshTokens.id, tokenHash: refreshTokens.tokenHash });

      const kept = keepHash ? all.some((token) => token.tokenHash === keepHash) : false;
      let fresh: string | null = null;
      if (kept) {
        fresh = this.tokens.signRefresh(row.id, row.role, randomUUID());
        await tx.insert(refreshTokens).values({
          userId: row.id,
          tokenHash: this.tokens.hash(fresh),
          expiresAt: new Date(now.getTime() + this.tokens.refreshTtlSeconds * 1000),
          ip: meta.ip,
          userAgent: meta.userAgent,
          createdAt: now,
        });
      }
      return { revoked: all.filter((token) => token.tokenHash !== keepHash), refreshToken: fresh };
    });

    await this.audit.record({
      actor: { id: row.id, role: row.role },
      action: 'user.password_changed',
      outcome: 'SUCCESS',
      severity: 'INFO',
      messageCode: 'user.password_changed',
      message: 'Password changed. Other sessions were signed out.',
      entityType: 'user',
      entityId: row.id,
      metadata: { signedOutSessions: revoked.length, keptCurrentSession: Boolean(refreshToken) },
    });

    return {
      signedOutSessions: revoked.length,
      refreshToken,
      // Issued after password_changed_at, so this session's access token stays valid.
      accessToken: this.tokens.signAccess(row.id, row.role),
    };
  }

  private async issueSession(user: UserRow, meta: RequestMeta): Promise<SessionTokens> {
    const jti = randomUUID();
    const refreshToken = this.tokens.signRefresh(user.id, user.role, jti);
    const accessToken = this.tokens.signAccess(user.id, user.role);

    const now = new Date();
    await this.database.db.insert(refreshTokens).values({
      userId: user.id,
      tokenHash: this.tokens.hash(refreshToken),
      expiresAt: new Date(now.getTime() + this.tokens.refreshTtlSeconds * 1000),
      ip: meta.ip,
      userAgent: meta.userAgent,
      // API clock, the same one password_changed_at uses.
      createdAt: now,
    });

    return { accessToken, refreshToken };
  }
}
