// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The constructor arguments of a form contract, built from named fields so a
// deployer (Mitome's API, the lab, the tests) can't mix up their order.
// Everything here becomes public on deployment. Browser-safe.
import type { JubjubPoint } from '@midnight-ntwrk/midnight-js-protocol/v9/compact-runtime';
import type { Contract } from '../contract/managed/form/contract/index.js';
import type { FormPrivateState } from '../contract/witnesses.js';
import { EMPTY_CHECKER_SLOT } from './signing.js';

/** A form with no verification blocks deploys with all-zero rules. */
export const NO_RULES = new Uint8Array(32);

export type FormConstructorArgs = Parameters<Contract<FormPrivateState>['initialState']> extends [unknown, ...infer A] ? A : never;

export interface FormDeployment {
  /** Mitome's id for the form (32 bytes), so the chain and the database agree. */
  formId: Uint8Array;
  /** The owner's Jubjub verifying key; owner actions are signed with its secret half. */
  ownerKey: JubjubPoint;
  /** Up to two checkers whose passes the form accepts (Mitome's, and optionally the owner's own). */
  checkers: readonly [JubjubPoint] | readonly [JubjubPoint, JubjubPoint];
  /** Hash of the form's verification rules, or NO_RULES for a form without checks. */
  rules: Uint8Array;
  /** When answers start being accepted (Unix seconds); 0 or absent: right away. */
  opensAt?: bigint;
  /** When answers stop being accepted (Unix seconds); 0 or absent: never. */
  closesAt?: bigint;
  /** The first X25519 key answers are encrypted to (the owner's). */
  firstAnswerKey: Uint8Array;
}

export function formConstructorArgs(d: FormDeployment): FormConstructorArgs {
  const bytes32 = (name: string, b: Uint8Array) => {
    if (b.length !== 32) throw new Error(`${name} must be 32 bytes`);
    return b;
  };
  return [
    bytes32('formId', d.formId),
    d.ownerKey,
    [d.checkers[0], d.checkers[1] ?? EMPTY_CHECKER_SLOT],
    bytes32('rules', d.rules),
    d.opensAt ?? 0n,
    d.closesAt ?? 0n,
    bytes32('firstAnswerKey', d.firstAnswerKey),
  ];
}
