// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Webhooks, signed the Standard Webhooks way (standardwebhooks.com): headers
// webhook-id, webhook-timestamp and webhook-signature = "v1," + base64 of
// HMAC-SHA256(secret, `${id}.${timestamp}.${body}`). The payload carries the
// sealed answer, never plaintext: only the workspace's keys can open it.
import { createHmac, randomBytes } from 'node:crypto';
import { and, asc, eq, isNull, lte, or } from 'drizzle-orm';
import { toBase64Url } from '@mitome/crypto';
import { db } from '../db/client.js';
import { form, submission, webhook, webhookDelivery } from '../db/schema.js';
import { newId } from '../lib/ids.js';
import { log } from '../lib/log.js';
import { webhookUrlProblem } from '../lib/public-url.js';

export const ANSWER_RECORDED = 'answer.recorded';
const RETRY_DELAYS_S = [30, 120, 600, 3_600, 6 * 3_600];
const TIMEOUT_MS = 10_000;

export const newWebhookSecret = () => `whsec_${randomBytes(24).toString('base64')}`;

export function signWebhook(secret: string, id: string, timestamp: number, body: string): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  return `v1,${createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64')}`;
}

/** Queues an answer.recorded delivery for every webhook watching this form. */
export async function enqueueAnswerRecorded(submissionId: string, formId: string, organizationId: string) {
  const hooks = await db
    .select({ id: webhook.id })
    .from(webhook)
    .where(and(eq(webhook.organizationId, organizationId), eq(webhook.enabled, true), or(isNull(webhook.formId), eq(webhook.formId, formId))));
  if (hooks.length === 0) return;
  await db.insert(webhookDelivery).values(hooks.map((h) => ({ id: newId('dlv'), webhookId: h.id, submissionId, event: ANSWER_RECORDED })));
}

async function payloadFor(submissionId: string) {
  const [row] = await db
    .select({ s: submission, f: { id: form.id, slug: form.slug, title: form.title, contractAddress: form.contractAddress, network: form.network } })
    .from(submission)
    .innerJoin(form, eq(form.id, submission.formId))
    .where(eq(submission.id, submissionId))
    .limit(1);
  if (!row) return null;
  return {
    type: ANSWER_RECORDED,
    timestamp: new Date().toISOString(),
    data: {
      form: row.f,
      receiptId: row.s.id,
      txId: row.s.txId,
      nullifier: row.s.nullifier,
      answerKey: row.s.answerKey,
      recordedAt: row.s.recordedAt,
      box: row.s.box ? toBase64Url(row.s.box) : null,
      signature: toBase64Url(row.s.signature),
    },
  };
}

async function deliverDue() {
  const due = await db
    .select({ d: webhookDelivery, url: webhook.url, secret: webhook.secret })
    .from(webhookDelivery)
    .innerJoin(webhook, eq(webhook.id, webhookDelivery.webhookId))
    .where(and(eq(webhookDelivery.status, 'pending'), lte(webhookDelivery.nextAttemptAt, new Date())))
    .orderBy(asc(webhookDelivery.nextAttemptAt))
    .limit(20);
  for (const { d, url, secret } of due) {
    const payload = await payloadFor(d.submissionId);
    if (!payload) {
      await db.update(webhookDelivery).set({ status: 'failed', lastError: 'Answer no longer exists' }).where(eq(webhookDelivery.id, d.id));
      continue;
    }
    const body = JSON.stringify(payload);
    const timestamp = Math.floor(Date.now() / 1000);
    let status: number | undefined;
    // Checked at every delivery too: DNS can change after the webhook was saved.
    let error: string | undefined = (await webhookUrlProblem(url)) ?? undefined;
    if (!error) try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'webhook-id': d.id, 'webhook-timestamp': String(timestamp), 'webhook-signature': signWebhook(secret, d.id, timestamp, body) },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: 'manual',
      });
      status = res.status;
      if (!res.ok) error = `HTTP ${res.status}`;
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
    const attempts = d.attempts + 1;
    if (!error) {
      await db.update(webhookDelivery).set({ status: 'delivered', attempts, responseStatus: status, lastError: null }).where(eq(webhookDelivery.id, d.id));
    } else {
      const delay = RETRY_DELAYS_S[attempts - 1];
      await db
        .update(webhookDelivery)
        .set({
          status: delay === undefined ? 'failed' : 'pending',
          attempts,
          responseStatus: status,
          lastError: error,
          nextAttemptAt: new Date(Date.now() + (delay ?? 0) * 1000),
        })
        .where(eq(webhookDelivery.id, d.id));
    }
  }
}

export function startWebhookWorker() {
  let busy = false;
  setInterval(() => {
    if (busy) return;
    busy = true;
    deliverDue()
      .catch((err: unknown) => log.error({ err }, 'webhook delivery failed'))
      .finally(() => (busy = false));
  }, 5_000).unref();
}
