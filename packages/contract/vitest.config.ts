// Adapted from midnight-examples/examples/voting/vitest.config.ts (Apache-2.0).
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';

const network = process.env['MIDNIGHT_NETWORK'] ?? 'local';
const isRemote = network !== 'local';

// Remote runs read wallet seeds from the repo-root .env.<network>.
const envDir = fileURLToPath(new URL('../../', import.meta.url));
const envFromFile = isRemote ? loadEnv(network, envDir, '') : {};

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    env: envFromFile,
    testTimeout: 10 * 60_000,
    hookTimeout: isRemote ? 150 * 60_000 : 15 * 60_000,
    include: ['src/**/*.test.ts'],
    reporters: ['default'],
    sequence: { concurrent: false },
    fileParallelism: false,
    disableConsoleIntercept: true,
  },
});
