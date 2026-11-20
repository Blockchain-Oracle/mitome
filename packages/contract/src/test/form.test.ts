// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Devnet suite (`npm run env:up && npm run test:local`): the end-to-end flow on a
// real Midnight node, indexer and proof server.
//
// The point of this suite is the S00 question: can a person with NO wallet
// answer a form? Each "person" here has only 32 random bytes. They build, prove
// and seal their answer (src/walletless.ts); the sponsor wallet (Mitome's server)
// attaches the DUST fee and submits, using Midnight's own sponsorship pattern.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { WebSocket } from 'ws';
import { deployContract } from '@midnight-ntwrk/midnight-js-contracts';
import type { ContractAddress } from '@midnight-ntwrk/midnight-js-protocol/v9/compact-runtime';
import { Transaction, type Binding, type Proof, type SignatureEnabled } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { fromHex } from '@midnight-ntwrk/midnight-js-utils';
import { inMemoryPrivateStateProvider, type EnvironmentConfiguration } from '@midnight-ntwrk/testkit-js';
import { x25519 } from '@noble/curves/ed25519.js';
import pino from 'pino';

import { MidnightWalletProvider, resolveWallet, syncWallet, waitForNightThenDust } from '../wallet.js';
import { getConfig } from '../config.js';
import { buildProviders, ledgerState, type VotingProviders as Providers } from '../providers.js';
import { CompiledFormContract, ledger, pureCircuits, zkConfigPath } from '../../contract/index.js';
import { createFormPrivateState, withPass } from '../../contract/witnesses.js';
import { NO_NULLIFIER_SEED, newSigningKey, signPass, verifyingKeyOf } from '../signing.js';
import { proveAndSeal, throwawayWalletProvider } from '../walletless.js';
import { formConstructorArgs } from '../form-args.js';
import { NotAnAnswerError, inspectAnswerTx } from '../inspect.js';

globalThis.WebSocket = WebSocket as never;

const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info', transport: { target: 'pino-pretty' } });
const network = process.env['MIDNIGHT_NETWORK'] ?? 'local';
const random32 = (): Uint8Array => crypto.getRandomValues(new Uint8Array(32));
const secondsSince = (t: number) => ((performance.now() - t) / 1000).toFixed(1);

