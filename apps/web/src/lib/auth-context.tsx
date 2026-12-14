'use client';

import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { LoginInput, PublicUserDto, RegisterInput, UserRole } from '@emni/shared';
import { getMe, loginRequest, logoutRequest, refreshRequest, registerRequest } from './api';
import { queryKeys } from './query-keys';

interface AuthContextValue {
  user: PublicUserDto | null;
  role: UserRole | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isAuthor: boolean;
  /**
   * True while a moderator has banned this account: it can sign in and read,
   * but every write (notes, queue, images, comments, likes, shares, moderation)
   * is refused with USER_BANNED. Gate write UI on this.
   */
  isBanned: boolean;
  login: (input: LoginInput) => Promise<PublicUserDto>;
  register: (input: RegisterInput) => Promise<PublicUserDto>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  /** Refetches `/auth/me`, for example after a ban or unban arrives. */
  reloadUser: () => Promise<void>;
  hasRole: (...roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const meQuery = useQuery({
    queryKey: queryKeys.authMe,
    queryFn: ({ signal }) => getMe(signal),
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const user = meQuery.data ?? null;

  const setUser = useCallback(
    (next: PublicUserDto | null) => {
      queryClient.setQueryData(queryKeys.authMe, next);
    },
    [queryClient],
  );

  const fetchAndStoreUser = useCallback(async (): Promise<PublicUserDto> => {
    const next = await getMe();
    setUser(next);
    return next;
  }, [setUser]);

  const login = useCallback(
    async (input: LoginInput): Promise<PublicUserDto> => {
      await loginRequest(input);
      return fetchAndStoreUser();
    },
    [fetchAndStoreUser],
  );

  const register = useCallback(
    async (input: RegisterInput): Promise<PublicUserDto> => {
      await registerRequest(input);
      return fetchAndStoreUser();
    },
    [fetchAndStoreUser],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await logoutRequest();
    } finally {
      setUser(null);
      queryClient.removeQueries({ queryKey: ['notes'] });
      queryClient.removeQueries({ queryKey: queryKeys.queue });
      queryClient.removeQueries({ queryKey: ['users'] });
      queryClient.removeQueries({ queryKey: ['audit'] });
      queryClient.removeQueries({ queryKey: ['reviews'] });
      queryClient.removeQueries({ queryKey: ['moderation'] });
      queryClient.removeQueries({ queryKey: queryKeys.dashboardOverview });
    }
  }, [queryClient, setUser]);

  const refresh = useCallback(async (): Promise<void> => {
    await refreshRequest();
    await fetchAndStoreUser();
  }, [fetchAndStoreUser]);

  const reloadUser = useCallback(async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.authMe }, { cancelRefetch: false });
  }, [queryClient]);

  const hasRole = useCallback(
    (...roles: UserRole[]): boolean => {
      if (!user) return false;
      return roles.includes(user.role);
    },
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      role: user?.role ?? null,
      isLoading: meQuery.isPending,
      isAuthenticated: Boolean(user),
      isAdmin: user?.role === 'ADMIN',
      isAuthor: user?.role === 'AUTHOR',
      isBanned: Boolean(user?.bannedAt),
      login,
      register,
      logout,
      refresh,
      reloadUser,
      hasRole,
    }),
    [user, meQuery.isPending, login, register, logout, refresh, reloadUser, hasRole],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
