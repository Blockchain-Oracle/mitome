// S00 lab: answer a Mitome form in a plain browser page.
// No wallet extension, no tokens, no proof server: proving runs in Mitome's own
// Web Worker (zkir-v3), and Mitome's sponsor (the lab server) pays the fee.
import { CompiledContract } from '@midnight-ntwrk/midnight-js-protocol/v9/compact-js';
import { CostModel } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { FetchZkConfigProvider } from '@midnight-ntwrk/midnight-js-fetch-zk-config-provider';
import { createLedger9ProofProvider } from '@midnight-ntwrk/midnight-js-types';
import { Contract, pureCircuits } from '@mitome/contract/managed/form/contract/index.js';
import { createFormPrivateState, withPass, witnesses } from '@mitome/contract/witnesses';
import { proveAndSeal, throwawayWalletProvider } from '@mitome/contract/walletless';
import { passFromWire } from '@mitome/contract/wire';
import { inMemoryPrivateStateProvider } from './private-state';
import { startProver } from './prover';

const LAB = 'http://localhost:4400';
const INDEXER = 'http://127.0.0.1:8088/api/v4/graphql';
const INDEXER_WS = 'ws://127.0.0.1:8088/api/v4/graphql/ws';
const ZK_PATH = 'managed/form';

const logEl = document.getElementById('log')!;
const t0 = performance.now();
const log = (msg: string) => {
  logEl.textContent += `[${((performance.now() - t0) / 1000).toFixed(1)}s] ${msg}\n`;
  console.log(msg);
};
const secs = (since: number) => `${((performance.now() - since) / 1000).toFixed(2)} s`;
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
log(`embedded in another page: ${window.top !== window.self}; cross-origin isolated: ${self.crossOriginIsolated}`);

const prover = startProver((p) => log(`  ${p.kind === 'keys' ? `keys for ${p.label}` : `public parameters ${p.label}`}: ${mb(p.bytes)} in ${(p.ms / 1000).toFixed(2)} s`));
prover.ready.then(() => log(`prover worker ready in ${secs(t0)}`));

const CompiledForm = CompiledContract.make('FormContract', Contract).pipe(
  CompiledContract.withWitnesses(witnesses),
  CompiledContract.withCompiledFileAssets(ZK_PATH),
);

const providersFor = () => ({
  publicDataProvider: indexerPublicDataProvider(INDEXER, INDEXER_WS, window.WebSocket as never),
  zkConfigProvider: new FetchZkConfigProvider(new URL(ZK_PATH, location.origin).toString(), { fetchFunc: fetch.bind(window) }),
  proofProvider: createLedger9ProofProvider(prover.provingProvider, CostModel.initialCostModel()),
  walletProvider: throwawayWalletProvider(),
  privateStateProvider: inMemoryPrivateStateProvider<string, ReturnType<typeof createFormPrivateState>>(),
  config: { networkId: 'undeployed', ttlSeconds: 3600 },
});

const post = async (path: string, body: unknown) => {
  const res = await fetch(`${LAB}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? res.statusText);
  return json;
};

let answerNo = 0;
async function answer() {
  const n = ++answerNo;
  const start = performance.now();
  const form = await (await fetch(`${LAB}/form`)).json();
  log(`answer #${n}: form ${form.contractAddress.slice(0, 12)}… has ${form.count} answers`);

  const secret = crypto.getRandomValues(new Uint8Array(32));
  const t1 = performance.now();
  const { pass } = await post('/pass', { subject: pureCircuits.subjectKey(secret).toString() });
  log(`  pass from checker in ${secs(t1)}`);

  const providers = providersFor();
  const id = `person-${n}`;
  await providers.privateStateProvider.forContract(form.contractAddress).set(id, withPass(createFormPrivateState(secret), passFromWire(pass)));

  const stage: Record<string, number> = {};
  const sealed = await proveAndSeal(
    providers as never,
    { compiledContract: CompiledForm, contractAddress: form.contractAddress, circuitId: 'submitChecked', args: [crypto.getRandomValues(new Uint8Array(32))], privateStateId: id } as never,
    (s) => {
      stage[s] = performance.now();
      log(`  ${s}…`);
    },
  );
  log(`  PROVED IN THE BROWSER in ${secs(stage['proving']!)} (build ${((stage['proving']! - stage['building']!) / 1000).toFixed(2)} s); sealed ${(sealed.txHex.length / 2048).toFixed(0)} KiB`);

  const t3 = performance.now();
  const { txId, ms } = await post('/sponsor', { txHex: sealed.txHex });
  log(`  sponsored + recorded on Midnight in ${secs(t3)} (server ${ms} ms): ${txId.slice(0, 16)}…`);
  log(`answer #${n} total ${secs(start)}\n`);
}

const run = (fn: () => Promise<void>) => async () => {
  document.querySelectorAll('button').forEach((b) => (b.disabled = true));
  try {
    await fn();
  } catch (e) {
    log(`ERROR: ${(e as Error)?.message ?? e}`);
    console.error(e);
  } finally {
    document.querySelectorAll('button').forEach((b) => (b.disabled = false));
  }
};
document.getElementById('warm')!.onclick = run(async () => {
  const t = performance.now();
  await prover.warm('submitChecked');
  log(`warm-up done in ${secs(t)}`);
});
document.getElementById('answer')!.onclick = run(answer);
document.getElementById('answer3')!.onclick = run(async () => {
  for (let i = 0; i < 3; i++) await answer();
});

// ?auto=1: answer once on load and report the log to the embedding page (the
// cross-origin iframe test: the host page can't read this page's DOM).
if (new URLSearchParams(location.search).has('auto')) {
  void run(async () => {
    await prover.ready;
    await answer();
  })().then(() => window.parent.postMessage({ mitomeLab: logEl.textContent }, '*'));
}
