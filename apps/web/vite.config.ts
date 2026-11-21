// Midnight-safe Vite setup (wasm, Node polyfills, optimizeDeps exclusions) from
// midnight-examples' mnkit UI template (Apache-2.0), plus TanStack Router file
// routes and Tailwind v4 as their docs recommend.
//
// Not copied: vite-plugin-top-level-await. It exists for browsers without
// native top-level await, and it rewraps every chunk in an async function and
// re-prints it unminified (the app's entry grew from ~250 KB to 914 KB). Our
// target is esnext, where every supported browser runs top-level await (which
// Midnight's WebAssembly loaders use) natively.
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import wasm from 'vite-plugin-wasm';
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import { THEME_BOOT_SCRIPT } from '../../packages/ui/src/lib/theme-boot';

/** Applies the saved theme in <head>, before the stylesheet paints. */
const themeBoot = (): Plugin => ({
  name: 'mitome-theme-boot',
  transformIndexHtml: () => [{ tag: 'script', children: THEME_BOOT_SCRIPT, injectTo: 'head-prepend' }],
});

/** Node built-ins Midnight's libraries import, for the page and the answer worker alike. */
const NODE_POLYFILLS = { include: ['buffer', 'process', 'util', 'crypto', 'stream'] as const, globals: { Buffer: true, process: true } } as const;

export default defineConfig({
  plugins: [
    themeBoot(),
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    wasm(),
    nodePolyfills(NODE_POLYFILLS),
  ],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  optimizeDeps: {
    // Loaded lazily by the respondent page; pre-bundled up front so the dev
    // server doesn't reload the page when someone first reaches those steps.
    include: ['@zkpassport/sdk', 'qrcode', 'simple-icons'],
    exclude: ['@midnightntwrk/ledger-v9', '@midnightntwrk/onchain-runtime-v4', '@midnight-ntwrk/midnight-js-protocol', '@midnightntwrk/zkir-v3', '@midnightntwrk/wallet-sdk-prover-client'],
    esbuildOptions: { target: 'esnext' },
  },
  worker: { format: 'es', plugins: () => [wasm(), nodePolyfills(NODE_POLYFILLS)] },
  server: {
    port: 5174,
    fs: { allow: [path.resolve(__dirname, '../..')] },
    proxy: {
      // Midnight's public parameters (bls_midnight_2p<k>) and its own circuit
      // keys. srs.midnight.network sends no CORS headers, so the page reads them
      // from its own origin; the prover checks each file's SHA-256 against the
      // ledger release. Production serves the same path from a mirror.
      '/srs': { target: 'https://srs.midnight.network', changeOrigin: true, rewrite: (p) => p.replace(/^\/srs/, '') },
    },
  },
  build: { target: 'esnext' },
});
