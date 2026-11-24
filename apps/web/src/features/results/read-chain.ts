// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Reading a form's contract from Midnight's indexer, off the main thread
// (chain.worker): for the owner's results, the public entries page and the
// draw check, none of which take Mitome's server's word for what's on chain.
import type { ChainAnnouncementCheck, ChainDrawCheck, ChainReply, ChainSnapshot } from './chain.worker';

/**
 * One worker for a request/reply round. The request goes out only after the
 * worker says "ready": a module worker still loading WebAssembly (top-level
 * await) drops messages that arrive before its handler exists.
 */
export function runWorker<Req extends { id: number }, Reply>(make: () => Worker, request: Req): Promise<Reply> {
  const worker = make();
  return new Promise<Reply>((resolve, reject) => {
    worker.onmessage = (e: MessageEvent<Reply | { op: 'ready' }>) => {
      if ((e.data as { op?: string })?.op === 'ready') return worker.postMessage(request);
      worker.terminate();
      resolve(e.data as Reply);
    };
    worker.onerror = (e) => (worker.terminate(), reject(new Error(e.message || 'Worker failed')));
  });
}

const chainWorker = () => new Worker(new URL('./chain.worker.ts', import.meta.url), { type: 'module', name: 'mitome-chain' });

/**
 * A form's public state on Midnight; with `draw`, also the fingerprint those draw
 * results would have; with `announcements`, which were signed by the contract's owner key.
 */
export async function readChain(network: string, contractAddress: string, draw?: ChainDrawCheck, announcements?: ChainAnnouncementCheck[]): Promise<ChainSnapshot> {
  const reply = await runWorker<{ id: number; network: string; contractAddress: string; draw?: ChainDrawCheck; announcements?: ChainAnnouncementCheck[] }, ChainReply>(chainWorker, {
    id: 0,
    network,
    contractAddress,
    draw,
    announcements,
  });
  if (!reply.ok) throw new Error(reply.error);
  return reply.chain;
}
