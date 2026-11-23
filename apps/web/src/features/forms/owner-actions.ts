// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Changing a live form (pause, resume, close, answer keys) is an owner action:
// signed here with the workspace owner key, over the form's address, the
// change and the contract's current nonce. Mitome's server only proves and
// relays it; it can't make one up or replay one.
import { fromHex, toBase64Url, type VaultContents } from '@mitome/crypto';
import { api } from '@/lib/api';
import { workspaceSigningKey } from '@/features/keys/setup';

export type OwnerChange =
  | { action: 'setPhase'; phase: 'OPEN' | 'PAUSED' | 'CLOSED' }
  | { action: 'addAnswerKey' | 'removeAnswerKey'; key: Uint8Array }
  /** Seals a fair draw's result on Midnight (its fingerprint, decimal). */
  | { action: 'recordDraw'; fingerprint: string };
type ActionStatus = { id: string; status: 'running' | 'done' | 'failed'; error: string | null };

const POLL_MS = 1_500;
const MAX_WAIT_MS = 120_000;

export async function runOwnerAction(form: { id: string; contractAddress: string }, workspaceId: string, keys: VaultContents, change: OwnerChange): Promise<ActionStatus> {
  const { OwnerAction, Phase, ownerActionValue, signOwnerAction } = await import('@mitome/contract/signing');
  const sk = await workspaceSigningKey(workspaceId, keys);
  const { chain } = await api<{ chain: { ownerNonce: string } | null }>(`/api/forms/${form.id}/chain`);
  if (!chain) throw new Error('This form has not been published');
  const nonce = BigInt(chain.ownerNonce);
  const instance = fromHex(form.contractAddress);
  const [action, value] =
    change.action === 'setPhase'
      ? [OwnerAction.SET_PHASE, ownerActionValue.phase(Phase[change.phase])]
      : change.action === 'recordDraw'
        ? [OwnerAction.RECORD_DRAW, BigInt(change.fingerprint)]
        : [change.action === 'addAnswerKey' ? OwnerAction.ADD_ANSWER_KEY : OwnerAction.REMOVE_ANSWER_KEY, ownerActionValue.key(change.key)];
  const sig = signOwnerAction(sk, instance, action, value, nonce);
  const signature = { announcement: { x: sig.announcement.x.toString(), y: sig.announcement.y.toString() }, response: sig.response.toString() };
  const body =
    change.action === 'setPhase' || change.action === 'recordDraw'
      ? { ...change, nonce: nonce.toString(), signature }
      : { action: change.action, key: toBase64Url(change.key), nonce: nonce.toString(), signature };
  const { actionId } = await api<{ actionId: string }>(`/api/forms/${form.id}/actions`, { body });
  const deadline = Date.now() + MAX_WAIT_MS;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    const { action: a } = await api<{ action: ActionStatus }>(`/api/forms/${form.id}/actions/${actionId}`);
    if (a.status !== 'running') return a;
  }
  return { id: actionId, status: 'running', error: null };
}
