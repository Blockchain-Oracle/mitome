// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Local settings: the checker's signing key is in the git-ignored repo-root .env.local.
for (const file of ['../.env', '../../../.env.local']) {
  const path = fileURLToPath(new URL(file, import.meta.url));
  if (existsSync(path)) process.loadEnvFile(path);
}

const { serve } = await import('@hono/node-server');
const { env } = await import('./env.js');
const { log } = await import('./log.js');
const { pool } = await import('./db.js');
const { pruneSessions } = await import('./sessions.js');
const { default: app } = await import('./app.js');

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => log.info(`Mitome checker on http://localhost:${info.port}`));
setInterval(() => void pruneSessions().catch(() => undefined), 10 * 60_000).unref();

const shutdown = async () => {
  server.close();
  await pool.end();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
