'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CSRF_COOKIE, CSRF_HEADER, type ReviewClaimDto } from '@emni/shared';
import { API_BASE, claimReview, errorMessage, isApiError, releaseReview } from '@/lib/api';

export type ReviewClaimState =
  /** Nothing to hold: the note is not waiting for review, or this account cannot moderate. */
  | { status: 'idle' }
  | { status: 'claiming' }
  /** This moderator holds the note; the writer cannot change it. */
  | { status: 'held'; expiresAt: string }
  /** Another moderator has it open right now. */
  | { status: 'taken' }
  /** The claim did not go through for another reason. Reading still works. */
  | { status: 'failed'; message: string };

/*
 * Module level, so one claim survives a StrictMode remount or a quick reopen of
 * the same note, and a release always waits for its claim to land first.
 */
const claims = new Map<string, Promise<ReviewClaimDto>>();
const releaseTimers = new Map<string, number>();

/** Grace before a release, so an immediate remount can keep the claim instead. */
const RELEASE_GRACE_MS = 150;

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${name}=`;
  const match = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return match ? decodeURIComponent(match.slice(prefix.length)) : null;
}

/** Best effort release while the tab closes. The claim also lapses on its own after its time limit. */
function releaseWhileLeaving(noteId: string) {
  const token = readCookie(CSRF_COOKIE);
  if (!token) return;
  try {
    void fetch(`${API_BASE}/moderation/notes/${noteId}/claim`, {
      method: 'DELETE',
      credentials: 'include',
      keepalive: true,
      headers: { Accept: 'application/json', [CSRF_HEADER]: token },
    }).catch(() => undefined);
  } catch {
    // The page is going away; the claim expires by itself.
  }
}

/**
 * Holds a pending note for the moderator who opened it, so the writer cannot
 * change it mid read. Releases it (fire and forget) when the sheet closes
 * without a decision, on unmount, and best effort when the tab closes.
 * A decision clears the claim on the server, so call `markDecided` first.
 */
export function useReviewClaim(noteId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<ReviewClaimState>(
    enabled ? { status: 'claiming' } : { status: 'idle' },
  );
  const decided = useRef(false);

  useEffect(() => {
    if (!enabled) return;

    const refreshPending = () => {
      void queryClient
        .invalidateQueries({ queryKey: ['moderation', 'pending'] }, { cancelRefetch: false })
        .catch(() => undefined);
    };

    // A cleanup that just ran for this note (StrictMode, quick reopen): keep that claim.
    const timer = releaseTimers.get(noteId);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      releaseTimers.delete(noteId);
    }

    let claim = claims.get(noteId);
    if (!claim) {
      claim = claimReview(noteId);
      claims.set(noteId, claim);
    }
    claim.then(
      (result) => {
        setState({ status: 'held', expiresAt: result.expiresAt });
        refreshPending();
      },
      (error: unknown) => {
        claims.delete(noteId);
        if (isApiError(error) && error.code === 'NOTE_IN_REVIEW') setState({ status: 'taken' });
        else setState({ status: 'failed', message: errorMessage(error) });
      },
    );

    const onPageHide = () => {
      if (!decided.current && claims.has(noteId)) releaseWhileLeaving(noteId);
    };
    window.addEventListener('pagehide', onPageHide);

    return () => {
      window.removeEventListener('pagehide', onPageHide);
      if (decided.current) {
        claims.delete(noteId);
        return;
      }
      const id = window.setTimeout(() => {
        releaseTimers.delete(noteId);
        const held = claims.get(noteId);
        claims.delete(noteId);
        if (!held) return;
        held.then(() => releaseReview(noteId)).then(refreshPending, () => undefined);
      }, RELEASE_GRACE_MS);
      releaseTimers.set(noteId, id);
    };
  }, [enabled, noteId, queryClient]);

  /** Call before closing after Approve or Send back: the server already cleared the claim. */
  const markDecided = useCallback(() => {
    decided.current = true;
  }, []);

  return { state: enabled ? state : ({ status: 'idle' } as const), markDecided };
}
