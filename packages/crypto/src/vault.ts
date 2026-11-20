// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// An owner's keys, kept so that Mitome's server holds them only as ciphertext.
//
// - Each person has a vault: their X25519 key (answers are sealed to its public
//   half) and their Jubjub signing key (owner actions on forms they publish).
// - The vault is encrypted with a recovery key: 32 random bytes shown once at
//   sign-up as 14 groups of Crockford base32, saved like a password manager
//   secret. 256 random bits need no slow KDF; HKDF binds the key to the user.
// - A workspace secret (shared by teammates) is sealed to each member's X25519
//   key with the sealed box, so the server never sees it.
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { concat, fromBase64Url, fromUtf8, toBase64Url, utf8 } from './bytes.js';
import { open, seal } from './sealed-box.js';

const VAULT_INFO = 'mitome:vault:v1';
const VAULT_VERSION = 1;
const NONCE = 24;
const WORKSPACE_INFO = 'mitome:workspace-secret:v1';

// --- Recovery key ----------------------------------------------------------

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const RECOVERY_BYTES = 32;
const CHECKSUM_BYTES = 3; // 24 bits: catches typos, and makes 280 bits = 56 symbols exactly
const GROUP = 4;

function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += CROCKFORD[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += CROCKFORD[(value << (5 - bits)) & 31];
  return out;
}

function unbase32(text: string): Uint8Array {
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const c of text) {
    const v = CROCKFORD.indexOf(c);
    if (v < 0) throw new Error('Not a recovery key');
    value = (value << 5) | v;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Uint8Array.from(out);
}

const checksum = (key: Uint8Array) => sha256(concat(utf8.encode('mitome:recovery'), key)).subarray(0, CHECKSUM_BYTES);

export const newRecoveryKey = (): Uint8Array => randomBytes(RECOVERY_BYTES);

/** "ABCD-EFGH-…": 14 groups of 4, easy to read aloud and to paste. */
export function formatRecoveryKey(key: Uint8Array): string {
  if (key.length !== RECOVERY_BYTES) throw new Error('A recovery key is 32 bytes');
  return base32(concat(key, checksum(key))).match(new RegExp(`.{1,${GROUP}}`, 'g'))!.join('-');
}

/** Reads a recovery key as typed or pasted: any case, spaces or dashes, O for 0 and I/L for 1. */
export function parseRecoveryKey(text: string): Uint8Array {
  const clean = text.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  const bytes = unbase32(clean);
  if (bytes.length !== RECOVERY_BYTES + CHECKSUM_BYTES) throw new Error('A recovery key has 56 characters');
  const key = bytes.subarray(0, RECOVERY_BYTES);
  const sum = bytes.subarray(RECOVERY_BYTES);
  const expected = checksum(key);
  if (!sum.every((b, i) => b === expected[i])) throw new Error('That recovery key has a typo');
  return key.slice();
}

// --- Vault ----------------------------------------------------------------

export interface VaultContents {
  /** X25519 secret key: answers to this person's forms are sealed to its public half. */
  boxSecretKey: Uint8Array;
  /** Jubjub Schnorr signing key (a scalar) for owner actions on forms they publish. */
  signingKey: bigint;
}

const vaultKey = (recoveryKey: Uint8Array, userId: string) => hkdf(sha256, recoveryKey, utf8.encode(userId), utf8.encode(VAULT_INFO), 32);

/** Encrypts a person's keys with their recovery key. The result is what the server stores. */
export function sealVault(contents: VaultContents, recoveryKey: Uint8Array, userId: string): Uint8Array {
  const json = utf8.encode(JSON.stringify({ v: 1, box: toBase64Url(contents.boxSecretKey), sign: contents.signingKey.toString() }));
  const nonce = randomBytes(NONCE);
  const aad = concat(utf8.encode(VAULT_INFO), utf8.encode(userId));
  return concat(Uint8Array.of(VAULT_VERSION), nonce, xchacha20poly1305(vaultKey(recoveryKey, userId), nonce, aad).encrypt(json));
}

/** Decrypts a vault. Throws if the recovery key is wrong or the vault was altered. */
export function openVault(sealed: Uint8Array, recoveryKey: Uint8Array, userId: string): VaultContents {
  if (sealed[0] !== VAULT_VERSION) throw new Error('Unknown vault version');
  const nonce = sealed.subarray(1, 1 + NONCE);
  const aad = concat(utf8.encode(VAULT_INFO), utf8.encode(userId));
  let plain: Uint8Array;
  try {
    plain = xchacha20poly1305(vaultKey(recoveryKey, userId), nonce, aad).decrypt(sealed.subarray(1 + NONCE));
  } catch {
    throw new Error('That recovery key does not open this vault');
  }
  const parsed = JSON.parse(fromUtf8.decode(plain)) as { v: number; box: string; sign: string };
  return { boxSecretKey: fromBase64Url(parsed.box), signingKey: BigInt(parsed.sign) };
}

// --- Workspace secret ------------------------------------------------------

/** Seals a workspace's shared secret to its members' X25519 keys (at most 8 per box). */
export const sealWorkspaceSecret = (secret: Uint8Array, memberKeys: readonly Uint8Array[], workspaceId: string): Uint8Array =>
  seal(secret, memberKeys, { info: WORKSPACE_INFO, context: utf8.encode(workspaceId) });

export const openWorkspaceSecret = (box: Uint8Array, boxSecretKey: Uint8Array, workspaceId: string): Uint8Array =>
  open(box, boxSecretKey, { info: WORKSPACE_INFO, context: utf8.encode(workspaceId) });

// --- Owner lists -------------------------------------------------------------

/** A new list's salt; stored with the list, sent to the owner's browser for hashing. */
export const newListSalt = (): Uint8Array => randomBytes(32);

/** HMAC-SHA256(salt, normalised entry): what a list stores instead of the entry. */
export const listEntryHash = (salt: Uint8Array, normalizedEntry: string): Uint8Array =>
  hmac(sha256, salt, utf8.encode(`mitome:list:${normalizedEntry}`));
