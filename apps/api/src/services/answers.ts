// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The sponsor and the answer store.
//
// A person's browser sends: the sealed transaction (their proof), the sealed
// answer box with its signature, and the nullifier and answer key the proof
// records. Before paying anything the sponsor checks the box's signature, that
// the transaction is exactly one answer to this form (inspectAnswerTx), the
// form is open, the response limit and the rate limits. After the block, it
// checks the chain's receipt (nullifier -> answer key) against the row, so a
// stored box is always one the chain vouches for.
import { and, count, eq, inArray, isNull, lt, ne, or } from 'drizzle-orm';
import { NotAnAnswerError, inspectAnswerTx } from '@mitome/contract/inspect';
import { entryLabel } from '@mitome/contract/draw';
import { equalBytes, fromHex, toHex, verifyAnswer, verifyDeletion, verifyRebuild } from '@mitome/crypto';
import { formHasChecks, type FormDocument } from '@mitome/form-schema';
import { db } from '../db/client.js';
import { answerFile, form, formSlugAlias, formVersion, submission } from '../db/schema.js';
import { putFile, removeFile } from '../lib/files.js';
import { env } from '../env.js';
import { fail } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { log } from '../lib/log.js';
import { allow } from '../lib/rate-limit.js';
import { chainFor, isStaleProof } from '../midnight/chain.js';
import { enqueueAnswerRecorded } from './webhooks.js';
import { receiptDraw } from './draws.js';
import { receiptTicket } from './tickets.js';

const HOUR = 60 * 60_000;
const MINUTE = 60_000;

export interface IncomingAnswer {
  tx: Uint8Array;
  nullifier: string;
  answerKey: Uint8Array;
  box: Uint8Array;
  signature: Uint8Array;
  /** Sealed files this answer refers to, uploaded just before it. */
  fileIds?: string[];
}

/** Stores a sealed file for an answer about to be sent. */
export async function storeFile(slug: string, bytes: Uint8Array, ip: string) {
  const { row } = await publishedForm(slug);
  if (row.status !== 'live') fail(410, 'This form is not accepting answers');
  if (!allow(`files:${ip}`, 60, HOUR)) fail(429, 'Too many uploads from your network. Try again later.');
  const id = newId('fil');
  await putFile(id, bytes);
  await db.insert(answerFile).values({ id, formId: row.id, size: bytes.length });
  return { fileId: id };
}

type FormRow = typeof form.$inferSelect;

/** The published document of a live form, or a reason it isn't taking answers. */
export async function publishedForm(slug: string): Promise<{ row: FormRow; document: FormDocument }> {
  // A link the form had before its custom one still leads to it.
  const bySlug = await db.select().from(form).where(eq(form.slug, slug)).limit(1);
  const [row] = bySlug.length
    ? bySlug
    : (await db.select({ form }).from(form).innerJoin(formSlugAlias, eq(formSlugAlias.formId, form.id)).where(eq(formSlugAlias.slug, slug)).limit(1)).map((r) => r.form);
  if (!row || row.archivedAt || row.deletedAt || !row.publishedVersion || !row.contractAddress) return fail(404, 'This form does not exist');
  const [version] = await db
    .select({ document: formVersion.document })
    .from(formVersion)
    .where(and(eq(formVersion.formId, row.id), eq(formVersion.version, row.publishedVersion)))
    .limit(1);
  if (!version) return fail(404, 'This form does not exist');
  return { row, document: version.document };
}

/** Answer states that take a spot (sent and not refused). */
const COUNTED: (typeof submission.$inferSelect.status)[] = ['sponsoring', 'submitted', 'recorded', 'rebuild'];
/** The message for a form whose spots are all taken; the browser shows the owner's own "full" text. */
const FULL = 'This form has reached its response limit';

/** Answers that count toward the response limit (sent and not refused). */
export const recordedCount = async (formId: string) =>
  ((await db.select({ n: count() }).from(submission).where(and(eq(submission.formId, formId), inArray(submission.status, COUNTED))))[0]?.n ?? 0);

function checkTx(bytes: Uint8Array, row: FormRow, document: FormDocument) {
  try {
    const inspected = inspectAnswerTx(bytes);
    if (inspected.contractAddress !== row.contractAddress) fail(422, 'This answer is for a different form');
    const expected = formHasChecks(document) ? 'submitChecked' : 'submitOpen';
    if (inspected.circuit !== expected) fail(422, 'This answer is missing its verification');
    return inspected;
  } catch (err) {
    if (err instanceof NotAnAnswerError) return fail(422, err.message);
    throw err;
  }
}

