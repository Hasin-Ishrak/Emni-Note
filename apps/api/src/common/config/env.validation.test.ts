import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.validation';

const base = { DATABASE_URL: 'postgres://x', REDIS_URL: 'redis://x' };

describe('validateEnv', () => {
  it('defaults TRUST_THRESHOLD to 3 and keeps unknown keys', () => {
    const env = validateEnv({ ...base, LOG_LEVEL: 'debug' });
    expect(env.TRUST_THRESHOLD).toBe('3');
    expect(env.LOG_LEVEL).toBe('debug');
  });

  it('rejects a threshold that is not a positive whole number', () => {
    expect(() => validateEnv({ ...base, TRUST_THRESHOLD: '0' })).toThrow(/TRUST_THRESHOLD/);
    expect(() => validateEnv({ ...base, TRUST_THRESHOLD: 'abc' })).toThrow(/TRUST_THRESHOLD/);
    expect(validateEnv({ ...base, TRUST_THRESHOLD: '5' }).TRUST_THRESHOLD).toBe('5');
  });

  it('requires the database and redis urls', () => {
    expect(() => validateEnv({ REDIS_URL: 'redis://x' })).toThrow(/DATABASE_URL/);
  });
});
