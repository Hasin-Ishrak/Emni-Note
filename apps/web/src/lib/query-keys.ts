import type { ListAuditQuery, ListNotesQuery, ListPublicNotesQuery, ListUsersQuery } from '@emni/shared';

export const queryKeys = {
  authMe: ['auth', 'me'] as const,
  publicNotes: (params: Partial<ListPublicNotesQuery>) => ['notes', 'public', params] as const,
  publicNote: (id: string) => ['notes', 'public', 'detail', id] as const,
  notes: (params: Partial<ListNotesQuery>) => ['notes', 'mine', params] as const,
  note: (id: string) => ['notes', 'mine', 'detail', id] as const,
  noteStats: (status: string) => ['notes', 'stats', status] as const,
  queue: ['queue'] as const,
  comments: (noteId: string) => ['comments', noteId] as const,
  pendingReviews: (params: { limit: number; cursor?: string }) =>
    ['reviews', 'pending', params] as const,
  users: (params: Partial<ListUsersQuery>) => ['users', params] as const,
  audit: (params: Partial<ListAuditQuery>) => ['audit', params] as const,
  auditActions: ['audit', 'actions'] as const,
  health: ['health', 'ready'] as const,
  /** `GET /dashboard/overview`. Invalidate on any note, queue, review or ban change. */
  dashboardOverview: ['dashboard', 'overview'] as const,
  moderationUsers: (params: Record<string, unknown>) => ['moderation', 'users', params] as const,
};

/** Query keys the queue stream and its mutations keep fresh. */
export const queueKeys = {
  all: ['queue'] as const,
  page: ['queue', 'page'] as const,
  snapshot: ['queue', 'snapshot'] as const,
  batch: ['queue', 'batch'] as const,
};
