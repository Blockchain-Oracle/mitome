// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Pattern from midnight-examples/examples/voting/contract/witnesses.ts (Apache-2.0).
//
// The private side of the form contract. Runs in the person's browser (and in
// tests). Never import node:* here: the browser bundles this file.
//
// Each witness receives a WitnessContext and returns [nextPrivateState, value].
// Witness output is UNTRUSTED inside the circuit: the pass is only trusted after
// the checker's signature over it verifies in-circuit, and the secret is only
// used through hashes.
import { type Ledger, type Pass, type Witnesses } from './managed/form/contract/index.js';
import { type WitnessContext } from '@midnight-ntwrk/midnight-js-protocol/v9/compact-runtime';

export type FormPrivateState = {
  /** 32 random bytes made in the person's browser. Never leaves it. */
  readonly secretKey: Uint8Array;
  /** The checker's signed pass, when the form has verification blocks. */
  readonly pass?: Pass;
};

export const createFormPrivateState = (secretKey: Uint8Array, pass?: Pass): FormPrivateState => {
  if (secretKey.length !== 32) throw new Error('secretKey must be 32 bytes');
  return pass === undefined ? { secretKey } : { secretKey, pass };
};

export const withPass = (ps: FormPrivateState, pass: Pass): FormPrivateState => ({ ...ps, pass });

export const witnesses: Witnesses<FormPrivateState> = {
  secretKey: ({ privateState }) => [privateState, privateState.secretKey],
  pass: ({ privateState }) => {
    if (privateState.pass === undefined) throw new Error('No pass in private state');
    return [privateState, privateState.pass];
  },
};

export type { Ledger, Witnesses, WitnessContext, Pass };
