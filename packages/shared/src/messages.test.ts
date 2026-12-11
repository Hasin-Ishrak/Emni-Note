import { describe, expect, it } from 'vitest';
import { COPY_FORBIDDEN_PATTERN, errors, notices } from './messages';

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
    // The queue has no capacity limit any more.
    expect(errors).not.toHaveProperty('QUEUE_FULL');
    expect(errors.INVALID_TRANSITION.status).toBe(409);
    expect(errors.REDIS_UNAVAILABLE.status).toBe(503);
    expect(errors.UNAUTHENTICATED.status).toBe(401);
    // A wrong current password must not look like an expired session to the client.
    expect(errors.INVALID_CURRENT_PASSWORD.status).toBe(400);
  });

  it('carries every failure code the publishing and media flows need', () => {
    for (const code of [
      'ATTACHMENT_TOO_LARGE',
      'ATTACHMENT_TYPE_NOT_ALLOWED',
      'ATTACHMENT_LIMIT_REACHED',
      'ATTACHMENT_UPLOAD_INCOMPLETE',
      'MEDIA_NOT_CONFIGURED',
      'STORAGE_UNAVAILABLE',
      'STORAGE_AUTH_FAILED',
      'STORAGE_RATE_LIMITED',
      'NOTE_CONTENT_INVALID',
      'PUBLISH_TIMEOUT',
      'INVALID_CURRENT_PASSWORD',
    ]) {
      expect(errors, code).toHaveProperty(code);
    }
  });

  it('follows the copy rule: no underscores, hyphens, or dashes in any sentence', () => {
    for (const [code, definition] of Object.entries(errors)) {
      for (const text of [definition.user, definition.admin, definition.hint]) {
        expect(text, code).not.toMatch(COPY_FORBIDDEN_PATTERN);
      }
    }
    for (const [code, notice] of Object.entries(notices)) {
      expect(notice.user, code).not.toMatch(COPY_FORBIDDEN_PATTERN);
      expect(notice.admin, code).not.toMatch(COPY_FORBIDDEN_PATTERN);
    }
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
