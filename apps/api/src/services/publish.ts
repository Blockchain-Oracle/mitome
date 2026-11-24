// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Publishing a form: a snapshot of the document becomes a version, and the
// first publish deploys the form's own contract. Later publishes that only
// change questions, wording or theme are instant (no new contract); checks
// and opening/closing times are sealed into the contract, so changing those
// redeploys it, which is only allowed before the first answer.
import { EventEmitter } from 'node:events';
import { and, count, desc, eq, inArray, isNotNull, max } from 'drizzle-orm';
import { sha256 } from '@noble/hashes/sha2.js';
import { FormDocumentSchema, formHasChecks, rulesHash, type FormDocument } from '@mitome/form-schema';
import { equalBytes, toHex } from '@mitome/crypto';
import { formConstructorArgs } from '@mitome/contract/form-args';
import { env, networks, type Network } from '../env.js';
import { db } from '../db/client.js';
import { form, formVersion, publishJob, submission, user, vault, workspaceKey } from '../db/schema.js';
import { allow } from '../lib/rate-limit.js';
import { newId } from '../lib/ids.js';
import { log } from '../lib/log.js';
import { fail } from '../lib/http.js';
import { pointToBigints } from '../lib/encoding.js';
import { chainFor, NETWORK_NAMES, type PublishStep } from '../midnight/chain.js';

export type PublishEvent = { step: PublishStep | 'failed'; contractAddress?: string; error?: string };

const events = new EventEmitter();
events.setMaxListeners(0);
/** Every event of recent jobs, so a page that connects late still sees each step. */
const history = new Map<string, PublishEvent[]>();
const HISTORY_KEEP_MS = 15 * 60_000;

function emit(jobId: string, event: PublishEvent) {
  const past = history.get(jobId) ?? [];
  past.push(event);
  history.set(jobId, past);
  events.emit(jobId, event);
  if (event.step === 'live' || event.step === 'failed') setTimeout(() => history.delete(jobId), HISTORY_KEEP_MS).unref();
}

/**
 * Replays the job's events so far, then delivers new ones, with nothing lost
 * in between (both happen in one tick). Returns false when this server has no
 * history for the job (it ran before a restart); the caller then reads the
 * saved state instead.
 */
export function onPublishEvent(jobId: string, listener: (e: PublishEvent) => void): { replayed: boolean; off: () => void } {
  const past = history.get(jobId);
  past?.forEach(listener);
  events.on(jobId, listener);
  return { replayed: past !== undefined, off: () => void events.off(jobId, listener) };
}

const formIdBytes = (id: string) => sha256(new TextEncoder().encode(`mitome:form:${id}`));
const unix = (s?: number) => BigInt(s ?? 0);

function checkerKeys() {
  if (!env.CHECKER_VERIFYING_KEY) return null;
  const [x, y] = env.CHECKER_VERIFYING_KEY.split(',');
  return [{ x: BigInt(x!), y: BigInt(y!) }] as const;
}

const DAY = 24 * 60 * 60_000;

export type PublishResult = { kind: 'version'; version: number } | { kind: 'deploy'; jobId: string; version: number };

