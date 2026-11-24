// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { authClient } from '@/lib/auth-client';
import { clearUnlockedKeys } from '@/features/keys/unlocked';

/**
 * Makes another workspace the active one, then reloads (onto `to`, or Home), so everything — forms, claims and
 * that workspace's own key — loads fresh for it.
 */
export async function switchWorkspace(organizationId: string, to = '/home') {
  const { error } = await authClient.organization.setActive({ organizationId });
  if (error) throw new Error(error.message ?? 'Couldn’t switch workspace');
  clearUnlockedKeys();
  window.location.assign(to);
}
