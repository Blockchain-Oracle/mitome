// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Proving keys for the answer worker (engine.worker.ts).
//
// Our form's circuits come from our own origin; Midnight's own circuits and the
// public parameters come through WasmProver's V9 key material provider pointed
// at a same-origin mirror, which checks every file's SHA-256 against what the
// ledger release declares. Every download is kept in Cache Storage, so a
// returning visitor proves without downloading anything.
import { WasmProver } from '@midnightntwrk/wallet-sdk-prover-client/effect';

const CACHE_NAME = 'mitome-zk-v1';
export const ZK_PATH = '/managed/form/';

export type KeyProgress = { kind: 'keys' | 'params'; label: string; ms: number; bytes: number };

/** Cache-first fetch for the big, content-addressed files (keys, zkir, parameters). */
export function installZkCache() {
  const networkFetch = self.fetch.bind(self);
  self.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, self.location.origin);
    const cacheable = (!init?.method || init.method === 'GET') && url.origin === self.location.origin && (url.pathname.startsWith(ZK_PATH) || url.pathname.startsWith('/srs/'));
    if (!cacheable || url.pathname.endsWith('versions.json') || !('caches' in self)) return networkFetch(input, init);
    const cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(url.toString());
    if (hit) return hit;
    const res = await networkFetch(input, init);
    if (res.ok) await cache.put(url.toString(), res.clone());
    return res;
  }) as typeof fetch;
}

export function keyMaterialProvider(onProgress: (p: KeyProgress) => void = () => {}) {
  const builtIn = WasmProver.makeV9KeyMaterialProvider({ source: new URL('/srs/', self.location.origin) });
  const memo = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, load: () => Promise<T>): Promise<T> => {
    if (!memo.has(key)) memo.set(key, load().catch((err: unknown) => (memo.delete(key), Promise.reject(err))));
    return memo.get(key) as Promise<T>;
  };
  const bytes = async (path: string) => {
    const res = await self.fetch(new URL(ZK_PATH + path, self.location.origin));
    if (!res.ok || res.headers.get('content-type')?.includes('text/html')) throw new Error(`missing ${path}`);
    return new Uint8Array(await res.arrayBuffer());
  };

  const provider = {
    lookupKey(location: string) {
      if (location.startsWith('midnight/')) return builtIn.lookupKey(location);
      // The prover asks for `contract:<address>/<circuit>?vk=<verifier key hash>`.
      // The hash versions the files, so a recompiled contract never reuses
      // cached keys from an older build.
      const [path, query = ''] = location.split('?');
      const circuit = path!.split('/').pop()!;
      const version = new URLSearchParams(query).get('vk') ?? 'unversioned';
      return once(`key:${circuit}:${version}`, async () => {
        const t = performance.now();
        const [proverKey, verifierKey, ir] = await Promise.all([
          bytes(`keys/${circuit}.prover?vk=${version}`),
          bytes(`keys/${circuit}.verifier?vk=${version}`),
          bytes(`zkir/${circuit}.bzkir?vk=${version}`),
        ]);
        onProgress({ kind: 'keys', label: circuit, ms: performance.now() - t, bytes: proverKey.length });
        return { proverKey, verifierKey, ir };
      });
    },
    getParams(k: number) {
      return once(`params:${k}`, async () => {
        const t = performance.now();
        const p = await builtIn.getParams(k);
        onProgress({ kind: 'params', label: `k=${k}`, ms: performance.now() - t, bytes: p.length });
        return p;
      });
    },
  };

  /** Loads a circuit's keys before the first proof, under the version the proof will ask for. */
  async function warm(circuit: string) {
    const res = await fetch(new URL(`${ZK_PATH}versions.json`, self.location.origin), { cache: 'no-cache' });
    const versions = res.ok ? ((await res.json()) as Record<string, string>) : {};
    const vk = versions[circuit];
    await provider.lookupKey(vk ? `warm/${circuit}?vk=${vk}` : circuit);
  }

  return { provider, warm };
}
