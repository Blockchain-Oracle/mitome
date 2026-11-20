// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// S00 lab server (local network only): stands in for the parts of Mitome's API
// and checker the browser lab needs, so the browser's side can be measured on
// its own. It is replaced by apps/api and apps/verify.
//
//   GET  /form          the form this server deployed: { contractAddress, rules }
//   POST /pass          { subject } -> a signed pass (what the checker will issue)
//   POST /sponsor       { txHex } -> attaches the DUST fee, submits, waits: { txId, ms }
//
// Run: npm run env:up && npm run wait:dust && npx vite-node scripts/lab-server.ts
import http from 'node:http';
import { WebSocket } from 'ws';
import pino from 'pino';
import { deployContract } from '@midnight-ntwrk/midnight-js-contracts';
import { Transaction, type Binding, type Proof, type SignatureEnabled } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { fromHex } from '@midnight-ntwrk/midnight-js-utils';
import { x25519 } from '@noble/curves/ed25519.js';
import { MidnightWalletProvider, resolveWallet, syncWallet } from '../src/wallet.js';
import { getConfig } from '../src/config.js';
import { buildProviders, ledgerState } from '../src/providers.js';
import { CompiledFormContract, ledger, zkConfigPath } from '../contract/index.js';
import { createFormPrivateState } from '../contract/witnesses.js';
import { NO_NULLIFIER_SEED, newSigningKey, signPass, verifyingKeyOf } from '../src/signing.js';
import { fromHexString, passToWire, toHexString } from '../src/wire.js';

globalThis.WebSocket = WebSocket as never;

const PORT = Number(process.env['LAB_PORT'] ?? 4400);
const PASS_LIFETIME_SECONDS = 3600;
const logger = pino({ level: 'info', transport: { target: 'pino-pretty' } });
const config = getConfig();

const sponsor = await MidnightWalletProvider.build(
  logger,
  {
    walletNetworkId: config.networkId,
    networkId: config.networkId,
    indexer: config.indexer,
    indexerWS: config.indexerWS,
    node: config.node,
    nodeWS: config.nodeWS,
    faucet: config.faucet,
    proofServer: config.proofServer,
  },
  resolveWallet('local').secret,
);
await sponsor.start();
await syncWallet(logger, sponsor.wallet, 10 * 60_000);
const providers = buildProviders(sponsor, zkConfigPath, config);

const checkerSk = newSigningKey();
const rules = crypto.getRandomValues(new Uint8Array(32));
const deployed = await deployContract(providers, {
  compiledContract: CompiledFormContract,
  privateStateId: 'LabFormDeployer',
  initialPrivateState: createFormPrivateState(crypto.getRandomValues(new Uint8Array(32))),
  args: [
    crypto.getRandomValues(new Uint8Array(32)),
    verifyingKeyOf(newSigningKey()),
    [verifyingKeyOf(checkerSk), verifyingKeyOf(newSigningKey())],
    rules,
    0n,
    x25519.getPublicKey(x25519.utils.randomSecretKey()),
  ],
} as never);
const contractAddress: string = deployed.deployTxData.public.contractAddress;
const instance = fromHexString(contractAddress);
logger.info(`lab form deployed at ${contractAddress}`);

async function readBody(req: http.IncomingMessage): Promise<Record<string, string>> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function send(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
  });
  res.end(JSON.stringify(body));
}

http
  .createServer(async (req, res) => {
    if (req.method === 'OPTIONS') return send(res, 204, {});
    try {
      if (req.method === 'GET' && req.url === '/form') {
        const count = ledger(ledgerState(await providers.publicDataProvider.queryContractState(contractAddress))).count;
        return send(res, 200, { contractAddress, rules: toHexString(rules), count: count.toString() });
      }
      if (req.method === 'POST' && req.url === '/pass') {
        const { subject } = await readBody(req);
        const pass = signPass(checkerSk, {
          instance,
          rules,
          subject: BigInt(subject!),
          expiry: BigInt(Math.floor(Date.now() / 1000) + PASS_LIFETIME_SECONDS),
          nullifierSeed: NO_NULLIFIER_SEED,
          checkerIndex: 0,
        });
        return send(res, 200, { pass: passToWire(pass) });
      }
      if (req.method === 'POST' && req.url === '/sponsor') {
        const { txHex } = await readBody(req);
        const t = performance.now();
        const sealed = Transaction.deserialize<SignatureEnabled, Proof, Binding>('signature', 'proof', 'binding', fromHex(txHex!));
        const txId = await sponsor.submitTx(await sponsor.addDustFeesAndFinalize(sealed));
        await providers.publicDataProvider.watchForTxData(txId);
        const ms = Math.round(performance.now() - t);
        logger.info(`sponsored ${txId} in ${ms} ms`);
        return send(res, 200, { txId, ms });
      }
      send(res, 404, { error: 'not found' });
    } catch (e) {
      logger.error(e);
      send(res, 500, { error: String((e as Error)?.message ?? e), detail: JSON.stringify(e, Object.getOwnPropertyNames(e as object)).slice(0, 2000) });
    }
  })
  .listen(PORT, () => logger.info(`lab server on http://localhost:${PORT}`));
