// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Owner lists: one normal form per entry, so "Ada@Example.com " on the
// owner's spreadsheet and "ada@example.com" from a sign-in code match. The
// owner's browser and the checker both hash entries after this step.
export type ListKind = 'email' | 'account' | 'wallet';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HANDLE = /^[a-z0-9._-]{1,64}$/;
const ADDRESS = /^0x[0-9a-f]{40}$/;

/** The normal form of a list entry, or null if it isn't a valid one. */
export function normalizeListEntry(kind: ListKind, raw: string): string | null {
  const v = raw.trim().toLowerCase();
  switch (kind) {
    case 'email':
      return EMAIL.test(v) ? v : null;
    case 'account': {
      // "@ada", "ada", or a profile URL's last segment.
      const handle = v.replace(/^https?:\/\/[^/]+\//, '').replace(/^@/, '').replace(/\/$/, '');
      return HANDLE.test(handle) ? handle : null;
    }
    case 'wallet':
      return ADDRESS.test(v) ? v : null;
  }
}

/** The domain part of an email, for "work email at…" checks. */
export const emailDomain = (email: string) => email.trim().toLowerCase().split('@')[1] ?? '';
