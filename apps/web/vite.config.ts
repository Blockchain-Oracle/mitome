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

export default defineConfig({
  plugins: [
    themeBoot(),
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    wasm(),
    nodePolyfills({ include: ['buffer', 'process', 'util', 'crypto', 'stream'], globals: { Buffer: true, process: true } }),
  ],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  optimizeDeps: {
    exclude: ['@midnightntwrk/ledger-v9', '@midnightntwrk/onchain-runtime-v4', '@midnight-ntwrk/midnight-js-protocol', '@midnightntwrk/zkir-v3'],
    esbuildOptions: { target: 'esnext' },
  },
  worker: { format: 'es', plugins: () => [wasm()] },
  server: { port: 5174, fs: { allow: [path.resolve(__dirname, '../..')] } },
  build: { target: 'esnext' },
});
