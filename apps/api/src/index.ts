// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Local settings: apps/api/.env, and for each remote network the repo-root
// .env.<network> that holds its sponsor wallet's seed (all git-ignored). A
// server sets the same variables in its environment instead.
const networkNames = (process.env['MIDNIGHT_NETWORKS'] ?? process.env['MIDNIGHT_NETWORK'] ?? 'local').split(',').map((n) => n.trim());
for (const file of ['../.env', ...networkNames.map((n) => `../../../.env.${n}`)]) {
  const path = fileURLToPath(new URL(file, import.meta.url));
  if (existsSync(path)) process.loadEnvFile(path);
}

const { serve } = await import('@hono/node-server');
const { env } = await import('./env.js');
const { log } = await import('./lib/log.js');
const { migrateDatabase, pool } = await import('./db/client.js');
const { default: app } = await import('./app.js');
const { startChains, stopChains } = await import('./midnight/chain.js');
const { failInterruptedPublishes } = await import('./services/publish.js');
const { pruneAbandoned, resumeInFlightAnswers } = await import('./services/answers.js');
const { startWebhookWorker } = await import('./services/webhooks.js');
const { startDrawService, stopDrawService } = await import('./services/draws.js');
const { startDigests } = await import('./services/digest.js');
const { startReminders } = await import('./services/push.js');

await migrateDatabase();
await failInterruptedPublishes();

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => log.info(`Mitome API on http://localhost:${info.port}`));

// Each network's connection syncs in the background; routes that need one say so until it's ready.
for (const started of startChains()) {
  void started.then((c) => (c.status === 'ready' ? resumeInFlightAnswers(c.network) : undefined)).catch((err) => log.error({ err }, 'resuming answers failed'));
}
startWebhookWorker();
startDrawService();
startDigests();
startReminders();
setInterval(() => void pruneAbandoned().catch(() => undefined), 60 * 60_000).unref();

const shutdown = async () => {
  log.info('shutting down');
  server.close();
  stopDrawService();
  await stopChains();
  await pool.end();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
