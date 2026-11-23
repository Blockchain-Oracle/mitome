// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Owner actions are signed in a member's browser with the workspace owner key
// and only relayed here: the API proves and pays for them but can't make one
// up (the contract checks the signature) or replay one (the nonce).
import { and, eq } from 'drizzle-orm';
import { fromHex } from '@mitome/crypto';
import { OwnerAction, Phase, ownerActionIsValid, ownerActionValue } from '@mitome/contract/signing';
import { db } from '../db/client.js';
import { form, formDraw, ownerAction, workspaceKey } from '../db/schema.js';
import { fail } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { log } from '../lib/log.js';
import { pointToBigints, signatureFromJson, type signatureJson } from '../lib/encoding.js';
import { chainFor } from '../midnight/chain.js';
import type { z } from 'zod';

export type OwnerActionRequest =
  | { action: 'setPhase'; phase: 'OPEN' | 'PAUSED' | 'CLOSED'; nonce: string; signature: z.infer<typeof signatureJson> }
  | { action: 'addAnswerKey' | 'removeAnswerKey'; key: Uint8Array; nonce: string; signature: z.infer<typeof signatureJson> }
  | { action: 'recordDraw'; fingerprint: string; nonce: string; signature: z.infer<typeof signatureJson> };

const STATUS_FOR_PHASE = { OPEN: 'live', PAUSED: 'paused', CLOSED: 'closed' } as const;

export async function relayOwnerAction(formId: string, organizationId: string, userId: string, req: OwnerActionRequest) {
  const [row] = await db.select().from(form).where(and(eq(form.id, formId), eq(form.organizationId, organizationId))).limit(1);
  if (!row?.contractAddress) return fail(404, 'This form has not been published');
  const [key] = await db.select().from(workspaceKey).where(eq(workspaceKey.organizationId, organizationId)).limit(1);
  if (!key) return fail(409, 'This workspace has no owner key');

  const ledger = await chainFor(row.network).ledgerOf(row.contractAddress);
  if (!ledger) return fail(503, "Couldn't read this form's contract; try again");
  if (ledger.ownerNonce.toString() !== req.nonce) return fail(409, 'Another change landed first; refresh and try again');

  if (req.action === 'recordDraw') {
    // Only the draw this server computed by the public rules can be sealed, and only once.
    const [d] = await db.select().from(formDraw).where(eq(formDraw.formId, formId)).limit(1);
    if (!d) return fail(409, "This form hasn't been drawn yet");
    if (d.recordedTxId) return fail(409, 'This draw is already recorded on Midnight');
    if (d.fingerprint !== req.fingerprint) return fail(422, "This isn't this form's draw");
  }

  const instance = fromHex(row.contractAddress);
  const action =
    req.action === 'setPhase'
      ? OwnerAction.SET_PHASE
      : req.action === 'addAnswerKey'
        ? OwnerAction.ADD_ANSWER_KEY
        : req.action === 'removeAnswerKey'
          ? OwnerAction.REMOVE_ANSWER_KEY
          : OwnerAction.RECORD_DRAW;
  const value =
    req.action === 'setPhase' ? ownerActionValue.phase(Phase[req.phase]) : req.action === 'recordDraw' ? BigInt(req.fingerprint) : ownerActionValue.key(req.key);
  const signature = signatureFromJson(req.signature);
  if (!ownerActionIsValid(signature, pointToBigints(key.signingPublicKey), instance, action, value, BigInt(req.nonce))) {
    return fail(403, 'This change was not signed with the workspace owner key');
  }

  const id = newId('act');
  await db.insert(ownerAction).values({ id, formId, action: req.action, value: value.toString(), nonce: req.nonce, requestedBy: userId });
  const args = req.action === 'setPhase' ? [Phase[req.phase], signature] : req.action === 'recordDraw' ? [value, signature] : [req.key, signature];

  void (async () => {
    try {
      const { txId } = await chainFor(row.network).relayOwnerAction(row.contractAddress!, req.action, args);
      await db.update(ownerAction).set({ status: 'done', txId }).where(eq(ownerAction.id, id));
      if (req.action === 'setPhase') await db.update(form).set({ status: STATUS_FOR_PHASE[req.phase] }).where(eq(form.id, formId));
      if (req.action === 'recordDraw') await db.update(formDraw).set({ recordedTxId: txId, recordedAt: new Date() }).where(eq(formDraw.formId, formId));
    } catch (err) {
      log.error({ err, formId, action: req.action }, 'owner action failed');
      await db.update(ownerAction).set({ status: 'failed', error: 'The network refused this change' }).where(eq(ownerAction.id, id));
    }
  })();
  return { actionId: id };
}

export async function ownerActionStatus(formId: string, actionId: string) {
  const [row] = await db.select().from(ownerAction).where(and(eq(ownerAction.id, actionId), eq(ownerAction.formId, formId))).limit(1);
  return row ?? fail(404, 'No such change');
}
