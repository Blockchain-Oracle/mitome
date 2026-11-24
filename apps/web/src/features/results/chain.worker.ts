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
import { drawDigest, fromHex as drawHex } from '@mitome/contract/draw';
import { announcementDigest, announcementIsValid, ownerActionValue } from '@mitome/contract/signing';
import { fromHex, toHex } from '@mitome/crypto';
import { networkOf } from '@/lib/networks';

/** A draw result to fingerprint the way `recordDraw` does (only the contract's own code can compute it). */
export interface ChainDrawCheck {
  blockHash: string;
  winnerCount: number;
  winners: string[];
}

/** A signed update from the team, to check against the owner key the contract holds. */
export interface ChainAnnouncementCheck {
  id: string;
  body: string;
  postedAt: number;
  signature: { announcement: { x: string; y: string }; response: string };
}

export interface ChainRequest {
  id: number;
  network: string;
  contractAddress: string;
  draw?: ChainDrawCheck;
  announcements?: ChainAnnouncementCheck[];
}

export interface ChainSnapshot {
  phase: string;
  count: string;
  answerKeys: string[]; // hex
  receipts: { nullifier: string; answerKey: string }[];
  /** The draw fingerprint recorded on chain ("0": not yet), or null for a form deployed before draws existed. */
  drawn: string | null;
  /** With a `draw` request: that result's fingerprint, to compare with `drawn`. */
  drawFingerprint?: string;
  /** With `announcements`: which were signed by the owner key sealed in this contract. */
  announcementsValid?: Record<string, boolean>;
}

export type ChainReply = { id: number; ok: true; chain: ChainSnapshot } | { id: number; ok: false; error: string };

/** Forms deployed before the draw existed have no `drawn` field to read. */
function readDrawn(l: ReturnType<typeof ledger>): string | null {
  try {
    return l.drawn.toString();
  } catch {
    return null;
  }
}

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
      drawn: readDrawn(l),
    };
    if (data.draw) {
      const d = data.draw;
      chain.drawFingerprint = ownerActionValue.draw(drawDigest(drawHex(d.blockHash), d.winnerCount, d.winners.map(BigInt))).toString();
    }
    if (data.announcements) {
      const instance = fromHex(data.contractAddress);
      chain.announcementsValid = Object.fromEntries(
        data.announcements.map((a) => {
          const signature = { announcement: { x: BigInt(a.signature.announcement.x), y: BigInt(a.signature.announcement.y) }, response: BigInt(a.signature.response) };
          return [a.id, announcementIsValid(signature, l.ownerKey, instance, announcementDigest(instance, a.postedAt, a.body))];
        }),
      );
    }
    self.postMessage({ id: data.id, ok: true, chain } satisfies ChainReply);
  } catch (err) {
    self.postMessage({ id: data.id, ok: false, error: err instanceof Error ? err.message : String(err) } satisfies ChainReply);
  }
};

// Midnight's WebAssembly has loaded (top-level await) by the time this runs; a
// message posted before now would have been lost, so the page waits for this.
self.postMessage({ op: 'ready' });
