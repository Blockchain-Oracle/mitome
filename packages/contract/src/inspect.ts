// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// What Mitome's sponsor checks before paying the fee on a sealed transaction a
// stranger sent it: that it is exactly one answer to one form, and nothing
// else. The sponsor only adds DUST; it must never pay for a transaction that
// deploys, moves tokens or calls anything but an answer circuit.
import { Transaction, type Binding, type Proof, type SignatureEnabled } from '@midnight-ntwrk/midnight-js-protocol/v9';

/** The circuits a stranger may get sponsored. */
export const ANSWER_CIRCUITS = ['submitChecked', 'submitOpen'] as const;
export type AnswerCircuit = (typeof ANSWER_CIRCUITS)[number];

export type SealedTransaction = Transaction<SignatureEnabled, Proof, Binding>;

export interface AnswerTx {
  tx: SealedTransaction;
  contractAddress: string;
  circuit: AnswerCircuit;
}

export class NotAnAnswerError extends Error {
  override name = 'NotAnAnswerError';
}

const entryPointName = (e: Uint8Array | string) => (typeof e === 'string' ? e : new TextDecoder().decode(e));

/** Parses a sealed answer and checks its shape. Throws NotAnAnswerError otherwise. */
export function inspectAnswerTx(bytes: Uint8Array): AnswerTx {
  let tx: SealedTransaction;
  try {
    tx = Transaction.deserialize<SignatureEnabled, Proof, Binding>('signature', 'proof', 'binding', bytes);
  } catch {
    throw new NotAnAnswerError('Not a sealed Midnight transaction');
  }
  if (tx.guaranteedOffer !== undefined || (tx.fallibleOffer !== undefined && tx.fallibleOffer.size > 0)) {
    throw new NotAnAnswerError('An answer must not move shielded tokens');
  }
  const intents = [...(tx.intents?.values() ?? [])];
  if (intents.length !== 1) throw new NotAnAnswerError('An answer is exactly one intent');
  const intent = intents[0]!;
  if (intent.guaranteedUnshieldedOffer !== undefined || intent.fallibleUnshieldedOffer !== undefined || intent.dustActions !== undefined) {
    throw new NotAnAnswerError('An answer must not move tokens or DUST');
  }
  if (intent.actions.length !== 1) throw new NotAnAnswerError('An answer is exactly one contract call');
  const action = intent.actions[0]!;
  if (!('entryPoint' in action) || !('address' in action)) throw new NotAnAnswerError('An answer is a contract call');
  const circuit = entryPointName(action.entryPoint);
  if (!(ANSWER_CIRCUITS as readonly string[]).includes(circuit)) throw new NotAnAnswerError(`Mitome only sponsors answers, not ${circuit}`);
  return { tx, contractAddress: String(action.address), circuit: circuit as AnswerCircuit };
}
