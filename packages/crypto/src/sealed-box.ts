// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// A multi-recipient sealed box: one message encrypted so that any of up to 8
// X25519 keys can open it. Adapted from midnight-examples/examples/voting
// src/crypto.ts (Apache-2.0), which seals ballots to admin keys:
//
//   header      = version ‖ ephPub ‖ n
//   aad         = header ‖ context          (binds the box to where it belongs)
//   contentKey  = 32 random bytes
//   body        = XChaCha20-Poly1305(contentKey, nonce, aad)(plaintext)
//   per recipient i:
//     kek_i     = HKDF-SHA256(X25519(eph, key_i), salt = ephPub ‖ key_i, info, 32)
//     wrap_i    = fingerprint(key_i) ‖ nonce_i ‖ XChaCha20-Poly1305(kek_i, nonce_i, aad)(contentKey)
//
// Wire format (version 1):
//   0x01 ‖ ephPub(32) ‖ n(1) ‖ n × [fp(8) ‖ nonce(24) ‖ wrap(48)] ‖ nonce(24) ‖ body
//
// Changes from the voting example: a free-length plaintext; an 8-byte key
// fingerprint per wrap, so a recipient tries only its own wrap (the recipient
// keys are public on chain anyway); `info` is chosen per use, so an answer box
// can never be read as a key-share box or the other way round.
import { x25519 } from '@noble/curves/ed25519.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { concat, equalBytes, utf8 } from './bytes.js';

const VERSION = 1;
const KEY = 32;
const NONCE = 24;
const TAG = 16;
const FINGERPRINT = 8;
const WRAP = FINGERPRINT + NONCE + KEY + TAG;
const HEADER = 1 + KEY + 1;

/** The most keys one box can be sealed to (a form holds at most 8 answer keys). */
export const MAX_RECIPIENTS = 8;

/** An X25519 key pair; the public half is what others seal to. */
export type BoxKeyPair = { secretKey: Uint8Array; publicKey: Uint8Array };

export const newBoxKeyPair = (): BoxKeyPair => x25519.keygen();
export const boxPublicKey = (secretKey: Uint8Array): Uint8Array => x25519.getPublicKey(secretKey);

/** 8 bytes of SHA-256 over a public key: which wrap belongs to whom. */
export const keyFingerprint = (publicKey: Uint8Array): Uint8Array => sha256(concat(utf8.encode('mitome:key'), publicKey)).subarray(0, FINGERPRINT);

/**
 * Whether anything can be sealed to this key. Low-order X25519 keys give an
 * all-zero shared secret, so noble refuses them; one probe is enough.
 */
export function isUsableBoxKey(key: Uint8Array): boolean {
  if (key.length !== KEY) return false;
  try {
    x25519.getSharedSecret(x25519.utils.randomSecretKey(), key);
    return true;
  } catch {
    return false;
  }
}

const kek = (shared: Uint8Array, ephPub: Uint8Array, recipient: Uint8Array, info: string) =>
  hkdf(sha256, shared, concat(ephPub, recipient), utf8.encode(info), KEY);

export interface SealOptions {
  /** Domain label, such as "mitome:answer:v1". Opening needs the same one. */
  info: string;
  /** Bytes the box is bound to (where it belongs). Opening needs the same ones. */
  context: Uint8Array;
}

/** Seals `plaintext` to every key in `recipients` (1 to 8 usable X25519 keys). */
export function seal(plaintext: Uint8Array, recipients: readonly Uint8Array[], { info, context }: SealOptions): Uint8Array {
  if (recipients.length === 0 || recipients.length > MAX_RECIPIENTS) throw new Error(`Seal to 1 to ${MAX_RECIPIENTS} keys`);
  for (const r of recipients) if (!isUsableBoxKey(r)) throw new Error('A recipient key is not usable');
  const contentKey = randomBytes(KEY);
  const eph = x25519.utils.randomSecretKey();
  const ephPub = x25519.getPublicKey(eph);
  const header = concat(Uint8Array.of(VERSION), ephPub, Uint8Array.of(recipients.length));
  const aad = concat(header, context);
  const wraps = recipients.map((recipient) => {
    const nonce = randomBytes(NONCE);
    const key = kek(x25519.getSharedSecret(eph, recipient), ephPub, recipient, info);
    return concat(keyFingerprint(recipient), nonce, xchacha20poly1305(key, nonce, aad).encrypt(contentKey));
  });
  const nonce = randomBytes(NONCE);
  const body = xchacha20poly1305(contentKey, nonce, aad).encrypt(plaintext);
  return concat(header, ...wraps, nonce, body);
}

/** Opens a box with one recipient's secret key. Throws if it isn't theirs or was altered. */
export function open(box: Uint8Array, secretKey: Uint8Array, { info, context }: SealOptions): Uint8Array {
  if (box.length < HEADER + WRAP + NONCE + TAG || box[0] !== VERSION) throw new Error('Not a Mitome sealed box');
  const ephPub = box.subarray(1, 1 + KEY);
  const n = box[1 + KEY]!;
  if (n === 0 || n > MAX_RECIPIENTS) throw new Error('Not a Mitome sealed box');
  const bodyStart = HEADER + n * WRAP;
  if (box.length < bodyStart + NONCE + TAG) throw new Error('Not a Mitome sealed box');
  const aad = concat(box.subarray(0, HEADER), context);
  const publicKey = x25519.getPublicKey(secretKey);
  const fp = keyFingerprint(publicKey);
  const key = kek(x25519.getSharedSecret(secretKey, ephPub), ephPub, publicKey, info);
  for (let i = 0; i < n; i++) {
    const wrap = box.subarray(HEADER + i * WRAP, HEADER + (i + 1) * WRAP);
    if (!equalBytes(wrap.subarray(0, FINGERPRINT), fp)) continue;
    const nonce = wrap.subarray(FINGERPRINT, FINGERPRINT + NONCE);
    let contentKey: Uint8Array;
    try {
      contentKey = xchacha20poly1305(key, nonce, aad).decrypt(wrap.subarray(FINGERPRINT + NONCE));
    } catch {
      continue;
    }
    const bodyNonce = box.subarray(bodyStart, bodyStart + NONCE);
    return xchacha20poly1305(contentKey, bodyNonce, aad).decrypt(box.subarray(bodyStart + NONCE));
  }
  throw new Error('This box was not sealed to your key, or it was altered');
}

/** The fingerprints of the keys a box was sealed to, without opening it. */
export function recipientsOf(box: Uint8Array): Uint8Array[] {
  const n = box[1 + KEY] ?? 0;
  return Array.from({ length: Math.min(n, MAX_RECIPIENTS) }, (_, i) => box.slice(HEADER + i * WRAP, HEADER + i * WRAP + FINGERPRINT));
}
