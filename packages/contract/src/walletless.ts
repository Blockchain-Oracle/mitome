// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The person's side of an answer, with NO wallet: no extension, no tokens, no
// seed phrase. Browser-safe (no node:* imports); the tests run it in Node.
//
// It follows the user side of Midnight's fee sponsorship
// (midnight-examples/examples/private-party/src/sponsor.ts, prepareSponsoredCall),
// with the wallet replaced by what an answer actually needs:
//   1. keys:   createUnprovenCallTx needs only the two shielded PUBLIC keys
//              (midnight-js-contracts UnprovenCallTxProvidersBase). A throwaway
//              ZswapSecretKeys made from 32 random bytes gives them, with no sync.
//   2. prove:  in the page (WasmProver) or against a proof server; the private
//              inputs (secret, pass) only ever go to that prover.
//   3. seal:   an answer moves no value, so there is nothing to balance: the
//              proven transaction is bound directly (Transaction.bind()). Once
//              bound, a sponsor can only ADD a DUST fee offer.
//   4. send:   the hex goes to Mitome's sponsor, which pays the fee and submits.
import { createUnprovenCallTx } from '@midnight-ntwrk/midnight-js-contracts';
import {
  Transaction,
  ZswapSecretKeys,
  type PreBinding,
  type Proof,
  type SignatureEnabled,
} from '@midnight-ntwrk/midnight-js-protocol/v9';
import { createLedger9WalletProvider, type LedgerTransaction } from '@midnight-ntwrk/midnight-js-types';
import { toHex } from '@midnight-ntwrk/midnight-js-utils';

type Unbound = Transaction<SignatureEnabled, Proof, PreBinding>;

/** A wallet provider that only knows two public keys, made from random bytes in the page. */
export function throwawayWalletProvider(seed: Uint8Array = crypto.getRandomValues(new Uint8Array(32))) {
  const keys = ZswapSecretKeys.fromSeed(seed);
  return createLedger9WalletProvider({
    getCoinPublicKey: () => keys.coinPublicKey,
    getEncryptionPublicKey: () => keys.encryptionPublicKey,
    balanceTx: async () => {
      throw new Error('There is no wallet here: an answer is sealed in the page and its fee is paid by the form owner.');
    },
  });
}

/** Decodes a proven, era-tagged handle into a ledger 9 transaction. */
function unboundFromHandle(handle: LedgerTransaction<'Unbound'>): Unbound {
  if (handle.era !== 'v9') throw new Error(`expected a ledger 9 transaction, got ${handle.era}`);
  return Transaction.deserialize('signature', 'proof', 'pre-binding', handle.serialize());
}

export type ProveAndSealStage = 'building' | 'proving' | 'sealing';

/**
 * Builds, proves and seals one circuit call. Returns the sealed transaction as
 * hex, ready for a sponsor. `onStage` reports real progress for the UI.
 */
export async function proveAndSeal(
  providers: Parameters<typeof createUnprovenCallTx>[0],
  options: Parameters<typeof createUnprovenCallTx>[1],
  onStage: (stage: ProveAndSealStage) => void = () => {},
): Promise<{ txHex: string; txId: string }> {
  onStage('building');
  const unsubmitted = await createUnprovenCallTx(providers as never, options as never);
  onStage('proving');
  const proofProvider = (providers as { proofProvider?: { proveTx(tx: unknown): Promise<LedgerTransaction<'Unbound'>> } })
    .proofProvider;
  if (!proofProvider) throw new Error('proveAndSeal needs a proofProvider');
  const handle = await proofProvider.proveTx(unsubmitted.private.unprovenTx);
  onStage('sealing');
  const sealed = unboundFromHandle(handle).bind();
  return { txHex: toHex(sealed.serialize()), txId: sealed.identifiers()[0] ?? '' };
}
