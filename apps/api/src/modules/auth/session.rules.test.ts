import { describe, expect, it } from 'vitest';
import { refreshTokenPredatesPasswordChange, sessionLockKey, streamSessionEnded } from './session.rules';

describe('refreshTokenPredatesPasswordChange', () => {
  const changed = new Date('2026-12-11T10:00:00.000Z');

  it('refuses refresh tokens created before the change', () => {
    expect(refreshTokenPredatesPasswordChange(new Date('2026-12-11T09:59:59.999Z'), changed)).toBe(true);
  });

  it('keeps tokens created at or after the change, or when the password never changed', () => {
    expect(refreshTokenPredatesPasswordChange(changed, changed)).toBe(false);
    expect(refreshTokenPredatesPasswordChange(new Date('2026-12-11T10:00:01Z'), changed)).toBe(false);
    expect(refreshTokenPredatesPasswordChange(new Date('2020-01-01T00:00:00Z'), null)).toBe(false);
  });
});

describe('streamSessionEnded', () => {
  const opened = Date.parse('2026-12-11T10:00:00Z');

  it('ends streams when the password changed after they opened, or the user is gone', () => {
    expect(streamSessionEnded({ passwordChangedAt: new Date(opened + 1) }, opened)).toBe(true);
    expect(streamSessionEnded(undefined, opened)).toBe(true);
  });

  it('keeps streams opened after the last change', () => {
    expect(streamSessionEnded({ passwordChangedAt: new Date(opened - 1) }, opened)).toBe(false);
    expect(streamSessionEnded({ passwordChangedAt: null }, opened)).toBe(false);
  });

  it('uses one lock key per user', () => {
    expect(sessionLockKey('u1')).toBe('session:u1');
  });
});
