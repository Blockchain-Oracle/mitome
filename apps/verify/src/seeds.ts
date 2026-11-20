// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Nullifier seeds: what makes "one answer per person" hold across browsers.
// A seed is a keyed hash of the verified identity and the form, so:
// - the same person always gets the same seed for a form, and therefore the
//   same nullifier: a second pass (new browser, lost pass) can't answer twice;
// - the checker never needs to remember who it verified;
// - nobody without the checker's key can compute a seed from an identity,
//   and seeds for two forms can't be linked.
import { hkdf } from '@noble/hashes/hkdf.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { fromHex, toHex } from '@mitome/crypto';
import { env } from './env.js';

/** Strongest identity first: when a form checks several, the seed comes from the first that passed. */
export const SEED_PRIORITY = ['passport', 'account', 'email', 'wallet'] as const;
export type SeedKind = (typeof SEED_PRIORITY)[number];

const enc = new TextEncoder();
const seedKey = hkdf(sha256, enc.encode(env.MITOME_CHECKER_SIGNING_KEY), undefined, enc.encode('mitome:checker:seed-key:v1'), 32);

export function seedFor(kind: SeedKind, identity: string, formAddress: string): string {
  return toHex(hmac(sha256, seedKey, enc.encode(`mitome:seed:v1|${formAddress}|${kind}|${identity}`)));
}

/** The seed a pass carries: the highest-priority identity that passed, else none (the person's own secret). */
export function chooseSeed(seeds: Record<string, string>): Uint8Array | null {
  for (const kind of SEED_PRIORITY) if (seeds[kind]) return fromHex(seeds[kind]!);
  return null;
}

/** Keyed hash for short-lived values (email codes, nonces) so they aren't stored in the clear. */
export const secretDigest = (value: string) => toHex(hmac(sha256, seedKey, enc.encode(`mitome:checker:digest|${value}`)));
