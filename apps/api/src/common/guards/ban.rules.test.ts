import { describe, expect, it } from 'vitest';
import { isRefusedWhileBanned } from './ban.rules';

describe('isRefusedWhileBanned', () => {
  const bannedAt = new Date('2026-12-01T10:00:00Z');

  it('never refuses an account that is not banned', () => {
    for (const method of ['GET', 'POST', 'PATCH', 'PUT', 'DELETE']) {
      expect(isRefusedWhileBanned({ method, bannedAt: null, allowWhileBanned: false })).toBe(false);
      expect(isRefusedWhileBanned({ method, bannedAt: undefined, allowWhileBanned: false })).toBe(false);
    }
  });

  it('lets a banned account read', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS', 'get']) {
      expect(isRefusedWhileBanned({ method, bannedAt, allowWhileBanned: false })).toBe(false);
    }
  });

  it('refuses every write from a banned account', () => {
    for (const method of ['POST', 'PATCH', 'PUT', 'DELETE', 'post']) {
      expect(isRefusedWhileBanned({ method, bannedAt, allowWhileBanned: false })).toBe(true);
    }
  });

  it('keeps account self service open while banned', () => {
    for (const method of ['POST', 'PATCH']) {
      expect(isRefusedWhileBanned({ method, bannedAt, allowWhileBanned: true })).toBe(false);
    }
  });
});
