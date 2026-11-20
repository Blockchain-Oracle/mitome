// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Deploys one form contract with the sponsor wallet and records it in
// deployments/<network>.json (committed for preview and preprod).
//
//   MIDNIGHT_NETWORK=preview npx vite-node scripts/deploy-form.ts [name]
//
// Mitome's API deploys real forms itself (S03); this script deploys a
// reference form so anyone can inspect the contract on chain. Its owner and
// checker keys are made here and only their public halves are kept.
import { WebSocket } from 'ws';
import pino from 'pino';
import { x25519 } from '@noble/curves/ed25519.js';
import { deployContract } from '@midnight-ntwrk/midnight-js-contracts';
import type { EnvironmentConfiguration } from '@midnight-ntwrk/testkit-js';
import { loadNetworkEnv, network, isRemote } from './network-env.js';

globalThis.WebSocket = WebSocket as never;
const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info', transport: { target: 'pino-pretty' } });

loadNetworkEnv();
const name = process.argv[2] ?? 'reference-form';

const { getConfig } = await import('../src/config.js');
const { MidnightWalletProvider, resolveWallet, saveWalletState, syncWallet, waitForDust, waitForNightThenDust } = await import('../src/wallet.js');
const { buildProviders } = await import('../src/providers.js');
const { writeDeployment } = await import('../src/deployments.js');
const { CompiledFormContract, zkConfigPath } = await import('../contract/index.js');
const { createFormPrivateState } = await import('../contract/witnesses.js');
const { formConstructorArgs } = await import('../src/form-args.js');
const { newSigningKey, verifyingKeyOf } = await import('../src/signing.js');
const { toHexString } = await import('../src/wire.js');

const config = getConfig();
const envConfig: EnvironmentConfiguration = { walletNetworkId: config.networkId, ...config };

const random32 = () => crypto.getRandomValues(new Uint8Array(32));
const ownerKey = verifyingKeyOf(newSigningKey());
const checkerKey = verifyingKeyOf(newSigningKey());
const rules = random32();

const sponsor = await MidnightWalletProvider.build(logger, envConfig, resolveWallet(network, 'SPONSOR').secret);
await sponsor.start();
try {
  await syncWallet(logger, sponsor.wallet, 120 * 60_000);
  if (isRemote) await waitForNightThenDust(logger, sponsor.wallet, sponsor.unshieldedKeystore, envConfig, config.faucet, { label: 'sponsor' });
  else await waitForDust(logger, sponsor.wallet, 1, 10 * 60_000, config.indexer);

  const t = performance.now();
  const deployed = await deployContract(buildProviders(sponsor, zkConfigPath, config), {
    compiledContract: CompiledFormContract,
    privateStateId: 'FormDeployer',
    initialPrivateState: createFormPrivateState(random32()),
    args: formConstructorArgs({
      formId: random32(),
      ownerKey,
      checkers: [checkerKey],
      rules,
      firstAnswerKey: x25519.getPublicKey(x25519.utils.randomSecretKey()),
    }),
  } as never);
  const tx = deployed.deployTxData.public;
  const file = writeDeployment(network, config.networkId, name, {
    address: tx.contractAddress,
    txId: tx.txId,
    txHash: tx.txHash,
    blockHeight: tx.blockHeight,
    blockHash: tx.blockHash,
    deployer: String(sponsor.unshieldedKeystore.getBech32Address()),
    deployedAt: new Date().toISOString(),
  });
  logger.info(`Deployed ${name} to ${network} at ${tx.contractAddress} (block ${tx.blockHeight}) in ${((performance.now() - t) / 1000).toFixed(1)} s`);
  logger.info(`  rules hash ${toHexString(rules)}; recorded in ${file}`);
  await saveWalletState(logger, sponsor.wallet);
} finally {
  await sponsor.stop();
}
