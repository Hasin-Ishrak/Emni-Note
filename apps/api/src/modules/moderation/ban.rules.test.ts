import { describe, expect, it } from 'vitest';
import { USER_ROLES, type UserRole } from '@emni/shared';
import { canBan, canUnban } from './ban.rules';

const party = (id: string, role: UserRole) => ({ id, role });

describe('canBan', () => {
  it('never lets anyone ban their own account', () => {
    for (const role of USER_ROLES) {
      expect(canBan(party('me', role), party('me', role))).toBe(false);
    }
  });

  it('lets moderators ban writers and readers only', () => {
    const moderator = party('m1', 'MODERATOR');
    expect(canBan(moderator, party('u1', 'AUTHOR'))).toBe(true);
    expect(canBan(moderator, party('u2', 'VIEWER'))).toBe(true);
    expect(canBan(moderator, party('m2', 'MODERATOR'))).toBe(false);
    expect(canBan(moderator, party('a1', 'ADMIN'))).toBe(false);
  });

  it('lets admins ban writers, readers and moderators', () => {
    const admin = party('a1', 'ADMIN');
    expect(canBan(admin, party('u1', 'AUTHOR'))).toBe(true);
    expect(canBan(admin, party('u2', 'VIEWER'))).toBe(true);
    expect(canBan(admin, party('m1', 'MODERATOR'))).toBe(true);
  });

  it('never lets anyone ban an admin', () => {
    for (const role of USER_ROLES) {
      expect(canBan(party('x', role), party('a2', 'ADMIN'))).toBe(false);
    }
  });

  it('never lets writers or readers ban anyone', () => {
    for (const actorRole of ['AUTHOR', 'VIEWER'] as const) {
      for (const targetRole of USER_ROLES) {
        expect(canBan(party('x', actorRole), party('y', targetRole))).toBe(false);
      }
    }
  });
});

describe('canUnban', () => {
  it('follows the ban rule for moderators', () => {
    const moderator = party('m1', 'MODERATOR');
    expect(canUnban(moderator, party('u1', 'AUTHOR'))).toBe(true);
    expect(canUnban(moderator, party('u2', 'VIEWER'))).toBe(true);
    expect(canUnban(moderator, party('m2', 'MODERATOR'))).toBe(false);
    expect(canUnban(moderator, party('a1', 'ADMIN'))).toBe(false);
  });

  it('lets an admin lift any ban on another account', () => {
    const admin = party('a1', 'ADMIN');
    for (const role of USER_ROLES) {
      expect(canUnban(admin, party('other', role))).toBe(true);
    }
    expect(canUnban(admin, admin)).toBe(false);
  });

  it('never lets writers or readers lift a ban', () => {
    expect(canUnban(party('x', 'AUTHOR'), party('y', 'VIEWER'))).toBe(false);
    expect(canUnban(party('x', 'VIEWER'), party('y', 'AUTHOR'))).toBe(false);
  });
});
