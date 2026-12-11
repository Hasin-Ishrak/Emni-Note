/**
 * Session rules shared by refresh, password change and the SSE streams. Every time
 * compared here is written by the API (JS clock), never by the database default.
 */

/** A refresh token minted before the last password change is dead. */
export function refreshTokenPredatesPasswordChange(
  tokenCreatedAt: Date,
  passwordChangedAt: Date | null | undefined,
): boolean {
  return Boolean(passwordChangedAt) && tokenCreatedAt.getTime() < passwordChangedAt!.getTime();
}

/**
 * An open stream belongs to a session that has ended when the account is gone or the
 * password changed after the stream opened.
 */
export function streamSessionEnded(
  row: { passwordChangedAt: Date | null } | null | undefined,
  openedAtMs: number,
): boolean {
  if (!row) return true;
  return Boolean(row.passwordChangedAt) && row.passwordChangedAt!.getTime() > openedAtMs;
}

/** Advisory lock key that serialises refresh rotation and password change per user. */
export function sessionLockKey(userId: string): string {
  return `session:${userId}`;
}
