// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The API's one connection to Midnight: Mitome's sponsor wallet and the
// providers built on it. Everything that spends DUST (deploys, owner actions,
// sponsored answers) goes through `exclusive`, so two transactions never try
// to pay with the same DUST at once; reads and waits run freely.
import { WebSocket } from 'ws';
import { deployContract, submitCallTx } from '@midnight-ntwrk/midnight-js-contracts';
import { createLedger9MidnightProvider, createLedger9WalletProvider } from '@midnight-ntwrk/midnight-js-types';
import type { EnvironmentConfiguration } from '@midnight-ntwrk/testkit-js';
import { CompiledFormContract, ledger, zkConfigPath, type Ledger } from '@mitome/contract';
import { createFormPrivateState } from '@mitome/contract/witnesses';
import { getConfig, type NetworkConfig } from '@mitome/contract/config';
import { MidnightWalletProvider, resolveWallet, saveWalletState, syncWallet, waitForDust } from '@mitome/contract/wallet';
import { buildProviders, ledgerState, type VotingProviders as Providers } from '@mitome/contract/providers';
import type { FormConstructorArgs } from '@mitome/contract/form-args';
import type { SealedTransaction } from '@mitome/contract/inspect';
import { log } from '../lib/log.js';

globalThis.WebSocket ??= WebSocket as never;

/** What the owner sees while a form's contract deploys, in order. */
export const PUBLISH_STEPS = ['preparing', 'proving', 'paying', 'sending', 'confirming', 'live'] as const;
export type PublishStep = (typeof PUBLISH_STEPS)[number];

export type ChainStatus = 'starting' | 'ready' | 'unfunded' | 'error';

/** Rejections that mean "rebuild the proof against fresh state" (see SPEC.md, accepted leaks). */
export const isStaleProof = (e: unknown) =>
  /Custom error: 104|TransactionInvalidError|rejected by the node|ran out of gas budget/.test(
    `${String(e)} ${JSON.stringify(e, Object.getOwnPropertyNames(e ?? {}))}`,
  );

/** Wraps one method of a provider so `before` runs first; everything else passes through. */
function tap<T extends object>(target: T, method: string, before: () => void): T {
  return new Proxy(target, {
    get(t, key, receiver) {
      const value = Reflect.get(t, key, receiver);
      if (typeof value !== 'function') return value;
      if (key === method)
        return (...args: unknown[]) => {
          before();
          return value.apply(t, args);
        };
      return value.bind(t);
    },
  });
}

class Chain {
  status: ChainStatus = 'starting';
  readonly config: NetworkConfig = getConfig();
  private sponsor!: MidnightWalletProvider;
  private providers!: Providers;
  private lock: Promise<unknown> = Promise.resolve();

  get network() {
    return process.env['MIDNIGHT_NETWORK'] ?? 'local';
  }

  /** The sponsor's address, for topping it up from a faucet. */
  get sponsorAddress(): string | undefined {
    return this.sponsor ? String(this.sponsor.unshieldedKeystore.getBech32Address()) : undefined;
  }

  async start(): Promise<void> {
    const envConfig: EnvironmentConfiguration = { walletNetworkId: this.config.networkId, ...this.config };
    try {
      this.sponsor = await MidnightWalletProvider.build(log, envConfig, resolveWallet(this.network, 'SPONSOR').secret);
      await this.sponsor.start();
      await syncWallet(log, this.sponsor.wallet, this.network === 'local' ? 10 * 60_000 : 120 * 60_000);
      this.providers = buildProviders(this.sponsor, zkConfigPath, this.config, 'memory');
      // A fresh local devnet's genesis DUST is worth nothing until the first block.
      if (this.network === 'local') await waitForDust(log, this.sponsor.wallet, 1, 10 * 60_000, this.config.indexer);
      this.status = 'ready';
      log.info(`Midnight (${this.network}) ready; sponsor ${this.sponsorAddress}`);
      await saveWalletState(log, this.sponsor.wallet).catch(() => undefined);
    } catch (err) {
      this.status = 'error';
      log.error({ err }, 'Midnight connection failed');
    }
  }

