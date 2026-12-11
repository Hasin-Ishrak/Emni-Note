import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TRUST_THRESHOLD,
  afterApproval,
  afterStrike,
  resolveTrustThreshold,
  shouldSkipReview,
} from './trust.rules';

describe('trust rules', () => {
  it('reads the threshold with a safe default of 3', () => {
    expect(DEFAULT_TRUST_THRESHOLD).toBe(3);
    expect(resolveTrustThreshold(undefined)).toBe(3);
    expect(resolveTrustThreshold('')).toBe(3);
    expect(resolveTrustThreshold('5')).toBe(5);
    expect(resolveTrustThreshold(2)).toBe(2);
    expect(resolveTrustThreshold('0')).toBe(3);
    expect(resolveTrustThreshold('-1')).toBe(3);
    expect(resolveTrustThreshold('2.5')).toBe(3);
    expect(resolveTrustThreshold('many')).toBe(3);
  });

  it('sends only untrusted authors and viewers to review', () => {
    expect(shouldSkipReview({ role: 'AUTHOR', trusted: false })).toBe(false);
    expect(shouldSkipReview({ role: 'AUTHOR', trusted: true })).toBe(true);
    expect(shouldSkipReview({ role: 'MODERATOR', trusted: false })).toBe(true);
    expect(shouldSkipReview({ role: 'ADMIN', trusted: false })).toBe(true);
    expect(shouldSkipReview({ role: 'VIEWER', trusted: false })).toBe(false);
  });

  it('grants trust exactly when approvals reach the threshold', () => {
    let state = { trusted: false, approvedCount: 0 };
    const first = afterApproval(state, 3);
    expect(first).toMatchObject({ trusted: false, approvedCount: 1, becameTrusted: false });
    state = afterApproval(first, 3);
    expect(state).toMatchObject({ trusted: false, approvedCount: 2 });
    const third = afterApproval(state, 3);
    expect(third).toMatchObject({ trusted: true, approvedCount: 3, becameTrusted: true });
    const fourth = afterApproval(third, 3);
    expect(fourth).toMatchObject({ trusted: true, approvedCount: 4, becameTrusted: false });
  });

  it('a threshold of 1 trusts after the first approval', () => {
    expect(afterApproval({ trusted: false, approvedCount: 0 }, 1).becameTrusted).toBe(true);
  });

  it('resets trust and progress on a decline or hide', () => {
    expect(afterStrike({ trusted: true, approvedCount: 7 })).toEqual({
      trusted: false,
      approvedCount: 0,
      becameTrusted: false,
      lostTrust: true,
    });
    expect(afterStrike({ trusted: false, approvedCount: 2 }).lostTrust).toBe(true);
    expect(afterStrike({ trusted: false, approvedCount: 0 }).lostTrust).toBe(false);
  });
});
