// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// "Check it yourself": reruns a form's draw in this browser from Midnight's
// public data, without taking Mitome's server's word for any of it.
//   1. The dice-roll block is the first block at least a minute after closing.
//   2. The entries are exactly the receipts in the form's contract.
//   3. Rerunning the draw gives the same winners.
//   4. The fingerprint sealed on Midnight matches this draw.
import { drawTime, fromHex, runDraw } from '@mitome/contract/draw';
import { networkOf } from '@/lib/networks';
import { readChain } from '@/features/results/read-chain';
import type { PublicDraw } from '@/features/respond/types';

type Block = { hash: string; height: number; timestamp: number };

/** One block, read straight from the network's indexer (Preprod's goes through Mitome's read-only window). */
export async function fetchBlock(network: string, height: number): Promise<Block | null> {
  const res = await fetch(networkOf(network).indexer, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: 'query ($h: Int!) { block(offset: { height: $h }) { hash height timestamp } }', variables: { h: height } }),
  });
  if (!res.ok) throw new Error(`Midnight's indexer answered ${res.status}`);
  const json = (await res.json()) as { data?: { block?: Block | null } };
  return json.data?.block ?? null;
}

export type CheckState = 'pass' | 'fail' | 'pending';
export interface DrawCheck {
  block: CheckState;
  entries: CheckState;
  winners: CheckState;
  sealed: CheckState;
  /** What this browser found, for the page to show next to each step. */
  found: { entries: number; blockTime: number | null; previousBlockTime: number | null; onChainFingerprint: string | null };
}

export async function checkDraw(form: { network: string; contractAddress: string }, draw: PublicDraw): Promise<DrawCheck> {
  const r = draw.result;
  if (!r) throw new Error('This form has not been drawn yet');
  const target = drawTime(draw.closesAt) * 1000;
  const [block, previous, chain] = await Promise.all([
    fetchBlock(form.network, r.blockHeight),
    r.blockHeight > 0 ? fetchBlock(form.network, r.blockHeight - 1) : Promise.resolve(null),
    readChain(form.network, form.contractAddress, { blockHash: r.blockHash, winnerCount: draw.winnerCount, winners: r.winners }),
  ]);
  const blockOk = !!block && block.hash === r.blockHash && block.timestamp >= target && (!previous || previous.timestamp < target);
  const nullifiers = chain.receipts.map((x) => BigInt(x.nullifier));
  const entriesOk = nullifiers.length === r.entries;
  const rerun = runDraw(fromHex(form.contractAddress), fromHex(r.blockHash), nullifiers, draw.winnerCount);
  const winnersOk = rerun.winners.length === r.winners.length && rerun.winners.every((w, i) => w.toString() === r.winners[i]);
  const sealed: CheckState = chain.drawn && chain.drawn !== '0' ? (chain.drawn === chain.drawFingerprint ? 'pass' : 'fail') : 'pending';
  return {
    block: blockOk ? 'pass' : 'fail',
    entries: entriesOk ? 'pass' : 'fail',
    winners: winnersOk ? 'pass' : 'fail',
    sealed,
    found: { entries: nullifiers.length, blockTime: block?.timestamp ?? null, previousBlockTime: previous?.timestamp ?? null, onChainFingerprint: chain.drawn },
  };
}
