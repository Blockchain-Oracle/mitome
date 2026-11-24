// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { api, ApiError, type Me, type WorkspaceKeys } from '@/lib/api';

/** The signed-in person, or null when signed out. */
export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: async (): Promise<Me | null> => {
    try {
      return await api<Me>('/api/me');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return null;
      throw err;
    }
  },
  staleTime: 60_000,
});

/**
 * Reads the account again before navigating after sign-in or key setup. Route
 * guards use ensureQueryData, which returns cached data even when it's stale,
 * so merely invalidating would let a guard act on the old answer.
 */
export const refreshMe = (queryClient: QueryClient) => queryClient.fetchQuery({ ...meQuery, staleTime: 0 });

/** The workspace's members and who holds which keys. */
export const workspaceKeysQuery = queryOptions({ queryKey: ['workspace', 'keys'] as const, queryFn: () => api<WorkspaceKeys>('/api/workspace/keys') });
