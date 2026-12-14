'use client';

import { useQuery } from '@tanstack/react-query';
import type { PublicUserDto } from '@emni/shared';
import { getModerationUsersPage } from '@/lib/api';

/** Cache key for one person, under the People prefix so a ban refreshes it. */
export const accountLookupKey = (userId: string) => ['moderation', 'users', 'one', userId] as const;

/**
 * Finds a note's writer in the People list, for their role and ban state.
 * A note only carries the writer's id and name, so we search by name and
 * match the id. Null when they cannot be found; the server still decides.
 */
export function useAccountLookup(
  author: { id: string; name: string } | null | undefined,
  enabled = true,
) {
  return useQuery<PublicUserDto | null>({
    queryKey: accountLookupKey(author?.id ?? 'none'),
    enabled: enabled && Boolean(author),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      if (!author) return null;
      const page = await getModerationUsersPage({ q: author.name, page: 1, perPage: 50 }, signal);
      return page.data.find((person) => person.id === author.id) ?? null;
    },
  });
}