/** Checks, pays for and sends an answer. Returns its receipt id at once; recording continues in the background. */
export async function acceptAnswer(slug: string, incoming: IncomingAnswer, ip: string) {
  const { row, document } = await publishedForm(slug);
  if (row.status !== 'live') fail(410, row.status === 'paused' ? 'This form is paused' : document.settings.closedMessage);
  const now = Date.now() / 1000;
  if (document.settings.opensAt && now < document.settings.opensAt) fail(410, "This form isn't open yet");
  if (document.settings.closesAt && now >= document.settings.closesAt) fail(410, document.settings.closedMessage);

  const formAddress = fromHex(row.contractAddress!);
  if (!verifyAnswer({ formAddress, answerPublicKey: incoming.answerKey, box: incoming.box, signature: incoming.signature })) {
    fail(422, "The answer's signature doesn't match");
  }
  const inspected = checkTx(incoming.tx, row, document);

  // One live answer per person per form. The same answer sent again (a retry
  // after a lost reply) gets its existing receipt back instead of a second row.
  const [already] = await db
    .select({ id: submission.id, status: submission.status, answerKey: submission.answerKey })
    .from(submission)
    .where(and(eq(submission.formId, row.id), eq(submission.nullifier, incoming.nullifier), ne(submission.status, 'rejected')))
    .limit(1);
  if (already) {
    if (already.answerKey === toHex(incoming.answerKey)) return { receiptId: already.id, status: already.status };
    fail(409, 'You have already answered this form');
  }
  const limit = document.settings.responseLimit;
  if (limit !== undefined && (await recordedCount(row.id)) >= limit) fail(410, FULL);
  if (!allow(`ip:${ip}`, env.SPONSOR_PER_IP_PER_HOUR, HOUR)) fail(429, 'Too many answers from your network. Try again later.');
  if (!allow(`form:${row.id}`, env.SPONSOR_PER_FORM_PER_MINUTE, MINUTE)) fail(429, 'This form is very busy. Try again in a minute.');

  const id = newId('sub');
  try {
    await insertAnswer(id, row.id, inspected.circuit, incoming, limit);
  } catch (err) {
    // Two copies of one answer racing: the unique index lets one in; the other gets its receipt.
    if ((err as { code?: string; cause?: { code?: string } })?.code !== '23505' && (err as { cause?: { code?: string } })?.cause?.code !== '23505') throw err;
    const [winner] = await db
      .select({ id: submission.id, status: submission.status, answerKey: submission.answerKey })
      .from(submission)
      .where(and(eq(submission.formId, row.id), eq(submission.nullifier, incoming.nullifier), ne(submission.status, 'rejected')))
      .limit(1);
    if (winner?.answerKey === toHex(incoming.answerKey)) return { receiptId: winner.id, status: winner.status };
    return fail(409, 'You have already answered this form');
  }
  // Paying and sending waits for a block; the person sees "Sent" now and follows the receipt.
  void send(id, inspected.tx, row.network);
  return { receiptId: id, status: 'sponsoring' as const };
}

async function insertAnswer(id: string, formId: string, circuit: string, incoming: IncomingAnswer, limit?: number) {
  await db.transaction(async (tx) => {
    if (limit !== undefined) {
      // The last spot goes to one person: answers to a capped form queue on the
      // form's row, so the count and the insert can't interleave.
      await tx.select({ id: form.id }).from(form).where(eq(form.id, formId)).for('update');
      const [taken] = await tx.select({ n: count() }).from(submission).where(and(eq(submission.formId, formId), inArray(submission.status, COUNTED)));
      if ((taken?.n ?? 0) >= limit) fail(410, FULL);
    }
    await tx.insert(submission).values({
      id,
      formId,
      circuit: circuit as typeof submission.$inferInsert.circuit,
      nullifier: incoming.nullifier,
      answerKey: toHex(incoming.answerKey),
      box: incoming.box,
      signature: incoming.signature,
    });
    const fileIds = [...new Set(incoming.fileIds ?? [])];
    if (fileIds.length > 0) {
      const attached = await tx
        .update(answerFile)
        .set({ submissionId: id })
        .where(and(inArray(answerFile.id, fileIds), eq(answerFile.formId, formId), isNull(answerFile.submissionId)))
        .returning({ id: answerFile.id });
      if (attached.length !== fileIds.length) fail(422, 'A file in this answer is missing; upload it again');
    }
  });
}

/**
 * A new proof for an answer whose earlier proof went stale. It must be signed
 * by the answer's own one-time key, so only the browser that sent the answer
 * can replace its transaction.
 */
