// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Binary values travel as base64url in JSON; keys and hashes as hex.
import { z } from 'zod';
import { fromBase64Url, fromHex } from '@mitome/crypto';

export const base64url = (maxBytes: number) =>
  z
    .string()
    .max(Math.ceil((maxBytes * 4) / 3) + 4)
    .regex(/^[A-Za-z0-9_-]*$/, 'Expected base64url')
    .transform((s, ctx) => {
      try {
        return fromBase64Url(s);
      } catch {
        ctx.addIssue({ code: 'custom', message: 'Expected base64url' });
        return z.NEVER;
      }
    });

export const hex32 = z
  .string()
  .regex(/^[0-9a-f]{64}$/, 'Expected 32 bytes of lowercase hex')
  .transform((s) => fromHex(s));

/** A Jubjub point as decimal strings. */
export const point = z.object({ x: z.string().regex(/^\d{1,80}$/), y: z.string().regex(/^\d{1,80}$/) });
export const pointToBigints = (p: { x: string; y: string }) => ({ x: BigInt(p.x), y: BigInt(p.y) });

/** A Jubjub Schnorr signature as JSON. */
export const signatureJson = z.object({ announcement: point, response: z.string().regex(/^\d{1,80}$/) });
export const signatureFromJson = (s: z.infer<typeof signatureJson>) => ({ announcement: pointToBigints(s.announcement), response: BigInt(s.response) });

/** A field element (nullifier) as a decimal string. */
export const fieldText = z.string().regex(/^\d{1,80}$/, 'Expected a decimal field element');
