/** Query keys for My posts. Everything sits under ['notes'], so note events refresh it. */
export const myPostsKeys = {
  page: (query: unknown) => ['notes', 'mine', 'paged', query] as const,
  counts: ['notes', 'mine', 'counts'] as const,
  recent: (limit: number) => ['notes', 'mine', 'recent', limit] as const,
};