export async function resubmitAnswer(receiptId: string, tx: Uint8Array, signature: Uint8Array) {
  const [row] = await db.select().from(submission).where(eq(submission.id, receiptId)).limit(1);
  if (!row) return fail(404, 'No such receipt');
  const [f] = await db.select().from(form).where(eq(form.id, row.formId)).limit(1);
  if (!verifyRebuild({ formAddress: fromHex(f!.contractAddress!), answerPublicKey: fromHex(row.answerKey), receiptId, tx, signature })) {
    return fail(403, 'Only the browser that sent this answer can send a new proof for it');
  }
  if (row.status !== 'rebuild') return fail(409, `This answer is ${row.status}, not waiting for a new proof`);
  if (row.attempts >= 5) return fail(429, 'This answer was retried too many times');
  const version = await db.select({ document: formVersion.document }).from(formVersion).where(and(eq(formVersion.formId, row.formId), eq(formVersion.version, f!.publishedVersion!)));
  const inspected = checkTx(tx, f!, version[0]!.document);
  await db.update(submission).set({ status: 'sponsoring', attempts: row.attempts + 1, error: null }).where(eq(submission.id, receiptId));
  void send(receiptId, inspected.tx, f!.network);
  return { receiptId, status: 'sponsoring' as const };
}

type SealedTx = Parameters<ReturnType<typeof chainFor>['sponsorAnswer']>[0];

async function send(id: string, tx: SealedTx, network: string | null) {
  try {
    const txId = await chainFor(network).sponsorAnswer(tx);
    await db.update(submission).set({ status: 'submitted', txId }).where(eq(submission.id, id));
    await follow(id);
  } catch (err) {
    // Inclusion can race the error: trust the chain's receipt first.
    if ((await confirmReceipt(id).catch(() => 'missing')) === 'recorded') return;
    await settleFailure(id, err, network);
  }
}

async function settleFailure(id: string, err: unknown, network: string | null) {
  if (isStaleProof(err)) {
    // Let the indexer catch up, so the browser's rebuild reads current state.
    await chainFor(network).waitForIndexerTip().catch(() => undefined);
    await db.update(submission).set({ status: 'rebuild', error: null }).where(eq(submission.id, id));
    return;
  }
  log.warn({ err, id }, 'answer rejected');
  await db.update(submission).set({ status: 'rejected', error: 'The network refused this answer' }).where(eq(submission.id, id));
}

/** Waits for the block, then checks the chain's receipt against the stored row. */
async function follow(id: string) {
  const [found] = await db
    .select({ txId: submission.txId, network: form.network })
    .from(submission)
    .innerJoin(form, eq(form.id, submission.formId))
    .where(eq(submission.id, id))
    .limit(1);
  const row = found;
  if (!row?.txId) return;
  try {
    const result = await chainFor(row.network).watch(row.txId);
    if ((result as { status?: string }).status !== 'SucceedEntirely') throw new Error(`transaction ${String((result as { status?: string }).status)}`);
    await confirmReceipt(id);
  } catch (err) {
    // A proof that went stale can also be refused when its block is applied.
    if ((await confirmReceipt(id)) === 'recorded') return;
    await settleFailure(id, err, row.network);
  }
}

/** Compares the chain's receipt with the row; records it when they match. */
async function confirmReceipt(id: string): Promise<'recorded' | 'missing' | 'mismatch'> {
  const [row] = await db
    .select({ s: submission, contractAddress: form.contractAddress, organizationId: form.organizationId, network: form.network })
    .from(submission)
    .innerJoin(form, eq(form.id, submission.formId))
    .where(eq(submission.id, id))
    .limit(1);
  if (!row) return 'missing';
  const ledger = await chainFor(row.network).ledgerOf(row.contractAddress!);
  const nullifier = BigInt(row.s.nullifier);
  if (!ledger || !ledger.receipts.member(nullifier)) return 'missing';
  if (!equalBytes(ledger.receipts.lookup(nullifier), fromHex(row.s.answerKey))) {
    // Someone else's answer (or a forged pairing) holds this nullifier.
    await db.update(submission).set({ status: 'rejected', error: "The chain's receipt doesn't match this answer", box: null }).where(eq(submission.id, id));
    return 'mismatch';
  }
  if (row.s.status !== 'recorded') {
    await db.update(submission).set({ status: 'recorded', recordedAt: new Date(), error: null }).where(eq(submission.id, id));
    await enqueueAnswerRecorded(id, row.s.formId, row.organizationId);
    log.info({ id, formId: row.s.formId }, 'answer recorded');
  }
  return 'recorded';
}

/** Once a network is ready: keep following its answers that were in flight when the server stopped. */
export async function resumeInFlightAnswers(network: string) {
  const inFlight = await db
    .select({ id: submission.id, status: submission.status })
    .from(submission)
    .innerJoin(form, eq(form.id, submission.formId))
    .where(and(inArray(submission.status, ['sponsoring', 'submitted']), eq(form.network, network)));
  for (const s of inFlight) {
    if (s.status === 'submitted') void follow(s.id);
    else if ((await confirmReceipt(s.id)) !== 'recorded') await db.update(submission).set({ status: 'rebuild' }).where(eq(submission.id, s.id));
  }
}

