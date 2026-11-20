// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// JSON-safe forms of the values that cross the network (passes, keys). Bigints
// travel as decimal strings and bytes as lowercase hex. Browser-safe.
import type { Pass } from '../contract/managed/form/contract/index.js';

export const toHexString = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

export function fromHexString(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0 || /[^0-9a-f]/i.test(clean)) throw new Error('not a hex string');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export interface WirePoint {
  x: string;
  y: string;
}

export interface WirePass {
  rules: string;
  nullifierSeed: string;
  expiry: string;
  checker: string;
  signature: { announcement: WirePoint; response: string };
}

export const pointToWire = (p: { x: bigint; y: bigint }): WirePoint => ({ x: p.x.toString(), y: p.y.toString() });
export const pointFromWire = (p: WirePoint): { x: bigint; y: bigint } => ({ x: BigInt(p.x), y: BigInt(p.y) });

export const passToWire = (pass: Pass): WirePass => ({
  rules: toHexString(pass.rules),
  nullifierSeed: toHexString(pass.nullifierSeed),
  expiry: pass.expiry.toString(),
  checker: pass.checker.toString(),
  signature: { announcement: pointToWire(pass.signature.announcement), response: pass.signature.response.toString() },
});

export const passFromWire = (w: WirePass): Pass => ({
  rules: fromHexString(w.rules),
  nullifierSeed: fromHexString(w.nullifierSeed),
  expiry: BigInt(w.expiry),
  checker: BigInt(w.checker),
  signature: { announcement: pointFromWire(w.signature.announcement), response: BigInt(w.signature.response) },
});
