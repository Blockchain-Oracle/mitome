// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// The owner's keys for this page's lifetime, read once from this device's store.
import type { VaultContents } from '@mitome/crypto';
import { recallKeys } from './device-store';

let cached: { userId: string; contents: VaultContents } | null = null;

export async function unlockedKeys(userId: string): Promise<VaultContents | null> {
  if (cached?.userId === userId) return cached.contents;
  const contents = await recallKeys(userId);
  cached = contents ? { userId, contents } : null;
  return contents;
}

export function setUnlockedKeys(userId: string, contents: VaultContents) {
  cached = { userId, contents };
}

export function clearUnlockedKeys() {
  cached = null;
}
