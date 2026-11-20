// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Shared by the scripts that talk to a remote Midnight network: which network,
// and the repo-root .env.<network> (git-ignored) holding its wallet seeds.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';

export const network = process.env['MIDNIGHT_NETWORK'] ?? 'preview';
export const isRemote = network !== 'local';

const ENV_DIR = fileURLToPath(new URL('../../../', import.meta.url));
export const envFile = `${ENV_DIR}.env.${network}`;
export const sponsorSeedVar = `MIDNIGHT_${network.toUpperCase()}_SPONSOR_SEED`;

/** Loads .env.<network> into process.env; variables already set win. */
export function loadNetworkEnv(): void {
  if (!isRemote) return;
  for (const [key, value] of Object.entries(loadEnv(network, ENV_DIR, ''))) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

/** Adds a variable to .env.<network>, readable only by this user. */
export function appendNetworkEnv(key: string, value: string): void {
  fs.appendFileSync(envFile, `${key}=${value}\n`, { mode: 0o600 });
  fs.chmodSync(envFile, 0o600);
  process.env[key] = value;
}