  async stop(): Promise<void> {
    if (this.sponsor) {
      await saveWalletState(log, this.sponsor.wallet).catch(() => undefined);
      await this.sponsor.stop();
    }
  }

  private requireReady() {
    if (this.status !== 'ready') throw new Error(`Midnight is not ready (${this.status})`);
  }

  /** Runs `fn` alone: nothing else spends the sponsor's DUST meanwhile. */
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.lock.then(fn, fn);
    this.lock = run.catch(() => undefined);
    return run;
  }

  /** The providers, with each stage of a transaction reported as it starts. */
  private reporting(onStep: (s: PublishStep) => void): Providers {
    const base = this.providers;
    return {
      ...base,
      proofProvider: tap(base.proofProvider, 'proveTx', () => onStep('proving')),
      walletProvider: createLedger9WalletProvider({
        balanceTx: (tx, ttl) => {
          onStep('paying');
          return this.sponsor.balanceTx(tx, ttl);
        },
        getCoinPublicKey: () => this.sponsor.getCoinPublicKey(),
        getEncryptionPublicKey: () => this.sponsor.getEncryptionPublicKey(),
      }),
      midnightProvider: createLedger9MidnightProvider((tx) => {
        onStep('sending');
        return this.sponsor.submitTx(tx);
      }),
      publicDataProvider: tap(base.publicDataProvider, 'watchForTxData', () => onStep('confirming')),
    };
  }

  /** Deploys one form's contract; the constructor arguments are public. */
  deployForm(args: FormConstructorArgs, onStep: (s: PublishStep) => void) {
    this.requireReady();
    return this.exclusive(async () => {
      onStep('preparing');
      const deployed = await deployContract(this.reporting(onStep), {
        compiledContract: CompiledFormContract,
        privateStateId: 'FormDeployer',
        initialPrivateState: createFormPrivateState(crypto.getRandomValues(new Uint8Array(32))),
        args,
      } as never);
      const tx = deployed.deployTxData.public;
      return { contractAddress: tx.contractAddress, txId: tx.txId, blockHeight: tx.blockHeight };
    });
  }

  /** Proves and submits an owner-signed action (the owner's browser only signed it). */
  relayOwnerAction(contractAddress: string, circuitId: 'setPhase' | 'addAnswerKey' | 'removeAnswerKey', args: unknown[]) {
    this.requireReady();
    return this.exclusive(async () => {
      const result = await submitCallTx(this.providers, { compiledContract: CompiledFormContract, contractAddress, circuitId, args } as never);
      return { txId: (result as { public: { txId: string } }).public.txId };
    });
  }

  /** Adds the DUST fee to a person's sealed answer and sends it. Returns the transaction id. */
  sponsorAnswer(tx: SealedTransaction): Promise<string> {
    this.requireReady();
    return this.exclusive(async () => this.sponsor.submitTx(await this.sponsor.addDustFeesAndFinalize(tx)));
  }

  /** Waits until a transaction is in a block. */
  watch(txId: string) {
    return this.providers.publicDataProvider.watchForTxData(txId);
  }

  /** A form contract's public state, or null if there is none at that address. */
  async ledgerOf(contractAddress: string): Promise<Ledger | null> {
    const state = await this.providers.publicDataProvider.queryContractState(contractAddress);
    return state ? ledger(ledgerState(state)) : null;
  }

  /** Waits until the indexer has the node's latest block, so state read next is current. */
  async waitForIndexerTip(maxMs = 20_000): Promise<void> {
    const rpc = async (body: object, url: string) =>
      (await (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json()) as Record<string, any>;
    const target = parseInt((await rpc({ id: 1, jsonrpc: '2.0', method: 'chain_getHeader', params: [] }, this.config.node))['result'].number, 16);
    const deadline = Date.now() + maxMs;
    while (Date.now() < deadline) {
      const height = (await rpc({ query: '{ block { height } }' }, this.config.indexer))['data']?.block?.height ?? 0;
      if (height >= target) return;
      await new Promise((r) => setTimeout(r, 1_000));
    }
  }
}

export const chain = new Chain();
