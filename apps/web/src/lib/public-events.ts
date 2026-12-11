'use client';

/**
 * Public announcements: the global `GET /events/public` stream (every signed in
 * role) plus a tiny shared store for the notification bell and the feed pill.
 *
 * One EventSource is shared by every component that calls usePublicEvents, so
 * the bell in the header and the pill on the feed never open two streams.
 * The store lives at module level (useSyncExternalStore), so no provider is needed.
 */
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import type { NotesAnnouncedEvent } from '@emni/shared';
import { API_BASE, type AnnouncementDto } from './api';
import type { SseConnection } from './sse';

export type Announcement = AnnouncementDto;

export type AnnouncementListener = (announcement: Announcement) => void;

interface PublicEventsState {
  /** Newest first, deduplicated by id. */
  items: Announcement[];
  /** Epoch ms of the last "Mark all as read". */
  readAt: number;
  connection: SseConnection;
  /** Whose read marker is loaded, so two accounts on one browser keep their own. */
  userId: string | null;
}

const MAX_ITEMS = 30;
const READ_KEY_PREFIX = 'emni.announcements.readAt';
const RETRY_START_MS = 3000;
const RETRY_MAX_MS = 15_000;

let state: PublicEventsState = { items: [], readAt: 0, connection: 'closed', userId: null };
const subscribers = new Set<() => void>();
const listeners = new Set<AnnouncementListener>();

function setState(patch: Partial<PublicEventsState>) {
  state = { ...state, ...patch };
  for (const notify of subscribers) notify();
}

function subscribe(notify: () => void) {
  subscribers.add(notify);
  return () => {
    subscribers.delete(notify);
  };
}

const getSnapshot = () => state;
const serverSnapshot: PublicEventsState = {
  items: [],
  readAt: 0,
  connection: 'closed',
  userId: null,
};
const getServerSnapshot = () => serverSnapshot;

function timeOf(announcement: Pick<NotesAnnouncedEvent, 'at'>): number {
  const value = Date.parse(announcement.at);
  return Number.isNaN(value) ? 0 : value;
}

function isAnnouncement(value: unknown): value is NotesAnnouncedEvent {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Partial<NotesAnnouncedEvent>;
  return (
    typeof record.count === 'number' && Array.isArray(record.notes) && typeof record.at === 'string'
  );
}

/** Merges announcements into the store, newest first, without duplicates. */
export function mergeAnnouncements(incoming: Announcement[]): void {
  if (incoming.length === 0) return;
  const byId = new Map<string, Announcement>();
  for (const item of [...incoming, ...state.items]) {
    if (!byId.has(item.id)) byId.set(item.id, item);
  }
  const items = Array.from(byId.values())
    .sort((a, b) => timeOf(b) - timeOf(a))
    .slice(0, MAX_ITEMS);
  setState({ items });
}

function readKey(userId: string) {
  return `${READ_KEY_PREFIX}.${userId}`;
}

function loadReadAt(userId: string): number {
  try {
    const raw = window.localStorage.getItem(readKey(userId));
    const value = raw ? Number(raw) : 0;
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
}

/** Marks every announcement up to now as read, and remembers it in localStorage. */
export function markAllAnnouncementsRead(): void {
  const newest = state.items[0] ? timeOf(state.items[0]) : 0;
  const readAt = Math.max(Date.now(), newest);
  if (state.userId) {
    try {
      window.localStorage.setItem(readKey(state.userId), String(readAt));
    } catch {
      // Private mode or full storage: the marker still holds for this tab.
    }
  }
  setState({ readAt });
}

/** Unread announcements, given the store state. */
export function unreadCount(snapshot: Pick<PublicEventsState, 'items' | 'readAt'>): number {
  return snapshot.items.filter((item) => timeOf(item) > snapshot.readAt).length;
}

/** "1 new note" / "5 new notes". */
export function newNotesLabel(count: number): string {
  return count === 1 ? '1 new note' : `${count} new notes`;
}

export function isUnread(announcement: Announcement, readAt: number): boolean {
  return timeOf(announcement) > readAt;
}

/* -------------------------------------------------------------------------- */
/* Shared EventSource, reference counted                                       */
/* -------------------------------------------------------------------------- */

let refCount = 0;
let source: EventSource | null = null;
let retryTimer: number | null = null;
let retryDelay = RETRY_START_MS;

function handleAnnounced(event: MessageEvent<string>) {
  let payload: unknown;
  try {
    payload = event.data ? (JSON.parse(event.data) as unknown) : null;
  } catch {
    return;
  }
  if (!isAnnouncement(payload)) return;
  const id = event.lastEventId || `${payload.at}:${payload.count}`;
  const announcement: Announcement = { ...payload, type: 'notes.announced', id };
  const known = state.items.some((item) => item.id === id);
  mergeAnnouncements([announcement]);
  if (known) return;
  for (const listener of listeners) {
    try {
      listener(announcement);
    } catch {
      // A broken listener must not stop the others.
    }
  }
}

function open() {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;
  if (source || refCount === 0) return;
  setState({ connection: state.connection === 'closed' ? 'connecting' : 'reconnecting' });

  const next = new EventSource(`${API_BASE}/events/public`, { withCredentials: true });
  source = next;

  next.onopen = () => {
    retryDelay = RETRY_START_MS;
    setState({ connection: 'open' });
  };

  next.onerror = () => {
    next.close();
    if (source === next) source = null;
    if (refCount === 0) return;
    setState({ connection: 'reconnecting' });
    const delay = retryDelay;
    retryDelay = Math.min(Math.round(delay * 1.7), RETRY_MAX_MS);
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      open();
    }, delay);
  };

  next.addEventListener('ready', () => setState({ connection: 'open' }));
  next.addEventListener('heartbeat', () => {
    if (state.connection !== 'open') setState({ connection: 'open' });
  });
  next.addEventListener('notes.announced', (raw) => {
    if (raw instanceof MessageEvent) handleAnnounced(raw as MessageEvent<string>);
  });
}

function close() {
  if (retryTimer !== null) {
    window.clearTimeout(retryTimer);
    retryTimer = null;
  }
  source?.close();
  source = null;
  retryDelay = RETRY_START_MS;
  setState({ connection: 'closed' });
}

/* -------------------------------------------------------------------------- */
/* Hooks                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Keeps the shared public stream open while mounted, for a signed in user.
 * Pass the user id (or null when signed out: nothing is opened).
 * `onAnnounced` runs once for every new live announcement.
 */
export function usePublicEvents(
  userId: string | null | undefined,
  onAnnounced?: AnnouncementListener,
): PublicEventsState {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const callback = useRef(onAnnounced);

  useEffect(() => {
    callback.current = onAnnounced;
  }, [onAnnounced]);

  // Load this user's read marker once per user.
  useEffect(() => {
    if (!userId) return;
    if (state.userId === userId) return;
    setState({ userId, readAt: loadReadAt(userId), items: [] });
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const listener: AnnouncementListener = (announcement) => callback.current?.(announcement);
    listeners.add(listener);
    refCount += 1;
    open();
    return () => {
      listeners.delete(listener);
      refCount = Math.max(0, refCount - 1);
      if (refCount === 0) close();
    };
  }, [userId]);

  return snapshot;
}

/** Store state plus helpers for the bell. Does not open the stream by itself. */
export function useAnnouncements() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const markAllRead = useCallback(() => markAllAnnouncementsRead(), []);
  return {
    items: snapshot.items,
    readAt: snapshot.readAt,
    connection: snapshot.connection,
    unread: unreadCount(snapshot),
    markAllRead,
  };
}
