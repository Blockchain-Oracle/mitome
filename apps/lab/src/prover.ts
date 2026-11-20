// The page's side of Mitome's prover worker: a ledger-v9 ProvingProvider that
// waits for the worker's "ready" before sending anything (see prover.worker.ts).
import type { ProvingProvider } from '@midnight-ntwrk/midnight-js-protocol/v9';

export type ProverProgress = { kind: 'keys' | 'params'; label: string; ms: number; bytes: number };

export function startProver(onProgress: (p: ProverProgress) => void = () => {}) {
  const worker = new Worker(new URL('./prover.worker.ts', import.meta.url), { type: 'module' });
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  let nextId = 0;
  let markReady: () => void;
  const ready = new Promise<void>((r) => (markReady = r));

  worker.onmessage = ({ data }) => {
    if (data.op === 'ready') return markReady();
    if (data.op === 'progress') return onProgress(data);
    if (data.op === 'result') {
      const p = pending.get(data.id);
      pending.delete(data.id);
      if (data.ok) p?.resolve(data.result);
      else p?.reject(new Error(data.error));
    }
  };
  worker.onerror = (e) => {
    for (const p of pending.values()) p.reject(new Error(e.message || 'prover worker failed'));
    pending.clear();
  };

  const call = async <T>(msg: Record<string, unknown>): Promise<T> => {
    await ready;
    const id = nextId++;
    return new Promise<T>((resolve, reject) => {
      pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      worker.postMessage({ ...msg, id });
    });
  };

  const provingProvider: ProvingProvider = {
    check: (preimage) => call({ op: 'check', preimage }),
    prove: (preimage, _keyLocation, binding) => call({ op: 'prove', preimage, binding }),
    lookupKey: (location) => call({ op: 'lookupKey', location }),
  };

  return {
    ready,
    provingProvider,
    /** Loads a circuit's keys (and, if known, the public parameters) ahead of the first proof. */
    warm: (circuit: string, k?: number) => call<void>({ op: 'warm', circuit, k }),
    stop: () => worker.terminate(),
  };
}
