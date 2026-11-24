// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Tickets: proof at the door that you hold a spot, without saying who you are.
//
// A spot is an entry on Midnight: the form's contract records
// `receipts[nullifier] = answer public key`. Only the browser that sent the
// entry holds that answer key's secret half, so a ticket is a fresh signature
// with it over (form, nullifier, time). A scanner checks the signature against
// the key the chain recorded, and that it was made in the last few minutes, so
// a screenshot of the code stops working soon after it was taken. Mitome then
// records the check-in once, so each ticket gets one person in.
import { ed25519 } from '@noble/curves/ed25519.js';
import { concat, fromBase64Url, toBase64Url, utf8 } from './bytes.js';
import type { AnswerKeyPair } from './answers.js';

const TICKET_DOMAIN = utf8.encode('mitome:ticket:v1');
/** A ticket's code re-signs this often on the holder's screen. */
export const TICKET_REFRESH_SECONDS = 20;
/** How old (or how far ahead, for a fast clock) a ticket's code may be when scanned. */
export const TICKET_WINDOW_SECONDS = 180;

export interface TicketCode {
  /** The entry's nullifier, 32 little-endian bytes (as the chain stores it). */
  nullifier: Uint8Array;
  /** Unix seconds when the holder's screen signed it. */
  at: number;
  signature: Uint8Array;
}

function check32(name: string, b: Uint8Array): Uint8Array {
  if (b.length !== 32) throw new Error(`${name} must be 32 bytes`);
  return b;
}

const ticketMessage = (formAddress: Uint8Array, answerPublicKey: Uint8Array, nullifier: Uint8Array, at: number) => {
  const time = new Uint8Array(8);
  new DataView(time.buffer).setBigUint64(0, BigInt(at));
  return concat(TICKET_DOMAIN, check32('formAddress', formAddress), check32('answerPublicKey', answerPublicKey), check32('nullifier', nullifier), time);
};

/** Signs a ticket code on the holder's screen. */
export function signTicket(opts: { formAddress: Uint8Array; answerKey: AnswerKeyPair; nullifier: Uint8Array; at: number }): TicketCode {
  const signature = ed25519.sign(ticketMessage(opts.formAddress, opts.answerKey.publicKey, opts.nullifier, opts.at), opts.answerKey.secretKey);
  return { nullifier: opts.nullifier, at: opts.at, signature };
}

export type TicketCheck = 'valid' | 'expired' | 'bad-signature';

/** Checks a scanned code against the answer key the chain recorded for its nullifier. */
export function verifyTicket(opts: { formAddress: Uint8Array; answerPublicKey: Uint8Array; code: TicketCode; now?: number }): TicketCheck {
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  let ok = false;
  try {
    ok = ed25519.verify(opts.code.signature, ticketMessage(opts.formAddress, opts.answerPublicKey, opts.code.nullifier, opts.code.at), opts.answerPublicKey);
  } catch {
    ok = false;
  }
  if (!ok) return 'bad-signature';
  return Math.abs(now - opts.code.at) > TICKET_WINDOW_SECONDS ? 'expired' : 'valid';
}

/** The code's text form, used in the QR link's fragment: `<nullifier>.<at>.<signature>`. */
export const encodeTicketCode = (code: TicketCode): string => `${toBase64Url(code.nullifier)}.${code.at.toString(36)}.${toBase64Url(code.signature)}`;

/** Parses `<nullifier>.<at>.<signature>`; null if it isn't a ticket code. */
export function decodeTicketCode(text: string): TicketCode | null {
  const parts = text.split('.');
  if (parts.length !== 3) return null;
  try {
    const nullifier = fromBase64Url(parts[0]!);
    const at = parseInt(parts[1]!, 36);
    const signature = fromBase64Url(parts[2]!);
    if (nullifier.length !== 32 || signature.length !== 64 || !Number.isSafeInteger(at) || at <= 0) return null;
    return { nullifier, at, signature };
  } catch {
    return null;
  }
}

/** An answer key's public half, to check a secret key moved from another device belongs to the entry. */
export const answerPublicKeyOf = (secretKey: Uint8Array): Uint8Array => ed25519.getPublicKey(secretKey);
