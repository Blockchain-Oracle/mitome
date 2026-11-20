// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// One-time local setup (`npm run setup:dev -w @mitome/api`):
// - apps/api/.env with a random BETTER_AUTH_SECRET and Mitome's checker
//   verifying key;
// - the repo-root .env.local with the checker's signing key, which only the
//   checker service (apps/verify) reads.
// Both files are git-ignored. Existing values are kept.
import { existsSync, readFileSync, appendFileSync, chmodSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { newSigningKey, verifyingKeyOf } from '@mitome/contract/signing';

const apiEnv = fileURLToPath(new URL('../.env', import.meta.url));
const rootEnv = fileURLToPath(new URL('../../../.env.local', import.meta.url));
const has = (file: string, key: string) => existsSync(file) && new RegExp(`^${key}=`, 'm').test(readFileSync(file, 'utf8'));
const add = (file: string, key: string, value: string) => {
  appendFileSync(file, `${key}=${value}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
  console.log(`added ${key} to ${file.replace(/.*mitome\//, '')}`);
};

if (!has(apiEnv, 'BETTER_AUTH_SECRET')) add(apiEnv, 'BETTER_AUTH_SECRET', randomBytes(48).toString('base64url'));
if (!has(rootEnv, 'MITOME_CHECKER_SIGNING_KEY')) {
  const sk = newSigningKey();
  const vk = verifyingKeyOf(sk);
  add(rootEnv, 'MITOME_CHECKER_SIGNING_KEY', sk.toString());
  if (!has(apiEnv, 'CHECKER_VERIFYING_KEY')) add(apiEnv, 'CHECKER_VERIFYING_KEY', `${vk.x},${vk.y}`);
}
console.log('Local settings are ready.');
