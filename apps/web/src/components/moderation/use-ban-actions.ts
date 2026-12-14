'use client';

import {
  useMutation,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { toast } from 'sonner';
import type { ApiNotice, PublicUserDto, UserRole } from '@emni/shared';
import { banUser, errorHint, errorMessage, isAbortError, unbanUser } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { queryKeys } from '@/lib/query-keys';

/** Whoever a ban dialog is about. Role and ban state are unknown when we only have a note's writer. */
export interface BanTarget {
  id: string;
  name: string;
  email?: string | null;
  role?: UserRole | null;
  bannedAt?: string | null;
  banReason?: string | null;
  bannedBy?: { id: string | null; name: string } | null;
}

/** Every cached list or record that can hold a person: the People table, admin Users, lookups. */
const PEOPLE_KEYS: QueryKey[] = [['moderation', 'users'], ['users']];

type BanPatch = Pick<PublicUserDto, 'bannedAt' | 'banReason' | 'bannedBy'>;

function isUser(value: unknown): value is PublicUserDto {
  return (
    typeof value === 'object' && value !== null && typeof (value as PublicUserDto).id === 'string'
  );
}

/** Applies `patch` to the person wherever the value holds them: a single record or a page of rows. */
export function patchPerson(old: unknown, userId: string, patch: Partial<PublicUserDto>): unknown {
  if (typeof old !== 'object' || old === null) return old;
  if (isUser(old)) return old.id === userId ? { ...old, ...patch } : old;
  const page = old as { data?: unknown };
  if (Array.isArray(page.data)) {
    let changed = false;
    const data = page.data.map((row: unknown) => {
      if (isUser(row) && row.id === userId) {
        changed = true;
        return { ...row, ...patch };
      }
      return row;
    });
    return changed ? { ...page, data } : old;
  }
  return old;
}

async function applyEverywhere(
  queryClient: QueryClient,
  userId: string,
  patch: Partial<PublicUserDto>,
): Promise<() => void> {
  await Promise.all(PEOPLE_KEYS.map((queryKey) => queryClient.cancelQueries({ queryKey })));
  const snapshots = PEOPLE_KEYS.flatMap((queryKey) => queryClient.getQueriesData({ queryKey }));
  for (const queryKey of PEOPLE_KEYS) {
    queryClient.setQueriesData({ queryKey }, (old: unknown) => patchPerson(old, userId, patch));
  }
  return () => {
    for (const [key, data] of snapshots) queryClient.setQueryData(key, data);
  };
}

function settle(queryClient: QueryClient) {
  for (const queryKey of [...PEOPLE_KEYS, ['audit'], queryKeys.dashboardOverview]) {
    void queryClient
      .invalidateQueries({ queryKey }, { cancelRefetch: false })
      .catch(() => undefined);
  }
}

function toastNotice(notice: ApiNotice | undefined, fallback: string, tone: 'success' | 'info') {
  const text = notice?.text ?? fallback;
  if ((notice?.tone ?? tone) === 'success') toast.success(text);
  else toast(text);
}

interface BanVariables {
  target: BanTarget;
  message: string;
}

/**
 * Ban and Unban with an optimistic flip: the row changes the moment the
 * moderator confirms, then settles on the server's answer. A refusal rolls the
 * row back and says why.
 */
export function useBanActions() {
  const queryClient = useQueryClient();
  const { user: me } = useAuth();

  const ban = useMutation({
    mutationFn: ({ target, message }: BanVariables) => banUser(target.id, message),
    onMutate: async ({ target, message }) => {
      const patch: BanPatch = {
        bannedAt: new Date().toISOString(),
        banReason: message.trim(),
        bannedBy: me ? { id: me.id, name: me.name } : null,
      };
      const rollback = await applyEverywhere(queryClient, target.id, patch);
      return { rollback };
    },
    onSuccess: ({ user, notice }) => {
      for (const queryKey of PEOPLE_KEYS) {
        queryClient.setQueriesData({ queryKey }, (old: unknown) => patchPerson(old, user.id, user));
      }
      toastNotice(notice, 'Account banned. It can only read now.', 'info');
    },
    onError: (error, _variables, context) => {
      context?.rollback();
      if (isAbortError(error)) return;
      toast.error(errorMessage(error), { description: errorHint(error) });
    },
    onSettled: () => settle(queryClient),
  });

  const unban = useMutation({
    mutationFn: (target: BanTarget) => unbanUser(target.id),
    onMutate: async (target) => {
      const patch: BanPatch = { bannedAt: null, banReason: null, bannedBy: null };
      const rollback = await applyEverywhere(queryClient, target.id, patch);
      return { rollback };
    },
    onSuccess: ({ user, notice }) => {
      for (const queryKey of PEOPLE_KEYS) {
        queryClient.setQueriesData({ queryKey }, (old: unknown) => patchPerson(old, user.id, user));
      }
      toastNotice(notice, 'Ban lifted. The account can write again.', 'success');
    },
    onError: (error, _variables, context) => {
      context?.rollback();
      if (isAbortError(error)) return;
      toast.error(errorMessage(error), { description: errorHint(error) });
    },
    onSettled: () => settle(queryClient),
  });

  return { ban, unban };
}
