// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The one place passes and owner signatures are made. Used by the checker
// service (passes), the owner's browser (owner actions) and the tests.
//
// Messages are built with the contract's own pure circuits
// (`pureCircuits.passMessage`, `pureCircuits.ownerMessage`), and signed with
// compact-runtime's `jubjubSchnorrSign`, which hashes exactly what the standard
// library's in-circuit `jubjubSchnorrVerify` hashes (compiler 0.36.x,
// runtime 0.21.0). Browser-safe: no node:* imports.
import {
  CompactTypeField,
  CompactTypeVector,
  jubjubSchnorrSign,
  jubjubSchnorrVerify,
  jubjubSchnorrVerifyingKey,
  sampleJubjubSchnorrSk,
  type JubjubPoint,
} from '@midnight-ntwrk/midnight-js-protocol/v9/compact-runtime';
import { sha256 } from '@noble/hashes/sha2.js';
import { OwnerAction, Phase, pureCircuits, type Pass } from '../contract/managed/form/contract/index.js';

export type JubjubSchnorrSignature = Pass['signature'];

/** Number of field elements in a pass message: [instance, rules, subject, seed]. */
export const PASS_MESSAGE_LENGTH = 4;
/** Number of field elements in an owner message: [instance, action, value, nonce]. */
export const OWNER_MESSAGE_LENGTH = 4;
/** A nullifier seed of all zeros tells the contract to use the person's own secret. */
export const NO_NULLIFIER_SEED = new Uint8Array(32);
/**
 * Fills a checker slot a form doesn't use. It is `default<JubjubPoint>`, the
 * curve's identity point (0, 1), which the contract treats as "no checker".
 */
export const EMPTY_CHECKER_SLOT: JubjubPoint = { x: 0n, y: 1n };

const passMessageType = new CompactTypeVector(PASS_MESSAGE_LENGTH, CompactTypeField);
const ownerMessageType = new CompactTypeVector(OWNER_MESSAGE_LENGTH, CompactTypeField);
/**
 * Announcements are signed as [tag, form, digest]: three fields, never the
 * four of an owner action, so a signed announcement can't be passed off as an
 * action the contract would accept.
 */
const ANNOUNCEMENT_MESSAGE_LENGTH = 3;
const announcementMessageType = new CompactTypeVector(ANNOUNCEMENT_MESSAGE_LENGTH, CompactTypeField);
const utf8 = new TextEncoder();

/** A fresh Jubjub Schnorr signing key (a scalar). Keep it secret. */
export const newSigningKey = (): bigint => sampleJubjubSchnorrSk();

/** The public key that goes on chain for a signing key. */
export const verifyingKeyOf = (signingKey: bigint): JubjubPoint => jubjubSchnorrVerifyingKey(signingKey);

export interface PassRequest {
  /** The form contract's address bytes (`kernel.self().bytes`). */
  instance: Uint8Array;
  /** The form's rules hash, as deployed. */
  rules: Uint8Array;
  /** `pureCircuits.subjectKey(secret)` (a field element), computed in the person's browser. */
  subject: bigint;
  /**
   * What makes "one answer per person" hold across browsers: a value the
   * checker derives from the verified identity for this form (the passport's
   * per-form id, or a keyed hash of the email, account or wallet). Or
   * NO_NULLIFIER_SEED to fall back to the person's own browser secret.
   */
  nullifierSeed: Uint8Array;
  /** Which of the form's two checker keys signs (0 or 1). */
  checkerIndex: 0 | 1;
}

/** Signs a pass. Runs in the checker service. */
export function signPass(checkerSigningKey: bigint, req: PassRequest): Pass {
  const msg = pureCircuits.passMessage(req.instance, req.rules, req.subject, req.nullifierSeed);
  return {
    rules: req.rules,
    nullifierSeed: req.nullifierSeed,
    checker: BigInt(req.checkerIndex),
    signature: jubjubSchnorrSign(passMessageType, msg, checkerSigningKey),
  };
}

/** Checks a pass off chain, exactly as the circuit will. */
export function passIsValid(pass: Pass, instance: Uint8Array, subject: bigint, checkerKey: JubjubPoint): boolean {
  const msg = pureCircuits.passMessage(instance, pass.rules, subject, pass.nullifierSeed);
  return jubjubSchnorrVerify(passMessageType, msg, checkerKey, pass.signature);
}

/** The field value an owner action signs over. */
export const ownerActionValue = {
  phase: (p: Phase): bigint => BigInt(p),
  key: (key: Uint8Array): bigint => pureCircuits.keyField(key),
  /** The fair draw's fingerprint, from `drawDigest` (src/draw.ts); also what `recordDraw` stores. */
  draw: (digest: Uint8Array): bigint => pureCircuits.keyField(digest),
};

/** Signs an owner action. Runs in the owner's browser; the server only relays it. */
export function signOwnerAction(
  ownerSigningKey: bigint,
  instance: Uint8Array,
  action: OwnerAction,
  value: bigint,
  nonce: bigint,
): JubjubSchnorrSignature {
  const msg = pureCircuits.ownerMessage(instance, action, value, nonce);
  return jubjubSchnorrSign(ownerMessageType, msg, ownerSigningKey);
}

/** Checks an owner signature off chain, exactly as `requireOwner` will (so a relay never pays for a bad one). */
export function ownerActionIsValid(
  signature: JubjubSchnorrSignature,
  ownerKey: JubjubPoint,
  instance: Uint8Array,
  action: OwnerAction,
  value: bigint,
  nonce: bigint,
): boolean {
  try {
    return jubjubSchnorrVerify(ownerMessageType, pureCircuits.ownerMessage(instance, action, value, nonce), ownerKey, signature);
  } catch {
    return false;
  }
}

/**
 * What an announcement's signature covers: the form's contract, when it was
 * posted (ms since 1970) and its exact text.
 */
export function announcementDigest(instance: Uint8Array, postedAtMs: number, body: string): Uint8Array {
  const text = utf8.encode(body);
  const when = new Uint8Array(8);
  new DataView(when.buffer).setBigUint64(0, BigInt(postedAtMs));
  const parts = [utf8.encode('mitome:announcement:v1'), instance, when, text];
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    all.set(part, offset);
    offset += part.length;
  }
  return sha256(all);
}

const announcementMessage = (instance: Uint8Array, digest: Uint8Array) => [
  pureCircuits.keyField(sha256(utf8.encode('mitome:announcement'))),
  pureCircuits.keyField(instance),
  pureCircuits.keyField(digest),
];

/** Signs an announcement with the workspace owner key. Runs in the team's browser. */
export function signAnnouncement(ownerSigningKey: bigint, instance: Uint8Array, digest: Uint8Array): JubjubSchnorrSignature {
  return jubjubSchnorrSign(announcementMessageType, announcementMessage(instance, digest), ownerSigningKey);
}

/** Whether an announcement was signed by the owner key sealed in the form's contract. */
export function announcementIsValid(signature: JubjubSchnorrSignature, ownerKey: JubjubPoint, instance: Uint8Array, digest: Uint8Array): boolean {
  try {
    return jubjubSchnorrVerify(announcementMessageType, announcementMessage(instance, digest), ownerKey, signature);
  } catch {
    return false;
  }
}

export { OwnerAction, Phase };
