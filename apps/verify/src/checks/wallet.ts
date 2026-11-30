// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// "Holds a token or NFT" and "on the owner's wallet list": the person signs one
// Sign-In with Ethereum (EIP-4361) message, made here with a single-use nonce.
// Signing costs nothing and moves nothing. viem verifies it, smart-contract
// wallets included (ERC-1271 / ERC-6492), then reads the balance on the
// check's chain. The address itself is not kept: only a keyed hash as the
// nullifier seed.
import { createPublicClient, erc20Abi, erc721Abi, fallback, getAddress, http, isAddress, type PublicClient } from 'viem';
import { base, mainnet } from 'viem/chains';
import { createSiweMessage, generateSiweNonce, parseSiweMessage } from 'viem/siwe';
import type { CheckKind } from '@mitome/form-schema';
import { env } from '../env.js';
import { log } from '../log.js';
import { onList } from '../lists.js';
import { seedFor } from '../seeds.js';
import { clearPending, fail, markPassed, setPending, type FormForChecks, type Session } from '../sessions.js';

const CHALLENGE_TTL_MS = 10 * 60_000;
const CHAINS = { ethereum: mainnet, base } as const;
const clients: Record<keyof typeof CHAINS, PublicClient> = {
  ethereum: createPublicClient({ chain: mainnet, transport: fallback(env.ETHEREUM_RPC_URLS.map((u) => http(u, { timeout: 8_000 }))) }) as PublicClient,
  base: createPublicClient({ chain: base, transport: fallback(env.BASE_RPC_URLS.map((u) => http(u, { timeout: 8_000 }))) }) as PublicClient,
};
/**
 * The page the person signs on: wallets compare the message's domain with it. Mitome answers on more than
 * one address, so the message names the one the request came from (the first when it names none of them).
 */
const appUrls = env.APP_ORIGINS.map((origin) => new URL(origin));
const appUrlFor = (origin: string | undefined) => appUrls.find((url) => url.origin === origin) ?? appUrls[0]!;

type Pending = { nonce: string; chain: keyof typeof CHAINS; expiresAt: number; domain?: string };

function walletChecks(f: FormForChecks) {
  const token = f.checks.find((c) => c.kind === 'token');
  const list = f.checks.find((c) => c.kind === 'wallet');
  if (!token && !list) return fail(422, 'This form has no wallet check');
  return { token: token?.kind === 'token' ? token : undefined, list: list?.kind === 'wallet' ? list : undefined };
}

/** The message to sign, for the address the person's wallet chose. */
export async function walletChallenge(session: Session, f: FormForChecks, address: string, origin?: string) {
  const { token } = walletChecks(f);
  const appUrl = appUrlFor(origin);
  if (!isAddress(address)) return fail(422, "That isn't a wallet address");
  const chain = token?.chain ?? 'ethereum';
  const nonce = generateSiweNonce();
  const issuedAt = new Date();
  await setPending(session.id, 'wallet', { nonce, chain, expiresAt: issuedAt.getTime() + CHALLENGE_TTL_MS, domain: appUrl.host } satisfies Pending);
  return {
    chainId: CHAINS[chain].id,
    message: createSiweMessage({
      domain: appUrl.host,
      uri: appUrl.origin,
      address: getAddress(address),
      chainId: CHAINS[chain].id,
      nonce,
      version: '1',
      issuedAt,
      expirationTime: new Date(issuedAt.getTime() + CHALLENGE_TTL_MS),
      statement: `Prove you control this wallet for the form "${f.title}". This is free and moves no funds.`,
    }),
  };
}

export async function verifyWallet(session: Session, f: FormForChecks, message: string, signature: `0x${string}`) {
  const { token, list } = walletChecks(f);
  const pending = session.pending['wallet'] as Pending | undefined;
  if (!pending || pending.expiresAt < Date.now()) return fail(410, 'That request expired. Connect your wallet again.');
  await clearPending(session.id, 'wallet');

  const client = clients[pending.chain];
  const parsed = parseSiweMessage(message);
  let valid = false;
  try {
    valid = await client.verifySiweMessage({ message, signature, domain: pending.domain ?? appUrls[0]!.host, nonce: pending.nonce });
  } catch (err) {
    log.warn({ err }, 'wallet signature check failed');
  }
  if (!valid || !parsed.address || parsed.chainId !== CHAINS[pending.chain].id) return fail(422, "That signature didn't check out. Try again.");
  const address = parsed.address.toLowerCase();

  const passed: CheckKind[] = [];
  if (token) {
    let balance: bigint;
    try {
      balance = await client.readContract({
        address: getAddress(token.contract),
        abi: token.standard === 'erc20' ? erc20Abi : erc721Abi,
        functionName: 'balanceOf',
        args: [parsed.address],
      });
    } catch (err) {
      log.warn({ err, chain: pending.chain }, 'balance read failed');
      return fail(503, `We couldn't read ${token.label} balances just now. Try again in a moment.`);
    }
    if (balance < BigInt(token.minBalance)) return fail(403, `This form is for people who hold ${token.label}`);
    passed.push('token');
  }
  if (list) {
    if (!(await onList(list.list.listId, 'wallet', address))) return fail(403, "This wallet isn't on the list for this form");
    passed.push('wallet');
  }
  await markPassed(session.id, passed, { kind: 'wallet', value: seedFor('wallet', address, f.contractAddress) });
}