export async function receipt(id: string) {
  const [row] = await db
    .select({
      id: submission.id,
      status: submission.status,
      txId: submission.txId,
      recordedAt: submission.recordedAt,
      deletedAt: submission.deletedAt,
      createdAt: submission.createdAt,
      error: submission.error,
      nullifier: submission.nullifier,
      /** Public on chain under the nullifier; lets a device a ticket was moved to check the key it was given. */
      answerKey: submission.answerKey,
      formId: form.id,
      publishedVersion: form.publishedVersion,
      form: { title: form.title, slug: form.slug, contractAddress: form.contractAddress, network: form.network },
    })
    .from(submission)
    .innerJoin(form, eq(form.id, submission.formId))
    .where(eq(submission.id, id))
    .limit(1);
  if (!row) return fail(404, 'No such receipt');
  const { nullifier, formId, publishedVersion, ...rest } = row;
  const [version] = publishedVersion
    ? await db.select({ document: formVersion.document }).from(formVersion).where(and(eq(formVersion.formId, formId), eq(formVersion.version, publishedVersion))).limit(1)
    : [];
  // A draw form's receipt says whether this entry won (the winners are public; the entries page lets anyone check).
  const draw = version && rest.status === 'recorded' ? await receiptDraw(formId, version.document, nullifier) : null;
  const ticket = version ? await receiptTicket(formId, version.document, nullifier, rest.status === 'recorded', draw?.won ?? null) : null;
  // The event the ticket lets them into, and the form's cover, for the ticket's face.
  const settings = version?.document.settings;
  return {
    ...rest,
    /** The entry's short label (as on the entries page), so a ticket shows it on any device. */
    entry: entryLabel(BigInt(nullifier)),
    form: { ...rest.form, event: settings?.event ?? null, coverImageUrl: version?.document.theme.coverImageUrl ?? null, contact: settings?.contact ?? null },
    draw,
    ticket,
  };
}

/** "Delete my answer": the sealed box goes; the receipt stays on chain. */
export async function deleteAnswer(id: string, at: number, signature: Uint8Array) {
  const [row] = await db
    .select({ s: submission, contractAddress: form.contractAddress })
    .from(submission)
    .innerJoin(form, eq(form.id, submission.formId))
    .where(eq(submission.id, id))
    .limit(1);
  if (!row) return fail(404, 'No such receipt');
  if (!verifyDeletion({ formAddress: fromHex(row.contractAddress!), answerPublicKey: fromHex(row.s.answerKey), at, signature })) {
    return fail(403, 'Only the person who sent this answer can delete it');
  }
  await db.update(submission).set({ box: null, deletedAt: new Date() }).where(eq(submission.id, id));
  const files = await db.delete(answerFile).where(eq(answerFile.submissionId, id)).returning({ id: answerFile.id });
  await Promise.all(files.map((f) => removeFile(f.id)));
}

/** Answers that never made it on chain, and files never attached to an answer, go after a day. */
export async function pruneAbandoned() {
  const dayAgo = new Date(Date.now() - 24 * HOUR);
  const abandoned = and(inArray(submission.status, ['rebuild', 'rejected']), lt(submission.updatedAt, dayAgo));
  // Files first: deleting the answers would cascade to the rows that name them.
  const files = await db
    .delete(answerFile)
    .where(
      or(
        and(isNull(answerFile.submissionId), lt(answerFile.createdAt, dayAgo)),
        inArray(answerFile.submissionId, db.select({ id: submission.id }).from(submission).where(abandoned)),
      ),
    )
    .returning({ id: answerFile.id });
  await db.delete(submission).where(abandoned);
  await Promise.all(files.map((f) => removeFile(f.id)));
  // Forms in the trash for 30 days go for good.
  const expired = await db.select({ id: form.id }).from(form).where(lt(form.deletedAt, new Date(Date.now() - TRASH_DAYS * 24 * HOUR)));
  for (const f of expired) await purgeForm(f.id);
}

/** Days a form stays in the trash before it's deleted for good. */
export const TRASH_DAYS = 30;

/** Deletes a form for good: its stored files, then the form (answers, versions and check-ins go with it). */
export async function purgeForm(formId: string) {
  const files = await db.delete(answerFile).where(eq(answerFile.formId, formId)).returning({ id: answerFile.id });
  await Promise.all(files.map((f) => removeFile(f.id)));
  await db.delete(form).where(eq(form.id, formId));
}
