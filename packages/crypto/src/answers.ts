// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// What happens to an answer between the person's browser and the owner's:
//
// 1. The browser makes a one-time Ed25519 "answer key". Its public half is the
//    `answerKey` argument of submitChecked/submitOpen, so the chain records
//    nullifier -> answer key.
// 2. The answers are padded and sealed to the form's answer keys (read from the
//    chain), bound to the form's address and to this answer key, so the box
//    can't be moved to another form or another receipt.
// 3. The answer key signs the box. Anyone can then check that a stored box is
//    the one the person sent: the signature verifies against the key the chain
//    recorded. Mitome stores the box but can't read, alter or forge it.
// 4. The person keeps the answer key's secret half; signing a deletion request
//    with it proves the answer is theirs without saying who they are.
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { concat, fromUtf8, utf8 } from './bytes.js';
import { open, seal } from './sealed-box.js';

const ANSWER_INFO = 'mitome:answer:v1';
const SIGNATURE_DOMAIN = utf8.encode('mitome:answer-signature:v1');
const DELETION_DOMAIN = utf8.encode('mitome:answer-deletion:v1');
const REBUILD_DOMAIN = utf8.encode('mitome:answer-rebuild:v1');
const CLAIM_INFO = 'mitome:claim:v1';
const CLAIM_DOMAIN = utf8.encode('mitome:claim-signature:v1');
/** Plaintexts are padded to a multiple of this, so stored size hides answer length. */
export const PAD_TO = 256;
/** How long a signed deletion request stays valid. */
export const DELETION_WINDOW_SECONDS = 300;

export type AnswerKeyPair = { secretKey: Uint8Array; publicKey: Uint8Array };

export const newAnswerKeyPair = (): AnswerKeyPair => ed25519.keygen();

function bytes32(name: string, b: Uint8Array): Uint8Array {
  if (b.length !== 32) throw new Error(`${name} must be 32 bytes`);
  return b;
}

/** JSON → length-prefixed, zero-padded bytes. */
export function encodeAnswerPayload(payload: unknown): Uint8Array {
  const json = utf8.encode(JSON.stringify(payload));
  const size = Math.max(PAD_TO, Math.ceil((4 + json.length) / PAD_TO) * PAD_TO);
  const out = new Uint8Array(size);
  new DataView(out.buffer).setUint32(0, json.length);
  out.set(json, 4);
  return out;
}

export function decodeAnswerPayload(bytes: Uint8Array): unknown {
  if (bytes.length < 4) throw new Error('Answer payload is too short');
  const length = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
  if (4 + length > bytes.length) throw new Error('Answer payload length is wrong');
  return JSON.parse(fromUtf8.decode(bytes.subarray(4, 4 + length)));
}

const answerContext = (formAddress: Uint8Array, answerPublicKey: Uint8Array) =>
  concat(bytes32('formAddress', formAddress), bytes32('answerPublicKey', answerPublicKey));

export interface SealedAnswer {
  /** The sealed box (store this). */
  box: Uint8Array;
  /** Ed25519 signature by the answer key over the box. */
  signature: Uint8Array;
}

/** Seals and signs a person's answers. Runs in their browser. */
export function sealAnswer(
  payload: unknown,
  opts: { formAddress: Uint8Array; answerKey: AnswerKeyPair; recipients: readonly Uint8Array[] },
): SealedAnswer {
  const box = seal(encodeAnswerPayload(payload), opts.recipients, {
    info: ANSWER_INFO,
    context: answerContext(opts.formAddress, opts.answerKey.publicKey),
  });
  return { box, signature: ed25519.sign(signedAnswerMessage(opts.formAddress, box), opts.answerKey.secretKey) };
}

/** Opens an answer with one of the form's answer secret keys. Runs in the owner's browser. */
export function openAnswer(box: Uint8Array, opts: { formAddress: Uint8Array; answerPublicKey: Uint8Array; secretKey: Uint8Array }): unknown {
  const plain = open(box, opts.secretKey, { info: ANSWER_INFO, context: answerContext(opts.formAddress, opts.answerPublicKey) });
  return decodeAnswerPayload(plain);
}

const signedAnswerMessage = (formAddress: Uint8Array, box: Uint8Array) => concat(SIGNATURE_DOMAIN, bytes32('formAddress', formAddress), sha256(box));

/** Whether `box` is exactly what the holder of `answerPublicKey` sent. Runs on the server and in the owner's browser. */
export function verifyAnswer(opts: { formAddress: Uint8Array; answerPublicKey: Uint8Array; box: Uint8Array; signature: Uint8Array }): boolean {
  try {
    return ed25519.verify(opts.signature, signedAnswerMessage(opts.formAddress, opts.box), opts.answerPublicKey);
  } catch {
    return false;
  }
}

// --- Files ------------------------------------------------------------------

const FILE_INFO = 'mitome:file:v1';
/** Files are padded to a multiple of this, so stored size only roughly shows the original. */
export const FILE_PAD_TO = 4096;

/**
 * A file answer: the file's name, type and bytes, sealed like the answers and
 * bound to the same form and answer key. The answers JSON refers to it by the
 * id the server returns.
 */
export function sealFile(
  file: { name: string; type: string; bytes: Uint8Array },
  opts: { formAddress: Uint8Array; answerKey: AnswerKeyPair; recipients: readonly Uint8Array[] },
): Uint8Array {
  const header = utf8.encode(JSON.stringify({ name: file.name, type: file.type, size: file.bytes.length }));
  const size = Math.ceil((4 + header.length + file.bytes.length) / FILE_PAD_TO) * FILE_PAD_TO;
  const plain = new Uint8Array(size);
  new DataView(plain.buffer).setUint32(0, header.length);
  plain.set(header, 4);
  plain.set(file.bytes, 4 + header.length);
  return seal(plain, opts.recipients, { info: FILE_INFO, context: answerContext(opts.formAddress, opts.answerKey.publicKey) });
}

