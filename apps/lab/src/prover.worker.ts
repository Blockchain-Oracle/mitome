// Mitome's in-browser prover worker.
//
// Why our own worker: the wallet SDK's WasmProver (2.0.1) posts its request the
// moment it creates a worker, while the worker module is still awaiting its
// WebAssembly (zkir-v3 loads with a top-level await). A message sent before the
// worker registers its handler is dropped, so the proof never starts. Measured in
// S00: posting immediately gets no reply; posting after load gets one. This
// worker says "ready" only once zkir-v3 has loaded, and the page waits for it.
//
// Key material: our form's circuits come from our own origin; Midnight's own
// circuits and the public parameters come through WasmProver's V9 key material
// provider pointed at a same-origin mirror, which checks every file's SHA-256
// against what the ledger release declares. Every download is kept in Cache
// Storage, so a returning visitor proves without downloading anything.
import { check, prove } from '@midnightntwrk/zkir-v3';
import { WasmProver } from '@midnightntwrk/wallet-sdk-prover-client/effect';

const CACHE_NAME = 'mitome-zk-v1';
const ZK_PATH = '/managed/form/';

// Cache-first fetch for the big, content-addressed files (keys, zkir, parameters).
const networkFetch = self.fetch.bind(self);
self.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, self.location.origin);
  const cacheable = (!init?.method || init.method === 'GET') && (url.pathname.startsWith(ZK_PATH) || url.pathname.startsWith('/srs/'));
  if (!cacheable || !('caches' in self)) return networkFetch(input, init);
  const cache = await caches.open(CACHE_NAME);
  const hit = await cache.match(url.toString());
  if (hit) return hit;
  const res = await networkFetch(input, init);
  if (res.ok) await cache.put(url.toString(), res.clone());
  return res;
}) as typeof fetch;

type Progress = { kind: 'keys' | 'params'; label: string; ms: number; bytes: number };
const report = (p: Progress) => self.postMessage({ op: 'progress', ...p });

const builtIn = WasmProver.makeV9KeyMaterialProvider({ source: new URL('/srs/', self.location.origin) });
const memo = new Map<string, Promise<unknown>>();
const once = <T>(key: string, load: () => Promise<T>): Promise<T> => {
  if (!memo.has(key)) memo.set(key, load());
  return memo.get(key) as Promise<T>;
};
const bytes = async (path: string) => {
  const res = await self.fetch(new URL(ZK_PATH + path, self.location.origin));
  if (!res.ok || res.headers.get('content-type')?.includes('text/html')) throw new Error(`missing ${path}`);
  return new Uint8Array(await res.arrayBuffer());
};

const keyMaterial = {
  lookupKey(location: string) {
    if (location.startsWith('midnight/')) return builtIn.lookupKey(location);
    // The prover asks for `contract:<address>/<circuit>?vk=<verifier key hash>`.
    // The verifier-key hash versions the files, so a recompiled contract never
    // reuses cached keys from an older build.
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
      report({ kind: 'keys', label: circuit, ms: performance.now() - t, bytes: proverKey.length });
      return { proverKey, verifierKey, ir };
    });
  },
  getParams(k: number) {
    return once(`params:${k}`, async () => {
      const t = performance.now();
      const p = await builtIn.getParams(k);
      report({ kind: 'params', label: `k=${k}`, ms: performance.now() - t, bytes: p.length });
      return p;
    });
  },
};

type Request =
  | { id: number; op: 'warm'; circuit: string; k?: number }
  | { id: number; op: 'check'; preimage: Uint8Array }
  | { id: number; op: 'prove'; preimage: Uint8Array; binding?: bigint }
  | { id: number; op: 'lookupKey'; location: string };

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    let result: unknown;
    if (data.op === 'warm') {
      await keyMaterial.lookupKey(data.circuit);
      if (data.k !== undefined) await keyMaterial.getParams(data.k);
    } else if (data.op === 'check') result = await check(data.preimage, keyMaterial);
    else if (data.op === 'prove') result = await prove(data.preimage, keyMaterial, data.binding);
    else if (data.op === 'lookupKey') result = await keyMaterial.lookupKey(data.location);
    self.postMessage({ op: 'result', id: data.id, ok: true, result });
  } catch (e) {
    self.postMessage({ op: 'result', id: data.id, ok: false, error: String((e as Error)?.message ?? e) });
  }
};

// zkir-v3 has finished loading by the time this line runs.
self.postMessage({ op: 'ready' });
