// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Sliding-window counters in memory. Nothing about the caller is stored
// beyond the window, and nothing is written to the database.
const windows = new Map<string, number[]>();

/** Records one hit for `key`; false when `limit` hits already happened in the last `windowMs`. */
export function allow(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const recent = (windows.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    windows.set(key, recent);
    return false;
  }
  recent.push(now);
  windows.set(key, recent);
  return true;
}

// Forget idle keys.
setInterval(() => {
  const now = Date.now();
  for (const [key, hits] of windows) if (hits.every((t) => now - t > 60 * 60_000)) windows.delete(key);
}, 10 * 60_000).unref();
