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

export { OwnerAction, Phase };
