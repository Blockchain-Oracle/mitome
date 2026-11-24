// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The fair draw: one set of public rules, run the same way by Mitome's server,
// the public entries page and each person's own receipt (SPEC.md, "Fair draw").
//
// In plain words: after a form closes, the next Midnight block is the dice roll.
// Nobody knows its hash in advance, not the organiser and not Mitome. Every
// entry gets a ticket number from that dice roll, and the lowest numbers win.
// Anyone can redo this from public data and get the same winners.
//
// Browser-safe and light: SHA-256 only (no WebAssembly). The fingerprint the
// contract stores is `ownerActionValue.key(drawDigest(...))`, computed where the
// contract's pure circuits are already loaded (the owner's browser, the server).

import { sha256 } from '@noble/hashes/sha2.js';

/** The dice-roll block is the first block whose timestamp is at least this long after the closing time. */
export const DRAW_DELAY_SECONDS = 60;
/** Most winners a form can have; the draw's digest grows with each one. */
export const MAX_WINNERS = 10_000;

const SEED_TAG = new TextEncoder().encode('mitome:draw');
const RESULT_TAG = new TextEncoder().encode('mitome:draw-result');

/** When the dice-roll block may first appear (Unix seconds). */
export const drawTime = (closesAt: number): number => closesAt + DRAW_DELAY_SECONDS;

/** A field element (a nullifier) as 32 little-endian bytes. */
export function fieldBytes(value: bigint): Uint8Array {
  const out = new Uint8Array(32);
  let v = value;
  for (let i = 0; i < 32; i++) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  if (v !== 0n) throw new Error('A field element must fit in 32 bytes');
  return out;
}

/** The inverse of `fieldBytes`: 32 little-endian bytes back to the field element. */
export function fieldFromBytes(bytes: Uint8Array): bigint {
  if (bytes.length !== 32) throw new Error('A field element is 32 bytes');
  let v = 0n;
  for (let i = 31; i >= 0; i--) v = (v << 8n) | BigInt(bytes[i]!);
  return v;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return a.length - b.length;
}

/** The dice roll: SHA-256("mitome:draw" ‖ the form's contract address ‖ the dice-roll block's hash). */
export function drawSeed(contractAddress: Uint8Array, blockHash: Uint8Array): Uint8Array {
  return sha256(concat(SEED_TAG, contractAddress, blockHash));
}

/** One entry's ticket number: SHA-256(seed ‖ nullifier). Lower numbers win. */
export function ticket(seed: Uint8Array, nullifier: bigint): Uint8Array {
  return sha256(concat(seed, fieldBytes(nullifier)));
}

export interface RankedEntry {
  nullifier: bigint;
  ticket: Uint8Array;
  /** 1 is the lowest ticket number. */
  rank: number;
}

/** Every entry in ticket order (ties, which need a SHA-256 collision, fall back to the nullifier). */
export function rankEntries(seed: Uint8Array, nullifiers: Iterable<bigint>): RankedEntry[] {
  const unique = [...new Set(nullifiers)];
  return unique
    .map((nullifier) => ({ nullifier, ticket: ticket(seed, nullifier) }))
    .sort((a, b) => compareBytes(a.ticket, b.ticket) || (a.nullifier < b.nullifier ? -1 : a.nullifier > b.nullifier ? 1 : 0))
    .map((e, i) => ({ ...e, rank: i + 1 }));
}

export interface DrawResult {
  seed: Uint8Array;
  ranked: RankedEntry[];
  /** The winning nullifiers, in ticket order. */
  winners: bigint[];
}

/** Runs the draw: the `winnerCount` lowest tickets win (everyone wins if there are fewer entries). */
export function runDraw(contractAddress: Uint8Array, blockHash: Uint8Array, nullifiers: Iterable<bigint>, winnerCount: number): DrawResult {
  if (!Number.isInteger(winnerCount) || winnerCount < 1 || winnerCount > MAX_WINNERS) throw new Error('Not a usable number of winners');
  const seed = drawSeed(contractAddress, blockHash);
  const ranked = rankEntries(seed, nullifiers);
  return { seed, ranked, winners: ranked.slice(0, winnerCount).map((e) => e.nullifier) };
}

/**
 * What the contract records, before reduction to a field element:
 * SHA-256("mitome:draw-result" ‖ block hash ‖ winner count (4 bytes, big-endian) ‖ winners sorted by value).
 * Sorting by value (not ticket) means anyone can rebuild it from the winner set alone.
 */
export function drawDigest(blockHash: Uint8Array, winnerCount: number, winners: Iterable<bigint>): Uint8Array {
  const count = new Uint8Array(4);
  new DataView(count.buffer).setUint32(0, winnerCount);
  const sorted = [...winners].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return sha256(concat(RESULT_TAG, blockHash, count, ...sorted.map(fieldBytes)));
}

/** A short, human-checkable label for an entry: the first 8 hex digits of its nullifier's bytes. */
export function entryLabel(nullifier: bigint): string {
  return Array.from(fieldBytes(nullifier).slice(0, 4), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
export function fromHex(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (!/^[0-9a-fA-F]*$/.test(clean) || clean.length % 2) throw new Error('Not hex');
  return Uint8Array.from(clean.match(/../g) ?? [], (b) => parseInt(b, 16));
}
