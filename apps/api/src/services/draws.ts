// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The fair draw (packages/contract SPEC.md, "Fair draw").
//
// After a form with a draw closes, this finds the dice-roll block (the first
// block at or after closesAt + 60 s) and computes the winners with the shared
// public rules (@mitome/contract/draw). Nothing here is secret or chosen: the
// block, the entries and the rules are all public, so anyone can rerun it. The
// owner's browser then seals the result on chain (`recordDraw`), because only
// the owner key can sign that.
import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { drawDigest, drawTime, runDraw } from '@mitome/contract/draw';
import { ownerActionValue } from '@mitome/contract/signing';
import { fromHex, verifyClaim } from '@mitome/crypto';
import type { FormDocument } from '@mitome/form-schema';
import { db } from '../db/client.js';
import { claim, form, formDraw, formVersion, submission } from '../db/schema.js';
import { networks } from '../env.js';
import { fail } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { log } from '../lib/log.js';
import { chainFor, type Chain } from '../midnight/chain.js';

/** How often the service looks for draws that are due. */
const TICK_MS = 20_000;
/** Midnight's target block time, to guess where the dice-roll block is before searching. */
const BLOCK_MS = 6_000;
/** Most bytes a claim note may take once sealed. */
export const MAX_CLAIM_BYTES = 16 * 1024;

export type DrawState = 'open' | 'waiting' | 'drawn' | 'sealed';

type Block = { hash: string; height: number; timestamp: number };

/** The first block whose timestamp is at least `targetMs`, or null if it doesn't exist yet. */
export async function findDrawBlock(chain: Chain, targetMs: number): Promise<Block | null> {
  const latest = await chain.block();
  if (!latest || latest.timestamp < targetMs) return null;
  const at = async (h: number) => (await chain.block(h)) ?? fail(503, `The indexer has no block ${h}`);
  // Guess from the block time, then make sure `lo` is before the target and `hi` at or after it.
  let hi = latest.height;
  let lo = Math.max(0, hi - Math.ceil((latest.timestamp - targetMs) / BLOCK_MS) - 20);
  let step = hi - lo + 100;
  while (lo > 0 && (await at(lo)).timestamp >= targetMs) {
    hi = lo;
    lo = Math.max(0, lo - step);
    step *= 2;
  }
  if (lo === 0 && (await at(0)).timestamp >= targetMs) return at(0);
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if ((await at(mid)).timestamp >= targetMs) hi = mid;
    else lo = mid;
  }
  return at(hi);
}

/** Runs every draw that is due and not yet computed. */
async function tick() {
  const due = await db
    .select({ id: form.id, network: form.network, contractAddress: form.contractAddress, document: formVersion.document })
    .from(form)
    .innerJoin(formVersion, and(eq(formVersion.formId, form.id), eq(formVersion.version, form.publishedVersion)))
    .leftJoin(formDraw, eq(formDraw.formId, form.id))
    .where(and(isNull(formDraw.formId), isNotNull(form.contractAddress), sql`${formVersion.document} -> 'settings' -> 'draw' is not null`));
  for (const f of due) {
    if (!networks.includes(f.network as never)) continue;
    const settings = (f.document as FormDocument).settings;
    if (!settings.draw || !settings.closesAt) continue;
    const target = drawTime(settings.closesAt) * 1000;
    if (Date.now() < target) continue;
    try {
      await computeDraw(f.id, chainFor(f.network), f.contractAddress!, settings.draw.winners, target);
    } catch (err) {
      log.warn({ err, formId: f.id }, 'draw not computed yet');
    }
  }
}

async function computeDraw(formId: string, chain: Chain, contractAddress: string, winnerCount: number, targetMs: number) {
  if (chain.status !== 'ready') return;
  const block = await findDrawBlock(chain, targetMs);
  if (!block) return;
  const ledger = await chain.ledgerOf(contractAddress);
  if (!ledger) return;
  const nullifiers: bigint[] = [];
  for (const [n] of ledger.receipts) nullifiers.push(n);
  const blockHash = fromHex(block.hash);
  const result = runDraw(fromHex(contractAddress), blockHash, nullifiers, winnerCount);
  const fingerprint = ownerActionValue.draw(drawDigest(blockHash, winnerCount, result.winners));
  await db
    .insert(formDraw)
    .values({
      formId,
      winnerCount,
      blockHeight: block.height,
      blockHash: block.hash,
      blockTime: new Date(block.timestamp),
      entries: nullifiers.length,
      winners: result.winners.map(String),
      fingerprint: fingerprint.toString(),
    })
    .onConflictDoNothing();
  log.info({ formId, entries: nullifiers.length, winners: result.winners.length, block: block.height }, 'draw computed');
}