export async function publishForm(formId: string, organizationId: string, userId: string, requested?: Network): Promise<PublishResult> {
  const [row] = await db.select().from(form).where(and(eq(form.id, formId), eq(form.organizationId, organizationId))).limit(1);
  if (!row || row.archivedAt || row.deletedAt) return fail(404, 'No such form');
  if (row.status === 'publishing') return fail(409, 'This form is already being published');
  if (row.status === 'closed') return fail(409, 'This form is closed for good; duplicate it to publish again');

  const parsed = FormDocumentSchema.safeParse(row.draft);
  if (!parsed.success) return fail(422, `This form isn't ready to publish: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
  const doc: FormDocument = parsed.data;
  if (doc.blocks.length === 0) return fail(422, 'Add at least one question first');

  const rules = rulesHash(doc);
  const nextVersion = ((await db.select({ v: max(formVersion.version) }).from(formVersion).where(eq(formVersion.formId, formId)))[0]?.v ?? 0) + 1;

  // A form stays on the network it was first published to; a new one goes where the owner picked.
  const network = (row.contractAddress ? row.network : requested ?? networks[0]) as Network;
  // Guests ("Try it now") publish on Preview only, a few forms each, within a daily budget for all guests.
  const [who] = await db.select({ isAnonymous: user.isAnonymous }).from(user).where(eq(user.id, userId)).limit(1);
  if (who?.isAnonymous) {
    if (network !== 'preview' && network !== 'local') return fail(403, 'Guest workspaces publish on Midnight Preview. Keep your workspace with a passkey or email to use other networks.');
    const [{ live }] = (await db.select({ live: count() }).from(form).where(and(eq(form.organizationId, organizationId), isNotNull(form.contractAddress)))) as [{ live: number }];
    if (!row.contractAddress && live >= env.GUEST_FORMS_PER_WORKSPACE) {
      return fail(403, `A guest workspace can publish ${env.GUEST_FORMS_PER_WORKSPACE} forms. Keep your workspace with a passkey or email to publish more.`);
    }
    if (!allow('guest-publishes', env.GUEST_PUBLISHES_PER_DAY, DAY)) return fail(429, 'Guest workspaces have published all they can today. Keep your workspace with a passkey or email to publish now.');
  }

  const chain = chainFor(network);
  if (chain.status !== 'ready') return fail(503, `Midnight ${NETWORK_NAMES[network]} isn't ready on this server yet. Try again in a few minutes.`);

  // Already deployed: only a new contract if what the contract enforces changed.
  if (row.contractAddress) {
    const onChain = await chain.ledgerOf(row.contractAddress);
    // The draw is part of the rules people entered under: its winner count can't change once anyone has.
    const [published] = row.publishedVersion
      ? await db.select({ document: formVersion.document }).from(formVersion).where(and(eq(formVersion.formId, formId), eq(formVersion.version, row.publishedVersion))).limit(1)
      : [];
    const sameDraw = (published?.document.settings.draw?.winners ?? null) === (doc.settings.draw?.winners ?? null);
    const unchanged =
      onChain !== null &&
      sameDraw &&
      equalBytes(onChain.rulesHash, rules) &&
      onChain.opensAt === unix(doc.settings.opensAt) &&
      onChain.closesAt === unix(doc.settings.closesAt);
    if (unchanged) {
      await db.transaction(async (tx) => {
        await tx.insert(formVersion).values({ id: newId('ver'), formId, version: nextVersion, document: doc, createdBy: userId });
        await tx.update(form).set({ publishedVersion: nextVersion, publishedAt: new Date(), title: doc.title }).where(eq(form.id, formId));
      });
      return { kind: 'version', version: nextVersion };
    }
    const [{ answers }] = (await db
      .select({ answers: count() })
      .from(submission)
      .where(and(eq(submission.formId, formId), inArray(submission.status, ['submitted', 'recorded'])))) as [{ answers: number }];
    if (answers > 0) return fail(409, "Checks, opening times and the draw can't change after answers arrive. Duplicate the form to change them.");
  }

  const [key] = await db.select().from(workspaceKey).where(eq(workspaceKey.organizationId, organizationId)).limit(1);
  if (!key) return fail(409, "Set up your workspace's owner key first");
  const [myVault] = await db.select().from(vault).where(eq(vault.userId, userId)).limit(1);
  if (!myVault) return fail(409, 'Set up your keys first, so answers can be sealed to you');
  const checkers = checkerKeys();
  if (formHasChecks(doc) && !checkers) return fail(503, 'Verification is not configured on this server');

  const args = formConstructorArgs({
    formId: formIdBytes(formId),
    ownerKey: pointToBigints(key.signingPublicKey),
    checkers: checkers ?? [pointToBigints(key.signingPublicKey)],
    rules,
    opensAt: unix(doc.settings.opensAt),
    closesAt: unix(doc.settings.closesAt),
    firstAnswerKey: myVault.boxPublicKey,
  });

  const jobId = newId('job');
  const previousStatus = row.status;
  await db.transaction(async (tx) => {
    await tx.insert(formVersion).values({ id: newId('ver'), formId, version: nextVersion, document: doc, createdBy: userId });
    await tx.insert(publishJob).values({ id: jobId, formId, version: nextVersion, step: 'preparing' });
    await tx.update(form).set({ status: 'publishing' }).where(eq(form.id, formId));
  });

  // Runs on its own: closing the page doesn't stop a deploy.
  void (async () => {
    const step = (s: PublishStep) => {
      emit(jobId, { step: s });
      void db.update(publishJob).set({ step: s }).where(eq(publishJob.id, jobId)).catch(() => undefined);
    };
    try {
      const deployed = await chain.deployForm(args, step);
      await db.transaction(async (tx) => {
        await tx
          .update(form)
          .set({
            status: 'live',
            contractAddress: deployed.contractAddress,
            network,
            rulesHash: toHex(rules),
            publishedVersion: nextVersion,
            publishedAt: new Date(),
            title: doc.title,
          })
          .where(eq(form.id, formId));
        await tx
          .update(publishJob)
          .set({ status: 'live', step: 'live', contractAddress: deployed.contractAddress, txId: deployed.txId, finishedAt: new Date() })
          .where(eq(publishJob.id, jobId));
      });
      log.info({ formId, contractAddress: deployed.contractAddress }, 'form published');
      emit(jobId, { step: 'live', contractAddress: deployed.contractAddress });
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      log.error({ err, formId }, 'publish failed');
      await db.update(publishJob).set({ status: 'failed', error, finishedAt: new Date() }).where(eq(publishJob.id, jobId));
      await db.update(form).set({ status: previousStatus }).where(eq(form.id, formId));
      emit(jobId, { step: 'failed', error: 'Publishing failed. Nothing was charged to you; try again.' });
    }
  })();

  return { kind: 'deploy', jobId, version: nextVersion };
}

export async function latestPublishJob(formId: string) {
  const [job] = await db.select().from(publishJob).where(eq(publishJob.formId, formId)).orderBy(desc(publishJob.startedAt)).limit(1);
  return job ?? null;
}

/** On start: a deploy that was running when the server stopped can't be resumed. */
export async function failInterruptedPublishes() {
  const running = await db.select().from(publishJob).where(eq(publishJob.status, 'running'));
  for (const job of running) {
    await db.update(publishJob).set({ status: 'failed', error: 'The server restarted during publishing', finishedAt: new Date() }).where(eq(publishJob.id, job.id));
    const [f] = await db.select({ contractAddress: form.contractAddress }).from(form).where(eq(form.id, job.formId)).limit(1);
    await db
      .update(form)
      .set({ status: f?.contractAddress ? 'live' : 'draft' })
      .where(and(eq(form.id, job.formId), eq(form.status, 'publishing')));
  }
}
