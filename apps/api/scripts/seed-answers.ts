// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Development only: sends N real answers to a published form without checks,
// through the same path a browser takes (a throwaway secret per answer, a
// proof from the local proof server instead of the browser's prover, answers
// sealed to the keys on chain, the sponsor, the chain). For trying the results
// page with many answers.
//
//   npx tsx scripts/seed-answers.ts <slug> [count=50]
//
// Answers are random picks from each question's choices, plus a few short texts.
import { WebSocket } from 'ws';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { httpClientProofProvider } from '@midnight-ntwrk/midnight-js-http-client-proof-provider';
import { NodeZkConfigProvider } from '@midnight-ntwrk/midnight-js-node-zk-config-provider';
import { inMemoryPrivateStateProvider } from '@midnight-ntwrk/testkit-js';
import { CompiledFormContract, ledger, pureCircuits, zkConfigPath } from '@mitome/contract';
import { createFormPrivateState } from '@mitome/contract/witnesses';
import { proveAndSeal, throwawayWalletProvider } from '@mitome/contract/walletless';
import { getConfig } from '@mitome/contract/config';
import { ledgerState } from '@mitome/contract/providers';
import { fromHex, newAnswerKeyPair, sealAnswer, signRebuild, toBase64Url } from '@mitome/crypto';
import { ANSWER_PAYLOAD_VERSION, type AnswerPayload, type Block, type FormDocument } from '@mitome/form-schema';

(globalThis as { WebSocket?: unknown }).WebSocket ??= WebSocket;

const API = process.env['API_URL'] ?? 'http://localhost:8787';
const [slug, countArg] = process.argv.slice(2);
if (!slug) throw new Error('Usage: seed-answers.ts <slug> [count]');
const count = Number(countArg ?? 50);
const CONCURRENCY = 4;

const TEXTS = ['Faster publishing', 'Clearer results', 'More templates', 'Dark mode for forms', 'Better phone layout', 'Love the privacy', 'CSV with filters', 'Logic was easy'];
const NAMES = ['Ada', 'Grace', 'Linus', 'Margaret', 'Alan', 'Katherine', 'Barbara', 'Edsger', 'Radia', 'Ken', 'Frances', 'Donald'];
const pick = <T>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)]!;

function answerFor(b: Block): AnswerPayload['answers'][string] | undefined {
  switch (b.type) {
    case 'short_text':
      return b.title.toLowerCase().includes('call you') || b.title.toLowerCase().includes('name') ? pick(NAMES) : pick(TEXTS);
    case 'long_text':
      return Math.random() < 0.6 ? pick(TEXTS) : undefined;
    case 'single_choice':
    case 'dropdown':
      return pick(b.choices).id;
    case 'multiple_choice':
      return b.choices.filter(() => Math.random() < 0.5).map((c) => c.id).slice(0, Math.max(1, b.maxSelected ?? 99)) || [b.choices[0]!.id];
    case 'rating':
      return 1 + Math.floor(Math.random() * b.steps);
    case 'opinion_scale':
      return b.from + Math.floor(Math.random() * (b.to - b.from + 1));
    case 'yes_no':
      return Math.random() < 0.7;
    case 'consent':
      return true;
    case 'number':
      return Math.round(Math.random() * 100);
    case 'date':
      return `2026-${String(1 + Math.floor(Math.random() * 10)).padStart(2, '0')}-1${Math.floor(Math.random() * 9)}`;
    default:
      return undefined;
  }
}

const json = async <T>(res: Response): Promise<T> => {
  const body = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(`${res.status} ${body.error ?? ''}`);
  return body;
};

const { form } = await json<{ form: { contractAddress: string; document: FormDocument; needsPass: boolean; version: number } }>(await fetch(`${API}/api/public/forms/${slug}`));
if (form.needsPass) throw new Error('This script answers forms without checks only');
const config = getConfig();
const zk = new NodeZkConfigProvider(zkConfigPath);
const publicDataProvider = indexerPublicDataProvider(config.indexer, config.indexerWS);
const instance = fromHex(form.contractAddress);
const recipients = [...ledger(ledgerState(await publicDataProvider.queryContractState(form.contractAddress))).answerKeys];

async function prove(secret: Uint8Array, answerPublicKey: Uint8Array) {
  const providers = {
    publicDataProvider,
    zkConfigProvider: zk,
    proofProvider: httpClientProofProvider(config.proofServer, zk),
    walletProvider: throwawayWalletProvider(),
    privateStateProvider: inMemoryPrivateStateProvider(),
    config: { networkId: config.networkId, ttlSeconds: 3600 },
  };
  await providers.privateStateProvider.forContract(form.contractAddress).set('p', createFormPrivateState(secret));
  return proveAndSeal(providers as never, { compiledContract: CompiledFormContract, contractAddress: form.contractAddress, circuitId: 'submitOpen', args: [answerPublicKey], privateStateId: 'p' } as never);
}

async function one(n: number) {
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const answerKey = newAnswerKeyPair();
  const answers: AnswerPayload['answers'] = {};
  for (const b of form.document.blocks) {
    const v = answerFor(b);
    if (v !== undefined) answers[b.id] = v;
  }
  const payload: AnswerPayload = { version: ANSWER_PAYLOAD_VERSION, answers, hidden: { ref: pick(['newsletter', 'launch', 'x', 'discord']) }, variables: {}, other: {}, seconds: 20 + Math.floor(Math.random() * 120), formVersion: form.version };
  const sealed = sealAnswer(payload, { formAddress: instance, answerKey, recipients });
  const { txHex } = await prove(secret, answerKey.publicKey);
  const { receiptId } = await json<{ receiptId: string }>(
    await fetch(`${API}/api/public/forms/${slug}/answers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        tx: toBase64Url(fromHex(txHex)),
        nullifier: pureCircuits.nullifier(secret, instance).toString(),
        answerKey: toBase64Url(answerKey.publicKey),
        box: toBase64Url(sealed.box),
        signature: toBase64Url(sealed.signature),
      }),
    }),
  );
  // Follow it to the chain, re-proving if the first proof went stale.
  for (let i = 0; i < 120; i++) {
    const { receipt } = await json<{ receipt: { status: string } }>(await fetch(`${API}/api/public/receipts/${receiptId}`));
    if (receipt.status === 'recorded' || receipt.status === 'rejected') return console.log(`#${n} ${receipt.status} ${receiptId}`);
    if (receipt.status === 'rebuild') {
      const fresh = await prove(secret, answerKey.publicKey);
      const tx = fromHex(fresh.txHex);
      await fetch(`${API}/api/public/receipts/${receiptId}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tx: toBase64Url(tx), signature: toBase64Url(signRebuild({ formAddress: instance, answerKey, receiptId, tx })) }),
      });
      continue;
    }
    await new Promise((r) => setTimeout(r, 2_000));
  }
  console.log(`#${n} still pending ${receiptId}`);
}

let next = 0;
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (next < count) {
      const n = ++next;
      await one(n).catch((err: unknown) => console.log(`#${n} failed: ${(err as Error).message}`));
    }
  }),
);
process.exit(0);
