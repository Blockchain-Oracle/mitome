// Adapted from midnight-examples/packages/mnkit/templates/ui/vite.config.ts (Apache-2.0).
import path from 'node:path';
import { defineConfig } from 'vite';
import wasm from 'vite-plugin-wasm';
import topLevelAwait from 'vite-plugin-top-level-await';
import { nodePolyfills } from 'vite-plugin-node-polyfills';

export default defineConfig({
  plugins: [
    wasm(),
    topLevelAwait(),
    nodePolyfills({
      include: ['buffer', 'process', 'util', 'crypto', 'stream'],
      globals: { Buffer: true, process: true },
    }),
  ],
  optimizeDeps: {
    exclude: [
      '@midnightntwrk/ledger-v9',
      '@midnightntwrk/onchain-runtime-v4',
      '@midnight-ntwrk/midnight-js-protocol',
      // WasmProver starts its Web Worker from a file next to its own module
      // (new URL('../../dist/proof-worker-zkir-v3.js', import.meta.url)), so it
      // must be served as-is, not pre-bundled.
      '@midnightntwrk/wallet-sdk-prover-client',
      '@midnightntwrk/zkir-v3',
    ],
  },
  worker: {
    format: 'es',
    plugins: () => [wasm(), topLevelAwait()],
  },
  server: {
    port: 5173,
    fs: { allow: [path.resolve(__dirname, '../..')] },
    proxy: {
      // The public parameters (bls_midnight_2p<k>) and Midnight's own circuit
      // keys. srs.midnight.network sends no CORS headers, so the page reads
      // them from its own origin; WasmProver checks every file's SHA-256
      // against what the ledger release declares. Production serves a mirror.
      '/srs': {
        target: 'https://srs.midnight.network',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/srs/, ''),
      },
    },
  },
  build: { target: 'esnext' },
});
