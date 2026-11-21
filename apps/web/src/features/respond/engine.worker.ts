// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The answer worker: everything Midnight runs here, off the page's main thread,
// so the form never stutters while the person types.
//
//   - this browser's secret for the form (IndexedDB), which never reaches the page;
//   - the subject key a checker signs a pass for, and the nullifier;
//   - building the answer call against the chain's current state (the circuit
//     runs here first, which is how a double answer is caught before sending);
//   - proving it with zkir-v3 and sealing it with bind().
//
// Why proving runs here directly rather than through the wallet SDK's
// WasmProver: WasmProver 2.0.1 posts its request the moment it creates its own
// worker, while that worker is still loading zkir-v3's WebAssembly, and the
// message is lost (S00). Here zkir-v3 is imported before this worker says
// "ready", and the page waits for that.
import './worker-globals';
import { check as zkCheck, prove as zkProve } from '@midnightntwrk/zkir-v3';
import { CompiledContract } from '@midnight-ntwrk/midnight-js-protocol/v9/compact-js';
import { CostModel } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { ContractState } from '@midnight-ntwrk/midnight-js-protocol/v9/compact-runtime';
import type { ProvingProvider } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { FetchZkConfigProvider } from '@midnight-ntwrk/midnight-js-fetch-zk-config-provider';
import { createLedger9ProofProvider } from '@midnight-ntwrk/midnight-js-types';
import { Contract, ledger, pureCircuits, type Pass } from '@mitome/contract/managed/form/contract/index.js';
import { createFormPrivateState, witnesses, type FormPrivateState } from '@mitome/contract/witnesses';
import { proveAndSeal, throwawayWalletProvider } from '@mitome/contract/walletless';
import { passFromWire, type WirePass } from '@mitome/contract/wire';
import { fromHex } from '@mitome/crypto';
import { networkOf } from '@/lib/networks';
import { inMemoryPrivateStateProvider } from './private-state';
import { formSecret } from './local-store';
import { installZkCache, keyMaterialProvider } from './prover/key-material';

const ZK_PATH = 'managed/form';
/** How long a proven answer stays valid on chain (Midnight's transaction TTL). */
const TX_TTL_SECONDS = 3600;

export type WorkerRequest =
  | { id: number; op: 'open'; form: { id: string; contractAddress: string; network: string; needsPass: boolean } }
  | { id: number; op: 'hasAnswered'; pass?: WirePass }
  | { id: number; op: 'prove'; pass?: WirePass; answerPublicKey: Uint8Array }
  | { id: number; op: 'recipients' };

export type WorkerMessage =
  | { op: 'ready' }
  | { op: 'stage'; id: number; stage: 'building' | 'proving' | 'sealing' }
  | { op: 'result'; id: number; ok: true; result: unknown }
  | { op: 'result'; id: number; ok: false; error: string; refused?: 'answered' | 'paused' | 'not_open' | 'closed' | 'bad_pass' };

const post = (m: WorkerMessage) => self.postMessage(m);

installZkCache();
const keys = keyMaterialProvider();
const provingProvider: ProvingProvider = {
  check: (preimage) => zkCheck(preimage, keys.provider) as ReturnType<ProvingProvider['check']>,
  prove: (preimage, _keyLocation, binding) => zkProve(preimage, keys.provider, binding) as ReturnType<ProvingProvider['prove']>,
  lookupKey: (location) => keys.provider.lookupKey(location) as ReturnType<ProvingProvider['lookupKey']>,
};

const CompiledForm = CompiledContract.make('FormContract', Contract).pipe(
  CompiledContract.withWitnesses(witnesses),
  CompiledContract.withCompiledFileAssets(ZK_PATH),
);

/** Reasons the contract refuses an answer, from its assert messages (form.compact). */
function refusal(text: string): Extract<WorkerMessage, { ok: false }>['refused'] {
  if (text.includes('already answered')) return 'answered';
  if (text.includes('not accepting answers')) return 'paused';
  if (text.includes("isn't open yet")) return 'not_open';
  if (text.includes('has closed')) return 'closed';
  if (text.includes('This pass') || text.includes('requires a pass') || text.includes('Unknown checker')) return 'bad_pass';
  return undefined;
}

let state: Awaited<ReturnType<typeof open>> | undefined;

async function open(form: Extract<WorkerRequest, { op: 'open' }>['form']) {
  const net = networkOf(form.network);
  const circuit = form.needsPass ? 'submitChecked' : 'submitOpen';
  const warming = keys.warm(circuit).catch(() => undefined);
  const publicDataProvider = indexerPublicDataProvider(net.indexer, net.indexerWS, self.WebSocket as never);
  const zkConfigProvider = new FetchZkConfigProvider(new URL(ZK_PATH, self.location.origin).toString(), { fetchFunc: fetch.bind(self) });
  const proofProvider = createLedger9ProofProvider(provingProvider, CostModel.initialCostModel());
  const secret = await formSecret(form.id);
  const instance = fromHex(form.contractAddress);

  async function readLedger() {
    const read = await publicDataProvider.queryContractState(form.contractAddress);
    if (!read) throw new Error("Can't find this form on Midnight right now. Try again in a moment.");
    if (read.contractState.era !== 'v9') throw new Error('This form uses a newer Midnight version. Reload the page.');
    return ledger(read.contractState.deserialize({ v9: ContractState }).data);
  }

  /** The circuit uses the checker's seed when the pass has one, else this browser's secret. */
  const nullifierFor = (pass?: Pass) => pureCircuits.nullifier(pass && pass.nullifierSeed.some((b) => b !== 0) ? pass.nullifierSeed : secret, instance);

  async function prove(id: number, pass: Pass | undefined, answerPublicKey: Uint8Array) {
    await warming;
    const privateStateProvider = inMemoryPrivateStateProvider<string, FormPrivateState>();
    await privateStateProvider.forContract(form.contractAddress).set('person', createFormPrivateState(secret, pass));
    const providers = {
      publicDataProvider,
      zkConfigProvider,
      proofProvider,
      walletProvider: throwawayWalletProvider(),
      privateStateProvider,
      config: { networkId: net.networkId, ttlSeconds: TX_TTL_SECONDS },
    };
    const { txHex } = await proveAndSeal(
      providers as never,
      { compiledContract: CompiledForm, contractAddress: form.contractAddress, circuitId: circuit, args: [answerPublicKey], privateStateId: 'person' } as never,
      (stage) => post({ op: 'stage', id, stage }),
    );
    return { txHex, nullifier: nullifierFor(pass).toString() };
  }

  return {
    subject: pureCircuits.subjectKey(secret).toString(),
    hasAnswered: async (pass?: Pass) => (await readLedger()).receipts.member(nullifierFor(pass)),
    recipients: async () => [...(await readLedger()).answerKeys],
    prove,
  };
}

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    let result: unknown;
    if (data.op === 'open') {
      state = await open(data.form);
      result = { subject: state.subject };
    } else {
      if (!state) throw new Error('The answer engine is not open');
      if (data.op === 'hasAnswered') result = await state.hasAnswered(data.pass && passFromWire(data.pass));
      else if (data.op === 'recipients') result = await state.recipients();
      else result = await state.prove(data.id, data.pass && passFromWire(data.pass), data.answerPublicKey);
    }
    post({ op: 'result', id: data.id, ok: true, result });
  } catch (err) {
    const error = String((err as Error)?.message ?? err);
    post({ op: 'result', id: data.id, ok: false, error, refused: refusal(error) });
  }
};

// zkir-v3 and Midnight's other WebAssembly have loaded by the time this runs.
post({ op: 'ready' });