let timer: ReturnType<typeof setInterval> | undefined;
export function startDrawService() {
  timer ??= setInterval(() => void tick().catch((err) => log.error({ err }, 'draw service')), TICK_MS);
  void tick().catch((err) => log.error({ err }, 'draw service'));
}
export const stopDrawService = () => timer && clearInterval(timer);

/** What anyone may know about a form's draw. */
export async function publicDraw(formId: string, document: FormDocument) {
  const { draw, closesAt } = document.settings;
  if (!draw || !closesAt) return null;
  const [row] = await db.select().from(formDraw).where(eq(formDraw.formId, formId)).limit(1);
  const drawAt = drawTime(closesAt);
  const state: DrawState = row ? (row.recordedTxId ? 'sealed' : 'drawn') : Date.now() / 1000 < closesAt ? 'open' : 'waiting';
  return {
    state,
    winnerCount: draw.winners,
    closesAt,
    drawAt,
    result: row
      ? {
          blockHeight: row.blockHeight,
          blockHash: row.blockHash,
          blockTime: row.blockTime.toISOString(),
          entries: row.entries,
          winners: row.winners,
          fingerprint: row.fingerprint,
          recordedTxId: row.recordedTxId,
          recordedAt: row.recordedAt?.toISOString() ?? null,
        }
      : null,
  };
}

/** Whether a receipt's entry won its form's draw (null: no draw, or not drawn yet). */
export async function receiptDraw(formId: string, document: FormDocument, nullifier: string) {
  const d = await publicDraw(formId, document);
  if (!d) return null;
  const [claimed] = d.result ? await db.select({ id: claim.id }).from(claim).innerJoin(submission, eq(submission.id, claim.submissionId)).where(and(eq(claim.formId, formId), eq(submission.nullifier, nullifier))).limit(1) : [];
  return {
    state: d.state,
    drawAt: d.drawAt,
    winnerCount: d.winnerCount,
    won: d.result ? d.result.winners.includes(nullifier) : null,
    claimed: Boolean(claimed),
  };
}

/** A winner's sealed note to the form's team, signed with the winning entry's answer key. */
export async function claimSpot(receiptId: string, box: Uint8Array, signature: Uint8Array) {
  const [row] = await db.select().from(submission).where(eq(submission.id, receiptId)).limit(1);
  if (!row || row.status !== 'recorded') return fail(404, 'No such entry');
  const [f] = await db.select().from(form).where(eq(form.id, row.formId)).limit(1);
  const [d] = await db.select().from(formDraw).where(eq(formDraw.formId, row.formId)).limit(1);
  if (!f?.contractAddress || !d) return fail(409, "This form hasn't been drawn yet");
  if (!d.winners.includes(row.nullifier)) return fail(403, 'This entry was not drawn');
  if (!verifyClaim({ formAddress: fromHex(f.contractAddress), answerPublicKey: fromHex(row.answerKey), receiptId, box, signature })) {
    return fail(403, 'Only the browser that sent this entry can claim its spot');
  }
  const id = newId('clm');
  const inserted = await db.insert(claim).values({ id, formId: row.formId, submissionId: row.id, box, signature }).onConflictDoNothing().returning({ id: claim.id });
  if (inserted.length === 0) return fail(409, 'This spot has already been claimed');
  return { claimId: id };
}

/** The draw and every claim, for the form's team (claims are opened in their browser). */
export async function drawForOwner(formId: string) {
  const [d] = await db.select().from(formDraw).where(eq(formDraw.formId, formId)).limit(1);
  const claims = await db
    .select({ id: claim.id, receiptId: claim.submissionId, nullifier: submission.nullifier, answerKey: submission.answerKey, box: claim.box, createdAt: claim.createdAt })
    .from(claim)
    .innerJoin(submission, eq(submission.id, claim.submissionId))
    .where(eq(claim.formId, formId))
    .orderBy(claim.createdAt);
  return { draw: d ?? null, claims };
}