describe(`Mitome form (${network}): answering with no wallet`, () => {
  let sponsor: MidnightWalletProvider;
  let providers: Providers;
  let contractAddress: ContractAddress;
  let instance: Uint8Array;
  const checkerSk = newSigningKey();
  const rules = random32();
  const config = getConfig();

  beforeAll(async () => {
    const envConfig: EnvironmentConfiguration = {
      walletNetworkId: config.networkId,
      networkId: config.networkId,
      indexer: config.indexer,
      indexerWS: config.indexerWS,
      node: config.node,
      nodeWS: config.nodeWS,
      faucet: config.faucet,
      proofServer: config.proofServer,
    };
    const setup = resolveWallet(network, 'SPONSOR');
    sponsor = await MidnightWalletProvider.build(logger, envConfig, setup.secret);
    await sponsor.start();
    await syncWallet(logger, sponsor.wallet, network === 'local' ? 10 * 60_000 : 120 * 60_000);
    // Synced is not funded: on a remote network, wait for faucet NIGHT and DUST.
    if (network !== 'local') {
      await waitForNightThenDust(logger, sponsor.wallet, sponsor.unshieldedKeystore, envConfig, config.faucet, { label: 'sponsor' });
    }
    providers = buildProviders(sponsor, zkConfigPath, config);
  });

  afterAll(async () => {
    if (sponsor) await sponsor.stop();
  });

  /** A person: 32 random bytes, a throwaway key pair, and private state in memory. */
  function person() {
    return {
      secret: random32(),
      providers: {
        ...providers,
        walletProvider: throwawayWalletProvider(),
        privateStateProvider: inMemoryPrivateStateProvider(),
      },
    };
  }

  /** Mitome's sponsor: adds the DUST fee to a sealed answer and submits it. */
  async function sponsorAndSubmit(txHex: string): Promise<string> {
    const sealed = Transaction.deserialize<SignatureEnabled, Proof, Binding>('signature', 'proof', 'binding', fromHex(txHex));
    const paid = await sponsor.addDustFeesAndFinalize(sealed);
    return sponsor.submitTx(paid);
  }

  async function queryLedger() {
    return ledger(ledgerState(await providers.publicDataProvider.queryContractState(contractAddress)));
  }

  async function sealAnswer(p: ReturnType<typeof person>, label: string) {
    const subject = pureCircuits.subjectKey(p.secret);
    const pass = signPass(checkerSk, {
      instance,
      rules,
      subject,
      nullifierSeed: NO_NULLIFIER_SEED,
      checkerIndex: 0,
    });
    await p.providers.privateStateProvider.forContract(contractAddress).set(label, withPass(createFormPrivateState(p.secret), pass));
    const t = performance.now();
    const sealed = await proveAndSeal(p.providers, {
      compiledContract: CompiledFormContract,
      contractAddress,
      circuitId: 'submitChecked',
      args: [random32()],
      privateStateId: label,
    } as never);
    logger.info(`[${label}] built + proved + sealed in ${secondsSince(t)} s (${(sealed.txHex.length / 2 / 1024).toFixed(0)} KiB)`);
    return sealed;
  }

  it('deploys a form (server-side; the constructor arguments are public)', async () => {
    const t = performance.now();
    const deployed = await deployContract(providers, {
      compiledContract: CompiledFormContract,
      privateStateId: 'FormDeployer',
      initialPrivateState: createFormPrivateState(random32()),
      args: formConstructorArgs({
        formId: random32(),
        ownerKey: verifyingKeyOf(newSigningKey()),
        checkers: [verifyingKeyOf(checkerSk)],
        rules,
        firstAnswerKey: x25519.getPublicKey(x25519.utils.randomSecretKey()),
      }),
    } as never);
    contractAddress = deployed.deployTxData.public.contractAddress;
    instance = Uint8Array.from(Buffer.from(contractAddress, 'hex'));
    logger.info(`deployed ${contractAddress} in ${secondsSince(t)} s`);
    expect((await queryLedger()).count).toBe(0n);
  });

  it('a person with no wallet answers; the sponsor pays the fee', async () => {
    const p = person();
    const { txHex } = await sealAnswer(p, 'PersonA');
    // What the sponsor checks before paying: one call to an answer circuit.
    const inspected = inspectAnswerTx(fromHex(txHex));
    expect(inspected.circuit).toBe('submitChecked');
    expect(inspected.contractAddress).toBe(contractAddress);
    const t = performance.now();
    const paid = await sponsor.addDustFeesAndFinalize(inspected.tx);
    // Once the sponsor has added its fee, it is no longer a bare answer.
    expect(() => inspectAnswerTx(paid.serialize())).toThrow(NotAnAnswerError);
    const txId = await sponsor.submitTx(paid);
    await providers.publicDataProvider.watchForTxData(txId);
    logger.info(`sponsored + included in ${secondsSince(t)} s`);
    const l = await queryLedger();
    expect(l.count).toBe(1n);
    expect(l.receipts.member(pureCircuits.nullifier(p.secret, instance))).toBe(true);
  });

  it('a proof submitted 30 s after it was made, with nothing in between, is accepted', async () => {
    const before = (await queryLedger()).count;
    const p = person();
    const sealed = await sealAnswer(p, 'PersonLater');
    await new Promise((r) => setTimeout(r, 30_000));
    const txId = await sponsorAndSubmit(sealed.txHex);
    await providers.publicDataProvider.watchForTxData(txId);
    expect((await queryLedger()).count).toBe(before + 1n);
  });

  // Node error 104 (`Transcript`, "ran out of gas budget"): a proof declares the
  // bytes its call will write, sized against the state when it was built
  // (ledger 9.1.0.2 notes). Inserting into the receipts map can write more once
  // other answers have changed the map's trie shape, so a proof built before
  // another answer landed can be rejected. The fix the app uses: rebuild and
  // resubmit against fresh state.
  // Rejected at submission (104) or when the block was applied (TransactionInvalid).
  const isStale = (e: unknown) =>
    /Custom error: 104|TransactionInvalidError|rejected by the node/.test(
      JSON.stringify(e, Object.getOwnPropertyNames(e as object)) + String(e),
    );
  const BLOCK_MS = 6_000;

  /** Waits until the indexer has caught up with the node's latest block. */
  async function waitForIndexerTip() {
    const nodeTip = async () => {
      const res = await fetch(config.node, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: 1, jsonrpc: '2.0', method: 'chain_getHeader', params: [] }),
      });
      return parseInt(((await res.json()) as { result: { number: string } }).result.number, 16);
    };
    const target = await nodeTip();
    for (let i = 0; i < 20; i++) {
      const res = await fetch(config.indexer, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: '{ block { height } }' }),
      });
      const height = ((await res.json()) as { data?: { block?: { height: number } } }).data?.block?.height ?? 0;
      if (height >= target) return;
      await new Promise((r) => setTimeout(r, 1_000));
    }
  }

  async function submitWithRetry(p: ReturnType<typeof person>, label: string, sealed?: { txHex: string }) {
    let current = sealed ?? (await sealAnswer(p, label));
    for (let attempt = 1; ; attempt++) {
      try {
        const txId = await sponsorAndSubmit(current.txHex);
        await providers.publicDataProvider.watchForTxData(txId);
        return { attempts: attempt };
      } catch (e) {
        if (!isStale(e) || attempt >= 5) throw e;
        logger.warn(`[${label}] proof went stale; waiting for the indexer, then rebuilding`);
        await new Promise((r) => setTimeout(r, BLOCK_MS));
        await waitForIndexerTip();
        current = await sealAnswer(p, label);
      }
    }
  }

  it('a proof that goes stale because another answer landed is rebuilt and lands', async () => {
    const before = (await queryLedger()).count;
    const early = person();
    const earlySealed = await sealAnswer(early, 'PersonEarly');
    const other = person();
    await submitWithRetry(other, 'PersonOther');
    const { attempts } = await submitWithRetry(early, 'PersonEarly', earlySealed);
    logger.info(`early answer landed after ${attempts} attempt(s)`);
    expect((await queryLedger()).count).toBe(before + 2n);
  });

  it('two people answering at the same moment are both recorded', async () => {
    const before = (await queryLedger()).count;
    const [a, b] = [person(), person()];
    await Promise.all([submitWithRetry(a, 'PersonC'), submitWithRetry(b, 'PersonD')]);
    expect((await queryLedger()).count).toBe(before + 2n);
  });

  it('measures how often a pre-made proof goes stale as the form fills up', async () => {
    let stale = 0;
    const rounds = 8;
    for (let i = 0; i < rounds; i++) {
      const early = person();
      const earlySealed = await sealAnswer(early, `Early${i}`);
      await submitWithRetry(person(), `Between${i}`);
      const { attempts } = await submitWithRetry(early, `Early${i}`, earlySealed);
      if (attempts > 1) stale++;
    }
    const total = (await queryLedger()).count;
    logger.info(`STALE RATE: ${stale}/${rounds} pre-made proofs went stale after one answer landed in between (form now has ${total} answers)`);
    expect(total).toBeGreaterThan(0n);
  });
});
