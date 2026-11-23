// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Mitome's sponsor wallet on a remote network (default: Preview). It deploys
// forms and pays the DUST fee on people's sealed answers.
//
//   MIDNIGHT_NETWORK=preview npx vite-node scripts/sponsor-wallet.ts
//
// The first run makes a seed and keeps it in the repo-root .env.<network>
// (git-ignored, readable only by you). Every run prints the wallet's address,
// waits for tNIGHT from the faucet if it has none, registers the NIGHT for
// DUST generation and waits until there is DUST to spend.
import { WebSocket } from 'ws';
import pino from 'pino';
import type { EnvironmentConfiguration } from '@midnight-ntwrk/testkit-js';
import { appendNetworkEnv, isRemote, loadNetworkEnv, network, sponsorSeedVar } from './network-env.js';

globalThis.WebSocket = WebSocket as never;
const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info', transport: { target: 'pino-pretty' } });

if (!isRemote) {
  logger.error('The local network has genesis-funded wallets; this script is for preview or preprod.');
  process.exit(1);
}
loadNetworkEnv();
if (!process.env[sponsorSeedVar] && !process.env[`MIDNIGHT_${network.toUpperCase()}_SPONSOR_MNEMONIC`]) {
  const seed = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex');
  appendNetworkEnv(sponsorSeedVar, seed);
  logger.info(`Made a new sponsor wallet for '${network}'. Its seed is in .env.${network} (git-ignored). Keep that file.`);
}

const { getConfig } = await import('../src/config.js');
const { MidnightWalletProvider, resolveWallet, saveWalletState, syncWallet, waitForNightThenDust } = await import('../src/wallet.js');
const config = getConfig();
const envConfig: EnvironmentConfiguration = { walletNetworkId: config.networkId, ...config };

const sponsor = await MidnightWalletProvider.build(logger, envConfig, resolveWallet(network, 'SPONSOR').secret);
logger.info(`Sponsor address on ${network}: ${String(sponsor.unshieldedKeystore.getBech32Address())}`);
await sponsor.start();
try {
  // A first sync of a long chain takes hours; it saves its progress as it goes.
  await syncWallet(logger, sponsor.wallet, 24 * 60 * 60_000);
  await waitForNightThenDust(logger, sponsor.wallet, sponsor.unshieldedKeystore, envConfig, config.faucet, { label: 'sponsor' });
  await saveWalletState(logger, sponsor.wallet);
  logger.info('Sponsor wallet is funded and has DUST.');
} finally {
  await sponsor.stop();
}
