// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Which account sign-ins the checker can run (it needs each provider's OAuth app).
// The editor marks the rest "not set up" so a form never asks for a check that would fail.
import { queryOptions, useQuery } from '@tanstack/react-query';
import { CHECKER_URL } from '@/lib/api';

export type AccountProvider = 'github' | 'discord' | 'x';
export const PROVIDER_NAMES: Record<AccountProvider, string> = { github: 'GitHub', discord: 'Discord', x: 'X' };

export const providersQuery = queryOptions({
  queryKey: ['checker', 'providers'],
  queryFn: async (): Promise<Record<AccountProvider, boolean>> => {
    const res = await fetch(`${CHECKER_URL}/v1/providers`);
    if (!res.ok) throw new Error('The checker is unreachable');
    return ((await res.json()) as { accounts: Record<AccountProvider, boolean> }).accounts;
  },
  staleTime: 5 * 60_000,
});

/** Set-up providers; while unknown (loading or unreachable), assume all are, as before. */
export function useAccountProviders(): Record<AccountProvider, boolean> & { any: boolean } {
  const { data } = useQuery(providersQuery);
  const p = data ?? { github: true, discord: true, x: true };
  return { ...p, any: p.github || p.discord || p.x };
}
