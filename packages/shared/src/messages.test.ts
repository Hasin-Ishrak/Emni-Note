import { describe, expect, it } from 'vitest';
import { errors, notices } from './messages';

describe('message catalog', () => {
  it('gives every error a status, a user sentence, an admin sentence, and a hint', () => {
    for (const [code, definition] of Object.entries(errors)) {
      expect(definition.status, code).toBeGreaterThanOrEqual(400);
      expect(definition.status, code).toBeLessThanOrEqual(599);
      expect(definition.user.length, code).toBeGreaterThan(15);
      expect(definition.admin.length, code).toBeGreaterThan(10);
      expect(definition.hint.length, code).toBeGreaterThan(5);
      expect(['INFO', 'WARN', 'ERROR']).toContain(definition.severity);
    }
  });

  it('keeps the specific codes the UI depends on', () => {
    expect(errors.QUEUE_FULL.status).toBe(409);
    expect(errors.QUEUE_FULL.user).toContain('10');
    expect(errors.INVALID_TRANSITION.status).toBe(409);
    expect(errors.REDIS_UNAVAILABLE.status).toBe(503);
    expect(errors.UNAUTHENTICATED.status).toBe(401);
  });

  it('never leaks implementation detail into the user sentence', () => {
    for (const [code, definition] of Object.entries(errors)) {
      expect(definition.user, code).not.toMatch(/select |postgres|redis|bullmq|stack trace|SQL/i);
    }
  });

  it('gives every notice a tone and both audiences a sentence', () => {
    for (const [code, notice] of Object.entries(notices)) {
      expect(['success', 'info']).toContain(notice.tone);
      expect(notice.user.length, code).toBeGreaterThan(5);
      expect(notice.admin.length, code).toBeGreaterThan(5);
    }
  });
});
