// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Reads a form's contract straight from Midnight's indexer, in the owner's
// browser: the receipts (nullifier -> answer key), the count and the team's
// answer keys. The integrity check compares these with what Mitome's server
// stored, so it never has to trust the server's own account of the chain.
import '@/features/respond/worker-globals';
import { ContractState } from '@midnight-ntwrk/midnight-js-protocol/v9/compact-runtime';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { ledger, Phase } from '@mitome/contract/managed/form/contract/index.js';
import { toHex } from '@mitome/crypto';
import { networkOf } from '@/lib/networks';

export interface ChainRequest {
  id: number;
  network: string;
  contractAddress: string;
}

export interface ChainSnapshot {
  phase: string;
  count: string;
  answerKeys: string[]; // hex
  receipts: { nullifier: string; answerKey: string }[];
}

export type ChainReply = { id: number; ok: true; chain: ChainSnapshot } | { id: number; ok: false; error: string };

self.onmessage = async ({ data }: MessageEvent<ChainRequest>) => {
  try {
    const net = networkOf(data.network);
    const provider = indexerPublicDataProvider(net.indexer, net.indexerWS, self.WebSocket as never);
    const read = await provider.queryContractState(data.contractAddress);
    if (!read) throw new Error("Midnight's indexer doesn't know this contract yet");
    if (read.contractState.era !== 'v9') throw new Error('This form uses a newer Midnight version');
    const l = ledger(read.contractState.deserialize({ v9: ContractState }).data);
    const chain: ChainSnapshot = {
      phase: Phase[l.phase] ?? String(l.phase),
      count: l.count.toString(),
      answerKeys: [...l.answerKeys].map((k) => toHex(k)),
      receipts: [...l.receipts].map(([n, k]) => ({ nullifier: n.toString(), answerKey: toHex(k) })),
    };
    self.postMessage({ id: data.id, ok: true, chain } satisfies ChainReply);
  } catch (err) {
    self.postMessage({ id: data.id, ok: false, error: err instanceof Error ? err.message : String(err) } satisfies ChainReply);
  }
};

// Midnight's WebAssembly has loaded (top-level await) by the time this runs; a
// message posted before now would have been lost, so the page waits for this.
self.postMessage({ op: 'ready' });
