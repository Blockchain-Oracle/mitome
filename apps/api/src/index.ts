// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Local settings: apps/api/.env, and for a remote network the repo-root
// .env.<network> that holds the sponsor wallet's seed (both git-ignored).
for (const file of ['../.env', `../../../.env.${process.env['MIDNIGHT_NETWORK'] ?? 'local'}`]) {
  const path = fileURLToPath(new URL(file, import.meta.url));
  if (existsSync(path)) process.loadEnvFile(path);
}

const { serve } = await import('@hono/node-server');
const { env } = await import('./env.js');
const { log } = await import('./lib/log.js');
const { migrateDatabase, pool } = await import('./db/client.js');
const { default: app } = await import('./app.js');
const { chain } = await import('./midnight/chain.js');
const { failInterruptedPublishes } = await import('./services/publish.js');
const { pruneAbandoned, resumeInFlightAnswers } = await import('./services/answers.js');
const { startWebhookWorker } = await import('./services/webhooks.js');

await migrateDatabase();
await failInterruptedPublishes();

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => log.info(`Mitome API on http://localhost:${info.port}`));

// The chain connection syncs in the background; routes that need it say so until it's ready.
void chain.start().then(async () => {
  if (chain.status === 'ready') await resumeInFlightAnswers();
});
startWebhookWorker();
setInterval(() => void pruneAbandoned().catch(() => undefined), 60 * 60_000).unref();

const shutdown = async () => {
  log.info('shutting down');
  server.close();
  await chain.stop().catch(() => undefined);
  await pool.end();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
