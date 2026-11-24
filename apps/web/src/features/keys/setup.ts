// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Making and restoring an owner's keys, all in the browser:
// - an X25519 key (answers are sealed to it) and a Jubjub signing key, sealed
//   into the vault with a recovery key that is shown once and never sent;
// - the workspace owner key (what forms are deployed with), shared to each
//   member only as a box sealed to their X25519 key.
import {
  boxPublicKey,
  formatRecoveryKey,
  fromBase64Url,
  newBoxKeyPair,
  newRecoveryKey,
  openVault,
  openWorkspaceSecret,
  parseRecoveryKey,
  sealVault,
  sealWorkspaceSecret,
  toBase64Url,
  type VaultContents,
} from '@mitome/crypto';
import { api, type WorkspaceKeys } from '@/lib/api';
import { rememberKeys } from './device-store';

// The Jubjub helpers load Midnight's runtime (WebAssembly); only key setup and signing need it.
const signing = () => import('@mitome/contract/signing');

export interface NewKeys {
  contents: VaultContents;
  /** Shown once, as 14 groups of 4. */
  recoveryKey: string;
  sealed: Uint8Array;
}

export async function createKeys(userId: string): Promise<NewKeys> {
  const { newSigningKey } = await signing();
  const box = newBoxKeyPair();
  const contents: VaultContents = { boxSecretKey: box.secretKey, signingKey: newSigningKey() };
  const recovery = newRecoveryKey();
  return { contents, recoveryKey: formatRecoveryKey(recovery), sealed: sealVault(contents, recovery, userId) };
}

/** Stores the sealed vault and keeps the keys on this device. */
export async function saveKeys(userId: string, keys: NewKeys) {
  await api('/api/vault', { method: 'PUT', body: { sealed: toBase64Url(keys.sealed), boxPublicKey: toBase64Url(boxPublicKey(keys.contents.boxSecretKey)) } });
  await rememberKeys(userId, keys.contents);
}

/**
 * A new recovery key for the keys already on this device, replacing the vault's
 * old seal (a guest keeping their workspace: their first key was never shown).
 */
export async function resealKeys(userId: string, contents: VaultContents): Promise<string> {
  const recovery = newRecoveryKey();
  await api('/api/vault', {
    method: 'PUT',
    body: { sealed: toBase64Url(sealVault(contents, recovery, userId)), boxPublicKey: toBase64Url(boxPublicKey(contents.boxSecretKey)) },
  });
  return formatRecoveryKey(recovery);
}

/** On a new device: the recovery key opens the vault the server holds. */
export async function restoreKeys(userId: string, recoveryText: string): Promise<VaultContents> {
  const recovery = parseRecoveryKey(recoveryText);
  const { vault } = await api<{ vault: { sealed: string } | null }>('/api/vault');
  if (!vault) throw new Error("You haven't set up keys yet");
  const contents = openVault(fromBase64Url(vault.sealed), recovery, userId);
  await rememberKeys(userId, contents);
  return contents;
}

const encodeScalar = (k: bigint) => new TextEncoder().encode(k.toString());
const decodeScalar = (b: Uint8Array) => BigInt(new TextDecoder().decode(b));

/** The first admin makes the workspace's owner key and keeps a share for themselves. */
export async function createWorkspaceKey(workspaceId: string, userId: string, contents: VaultContents) {
  const { newSigningKey, verifyingKeyOf } = await signing();
  const sk = newSigningKey();
  const vk = verifyingKeyOf(sk);
  const share = sealWorkspaceSecret(encodeScalar(sk), [boxPublicKey(contents.boxSecretKey)], workspaceId);
  await api('/api/workspace/keys', {
    method: 'POST',
    body: { signingPublicKey: { x: vk.x.toString(), y: vk.y.toString() }, shares: [{ userId, box: toBase64Url(share) }] },
  });
}

/** The workspace owner key, opened from this member's share. */
export async function workspaceSigningKey(workspaceId: string, contents: VaultContents): Promise<bigint> {
  const keys = await api<WorkspaceKeys>('/api/workspace/keys');
  if (!keys.myShare) throw new Error("You don't hold this workspace's owner key yet");
  return decodeScalar(openWorkspaceSecret(fromBase64Url(keys.myShare), contents.boxSecretKey, workspaceId));
}

/**
 * Any member holding the owner key shares it with teammates who have set up
 * their keys but don't have a share yet. Runs quietly when the app loads.
 */
export async function shareWithNewMembers(workspaceId: string, contents: VaultContents): Promise<number> {
  const keys = await api<WorkspaceKeys>('/api/workspace/keys');
  if (!keys.myShare) return 0;
  const waiting = keys.members.filter((m) => !m.hasShare && m.boxPublicKey);
  if (waiting.length === 0) return 0;
  const secret = openWorkspaceSecret(fromBase64Url(keys.myShare), contents.boxSecretKey, workspaceId);
  const shares = waiting.map((m) => ({ userId: m.userId, box: toBase64Url(sealWorkspaceSecret(secret, [fromBase64Url(m.boxPublicKey!)], workspaceId)) }));
  await api('/api/workspace/keys/shares', { method: 'PUT', body: { shares } });
  return shares.length;
}