export function openFile(
  box: Uint8Array,
  opts: { formAddress: Uint8Array; answerPublicKey: Uint8Array; secretKey: Uint8Array },
): { name: string; type: string; bytes: Uint8Array } {
  const plain = open(box, opts.secretKey, { info: FILE_INFO, context: answerContext(opts.formAddress, opts.answerPublicKey) });
  const headerLength = new DataView(plain.buffer, plain.byteOffset, plain.byteLength).getUint32(0);
  const meta = JSON.parse(fromUtf8.decode(plain.subarray(4, 4 + headerLength))) as { name: string; type: string; size: number };
  return { name: meta.name, type: meta.type, bytes: plain.slice(4 + headerLength, 4 + headerLength + meta.size) };
}

const deletionMessage = (formAddress: Uint8Array, answerPublicKey: Uint8Array, at: number) => {
  const time = new Uint8Array(8);
  new DataView(time.buffer).setBigUint64(0, BigInt(at));
  return concat(DELETION_DOMAIN, bytes32('formAddress', formAddress), bytes32('answerPublicKey', answerPublicKey), time);
};

/** A request to delete one's own answer, signed with the answer key. `at` is Unix seconds. */
export function signDeletion(opts: { formAddress: Uint8Array; answerKey: AnswerKeyPair; at: number }): Uint8Array {
  return ed25519.sign(deletionMessage(opts.formAddress, opts.answerKey.publicKey, opts.at), opts.answerKey.secretKey);
}

/** Checks a deletion request against the answer key the chain recorded, and that it is recent. */
export function verifyDeletion(opts: { formAddress: Uint8Array; answerPublicKey: Uint8Array; at: number; signature: Uint8Array; now?: number }): boolean {
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - opts.at) > DELETION_WINDOW_SECONDS) return false;
  try {
    return ed25519.verify(opts.signature, deletionMessage(opts.formAddress, opts.answerPublicKey, opts.at), opts.answerPublicKey);
  } catch {
    return false;
  }
}

// --- Rebuilt proofs ------------------------------------------------------------

const rebuildMessage = (formAddress: Uint8Array, answerPublicKey: Uint8Array, receiptId: string, tx: Uint8Array) =>
  concat(REBUILD_DOMAIN, bytes32('formAddress', formAddress), bytes32('answerPublicKey', answerPublicKey), sha256(utf8.encode(receiptId)), sha256(tx));

/**
 * A new proof for an answer whose first proof went stale, signed with the same
 * answer key. Only the browser that sent the answer holds that key, so a
 * receipt id alone can't be used to swap in someone else's transaction.
 */
export function signRebuild(opts: { formAddress: Uint8Array; answerKey: AnswerKeyPair; receiptId: string; tx: Uint8Array }): Uint8Array {
  return ed25519.sign(rebuildMessage(opts.formAddress, opts.answerKey.publicKey, opts.receiptId, opts.tx), opts.answerKey.secretKey);
}

export function verifyRebuild(opts: { formAddress: Uint8Array; answerPublicKey: Uint8Array; receiptId: string; tx: Uint8Array; signature: Uint8Array }): boolean {
  try {
    return ed25519.verify(opts.signature, rebuildMessage(opts.formAddress, opts.answerPublicKey, opts.receiptId, opts.tx), opts.answerPublicKey);
  } catch {
    return false;
  }
}

// --- Claims (a winner of a fair draw) -------------------------------------------

/** What a winner sends the form's team: how to reach them about their spot. */
export interface ClaimNote {
  message: string;
  /** Optional: where to send the ticket, invite or prize. */
  contact?: string;
}

const claimMessage = (formAddress: Uint8Array, answerPublicKey: Uint8Array, receiptId: string, box: Uint8Array) =>
  concat(CLAIM_DOMAIN, bytes32('formAddress', formAddress), bytes32('answerPublicKey', answerPublicKey), sha256(utf8.encode(receiptId)), sha256(box));

/**
 * A winner's claim, sealed to the form's answer keys and signed with the
 * winning entry's own answer key. Only the browser that sent the entry holds
 * that key, so a claim can't be made for someone else's spot.
 */
export function sealClaim(
  note: ClaimNote,
  opts: { formAddress: Uint8Array; answerKey: AnswerKeyPair; receiptId: string; recipients: readonly Uint8Array[] },
): SealedAnswer {
  const box = seal(encodeAnswerPayload(note), opts.recipients, {
    info: CLAIM_INFO,
    context: answerContext(opts.formAddress, opts.answerKey.publicKey),
  });
  return { box, signature: ed25519.sign(claimMessage(opts.formAddress, opts.answerKey.publicKey, opts.receiptId, box), opts.answerKey.secretKey) };
}

export function verifyClaim(opts: { formAddress: Uint8Array; answerPublicKey: Uint8Array; receiptId: string; box: Uint8Array; signature: Uint8Array }): boolean {
  try {
    return ed25519.verify(opts.signature, claimMessage(opts.formAddress, opts.answerPublicKey, opts.receiptId, opts.box), opts.answerPublicKey);
  } catch {
    return false;
  }
}

/** Opens a claim with one of the form's answer secret keys. Runs in the owner's browser. */
export function openClaim(box: Uint8Array, opts: { formAddress: Uint8Array; answerPublicKey: Uint8Array; secretKey: Uint8Array }): ClaimNote {
  const plain = open(box, opts.secretKey, { info: CLAIM_INFO, context: answerContext(opts.formAddress, opts.answerPublicKey) });
  return decodeAnswerPayload(plain) as ClaimNote;
}

