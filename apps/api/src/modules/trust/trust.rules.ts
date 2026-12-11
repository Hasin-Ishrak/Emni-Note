import type { UserRole } from '@emni/shared';

export const DEFAULT_TRUST_THRESHOLD = 3;

export interface TrustState {
  trusted: boolean;
  approvedCount: number;
}

export interface TrustChange extends TrustState {
  /** True when this step flipped the writer from reviewed to trusted. */
  becameTrusted: boolean;
  /** True when this step took trust or progress away. */
  lostTrust: boolean;
}

/** Reads TRUST_THRESHOLD; anything missing or not a positive integer means 3. */
export function resolveTrustThreshold(raw: unknown): number {
  const value = typeof raw === 'number' ? raw : Number(raw);
  if (raw === undefined || raw === null || raw === '') return DEFAULT_TRUST_THRESHOLD;
  if (!Number.isInteger(value) || value < 1) return DEFAULT_TRUST_THRESHOLD;
  return value;
}

/**
 * Whether a finished publish job goes live straight away. Trusted writers, moderators,
 * and admins skip review; everyone else waits in the review queue.
 */
export function shouldSkipReview(author: { role: UserRole; trusted: boolean }): boolean {
  return author.trusted || author.role === 'MODERATOR' || author.role === 'ADMIN';
}

/** One more approval. Trust arrives once the count reaches the threshold. */
export function afterApproval(state: TrustState, threshold: number): TrustChange {
  const approvedCount = state.approvedCount + 1;
  const trusted = state.trusted || approvedCount >= threshold;
  return { trusted, approvedCount, becameTrusted: trusted && !state.trusted, lostTrust: false };
}

/** A decline or a hide: trust and progress both start over. */
export function afterStrike(state: TrustState): TrustChange {
  return {
    trusted: false,
    approvedCount: 0,
    becameTrusted: false,
    lostTrust: state.trusted || state.approvedCount > 0,
  };
}
