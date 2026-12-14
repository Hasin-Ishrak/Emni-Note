import { describe, expect, it } from 'vitest';
import { COPY_FORBIDDEN_PATTERN, USER_ROLES, type UserRole } from '@emni/shared';
import {
  BAN_BLOCK_REASONS,
  banBlock,
  banBlockReason,
  banMessageLine,
  banStatusLine,
  canBan,
  firstName,
} from './ban-rules';

const moderator = { id: 'mod', role: 'MODERATOR' as const };
const admin = { id: 'adm', role: 'ADMIN' as const };
const subject = (role: UserRole, id = `user-${role}`) => ({ id, role });

describe('who can ban whom', () => {
  it('lets a moderator ban writers and readers only', () => {
    expect(canBan(moderator, subject('AUTHOR'))).toBe(true);
    expect(canBan(moderator, subject('VIEWER'))).toBe(true);
    expect(banBlock(moderator, subject('MODERATOR'))).toBe('MODERATOR');
    expect(banBlock(moderator, subject('ADMIN'))).toBe('ADMIN');
  });

  it('lets an admin also ban moderators, but never another admin', () => {
    expect(canBan(admin, subject('AUTHOR'))).toBe(true);
    expect(canBan(admin, subject('VIEWER'))).toBe(true);
    expect(canBan(admin, subject('MODERATOR'))).toBe(true);
    expect(banBlock(admin, subject('ADMIN'))).toBe('ADMIN');
  });

  it('never lets anyone ban themselves', () => {
    expect(banBlock(moderator, { id: 'mod', role: 'MODERATOR' })).toBe('SELF');
    expect(banBlock(admin, { id: 'adm', role: 'ADMIN' })).toBe('SELF');
    expect(banBlock(admin, { id: 'adm' })).toBe('SELF');
  });

  it('refuses authors, viewers and signed out visitors', () => {
    for (const role of ['AUTHOR', 'VIEWER'] as const) {
      for (const target of USER_ROLES) {
        expect(banBlock({ id: 'me', role }, subject(target))).toBe('NOT_MODERATOR');
      }
    }
    expect(banBlock(null, subject('AUTHOR'))).toBe('NOT_MODERATOR');
  });

  it('pauses moderation for a banned moderator', () => {
    expect(banBlock({ ...admin, bannedAt: '2026-12-11T10:00:00Z' }, subject('AUTHOR'))).toBe(
      'READ_ONLY',
    );
  });

  it('leaves an unknown role to the server', () => {
    expect(canBan(moderator, { id: 'writer' })).toBe(true);
  });

  it('explains every refusal in plain words', () => {
    expect(banBlockReason(moderator, subject('AUTHOR'))).toBeNull();
    expect(banBlockReason(moderator, subject('ADMIN'))).toBe(BAN_BLOCK_REASONS.ADMIN);
    for (const line of Object.values(BAN_BLOCK_REASONS)) {
      expect(line).not.toMatch(COPY_FORBIDDEN_PATTERN);
      expect(line.endsWith('.')).toBe(true);
    }
  });
});

describe('ban status copy', () => {
  it('reads Active, or when and by whom', () => {
    expect(banStatusLine({ bannedAt: null })).toBe('Active');
    expect(
      banStatusLine({ bannedAt: '2026-12-11T10:00:00Z', bannedBy: { id: 'm', name: 'Maya' } }),
    ).toBe('Banned 11 Dec 2026 by Maya');
    expect(banStatusLine({ bannedAt: '2026-12-11T10:00:00Z', bannedBy: null })).toBe(
      'Banned 11 Dec 2026',
    );
  });

  it('shows the message, or says none was left', () => {
    expect(banMessageLine('  Please read the guidelines.  ')).toBe(
      'Message: Please read the guidelines.',
    );
    expect(banMessageLine('')).toBe('No message was left.');
    expect(banMessageLine(null)).toBe('No message was left.');
  });

  it('keeps names warm and short', () => {
    expect(firstName('Maya Rahman')).toBe('Maya');
    expect(firstName('  Rafi ')).toBe('Rafi');
  });
});
