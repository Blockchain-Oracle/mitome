// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Tickets and check-in (packages/crypto tickets.ts has the signature).
//
// Who holds a ticket: the draw's winners on a draw form, otherwise every
// recorded entry (a response limit makes those first come). The ticket is the
// entry's own answer key signing a fresh code; the chain records that key
// under the entry's nullifier, so the door can check it against Midnight. This
// service records each ticket's use once, atomically, so a copied code can't
// get a second person in.
import { createHash } from 'node:crypto';
import { and, count, desc, eq, isNull } from 'drizzle-orm';
import { entryLabel, fieldFromBytes } from '@mitome/contract/draw';
import { fromHex, verifyTicket, type TicketCode } from '@mitome/crypto';
import type { FormDocument } from '@mitome/form-schema';
import { db } from '../db/client.js';
import { checkIn, doorLink, form, formDraw, formVersion, submission } from '../db/schema.js';
import { fail } from '../lib/http.js';
import { newDoorToken, newId } from '../lib/ids.js';

/** Most door links a form keeps (revoked ones included). */
const DOOR_LINKS_PER_FORM = 20;

export const hashDoorToken = (token: string) => createHash('sha256').update(token).digest('hex');

type Scanner = { userId: string } | { doorLinkId: string };

/** A ticketed form's published document and draw, or a reason it can't check tickets in. */
async function ticketedForm(formId: string) {
  const [row] = await db
    .select({ id: form.id, title: form.title, slug: form.slug, network: form.network, contractAddress: form.contractAddress, document: formVersion.document })
    .from(form)
    .innerJoin(formVersion, and(eq(formVersion.formId, form.id), eq(formVersion.version, form.publishedVersion)))
    .where(eq(form.id, formId))
    .limit(1);
  if (!row?.contractAddress) return fail(404, 'This form isn’t published');
  if (!row.document.settings.tickets) return fail(409, 'This form doesn’t give out tickets. Turn tickets on in its settings.');
  const [draw] = row.document.settings.draw ? await db.select({ winners: formDraw.winners }).from(formDraw).where(eq(formDraw.formId, formId)).limit(1) : [];
  return { ...row, contractAddress: row.contractAddress, draw: draw ?? null };
}

/** What a receipt says about its ticket (null: the form has no tickets). */
export async function receiptTicket(formId: string, document: FormDocument, nullifier: string, recorded: boolean, won: boolean | null) {
  if (!document.settings.tickets) return null;
  const holds = !recorded ? false : document.settings.draw ? won : true;
  const [used] = holds
    ? await db.select({ at: checkIn.checkedInAt, guests: checkIn.guests }).from(checkIn).where(and(eq(checkIn.formId, formId), eq(checkIn.nullifier, nullifier))).limit(1)
    : [];
  return {
    /** null: waiting for the draw. */
    holds,
    checkedInAt: used?.at.toISOString() ?? null,
    /** People this ticket gets in: its holder plus the form's allowed guests. */
    admits: 1 + (document.settings.guests ?? 0),
    /** Guests who came in with it. */
    guestsIn: used?.guests ?? 0,
  };
}

export type CheckInResult = {
  result: 'admitted' | 'already';
  entry: string;
  nullifier: string;
  checkedInAt: string;
  /** Guests already in on this ticket, and how many it may bring. */
  guests: number;
  guestsAllowed: number;
};

/** Whether an entry holds a ticket: recorded, and drawn on a draw form. */
async function assertHolder(f: Awaited<ReturnType<typeof ticketedForm>>, nullifier: string) {
  const [s] = await db
    .select({ answerKey: submission.answerKey })
    .from(submission)
    .where(and(eq(submission.formId, f.id), eq(submission.nullifier, nullifier), eq(submission.status, 'recorded')))
    .limit(1);
  if (!s) return fail(404, 'Not a ticket for this form');
  if (f.document.settings.draw) {
    if (!f.draw) return fail(409, 'The draw hasn’t happened yet, so nobody holds a ticket');
    if (!f.draw.winners.includes(nullifier)) return fail(403, 'This entry wasn’t drawn');
  }
  return s;
}

/** Records a ticket's use once; a second time says when it was used. */
async function recordUse(f: Awaited<ReturnType<typeof ticketedForm>>, nullifier: string, by: Scanner, manual = false): Promise<CheckInResult> {
  const entry = entryLabel(BigInt(nullifier));
  const guestsAllowed = f.document.settings.guests ?? 0;
  const byFields = 'userId' in by ? { byUser: by.userId } : { byDoorLink: by.doorLinkId };
  const [inserted] = await db.insert(checkIn).values({ formId: f.id, nullifier, manual, ...byFields }).onConflictDoNothing().returning({ at: checkIn.checkedInAt });
  if (inserted) return { result: 'admitted', entry, nullifier, checkedInAt: inserted.at.toISOString(), guests: 0, guestsAllowed };
  const [existing] = await db.select({ at: checkIn.checkedInAt, guests: checkIn.guests }).from(checkIn).where(and(eq(checkIn.formId, f.id), eq(checkIn.nullifier, nullifier))).limit(1);
  return { result: 'already', entry, nullifier, checkedInAt: existing!.at.toISOString(), guests: existing!.guests, guestsAllowed };
}

/** Checks a scanned ticket and records it as used, once. */
export async function checkInTicket(formId: string, code: TicketCode, by: Scanner): Promise<CheckInResult> {
  const f = await ticketedForm(formId);
  const nullifier = fieldFromBytes(code.nullifier).toString();
  const s = await assertHolder(f, nullifier);
  const check = verifyTicket({ formAddress: fromHex(f.contractAddress), answerPublicKey: fromHex(s.answerKey), code });
  if (check === 'bad-signature') return fail(403, 'This code wasn’t made by the ticket’s holder');
  if (check === 'expired') return fail(422, 'This code is old. Ask them to open their ticket again.');
  return recordUse(f, nullifier, by);
}

/**
 * Checks an entry in without its code, from the team's guest list (their phone died; the team found them by
 * name in answers only it can open). Teammates only: an entry number alone is public, so a door link can't.
 */
export async function checkInEntry(formId: string, nullifier: string, userId: string): Promise<CheckInResult> {
  const f = await ticketedForm(formId);
  await assertHolder(f, nullifier);
  return recordUse(f, nullifier, { userId }, true);
}

/** How many guests came in on a used ticket (0 up to the form's allowance). */
export async function setGuests(formId: string, nullifier: string, guests: number) {
  const f = await ticketedForm(formId);
  const allowed = f.document.settings.guests ?? 0;
  if (guests > allowed) fail(422, allowed ? `This ticket brings up to ${allowed} ${allowed === 1 ? 'guest' : 'guests'}` : 'This ticket admits one person');
  const [row] = await db
    .update(checkIn)
    .set({ guests })
    .where(and(eq(checkIn.formId, formId), eq(checkIn.nullifier, nullifier)))
    .returning({ guests: checkIn.guests });
  if (!row) fail(404, 'That ticket isn’t checked in');
  return { guests: row!.guests, guestsAllowed: allowed };
}

/** Undoes a check-in (scanned by mistake). */
export async function undoCheckIn(formId: string, nullifier: string) {
  await db.delete(checkIn).where(and(eq(checkIn.formId, formId), eq(checkIn.nullifier, nullifier)));
}

/** Everything the door needs: the form, how many hold tickets, and who's in. */
export async function doorState(formId: string) {
  const f = await ticketedForm(formId);
  const rows = await db
    .select({ nullifier: checkIn.nullifier, at: checkIn.checkedInAt, guests: checkIn.guests, manual: checkIn.manual })
    .from(checkIn)
    .where(eq(checkIn.formId, formId))
    .orderBy(desc(checkIn.checkedInAt));
  // Every ticket by its entry number (public on the entries page anyway), so the door can look one up.
  const entries = f.document.settings.draw
    ? (f.draw?.winners ?? [])
    : (await db.select({ n: submission.nullifier }).from(submission).where(and(eq(submission.formId, formId), eq(submission.status, 'recorded')))).map((r) => r.n);
  return {
    form: {
      id: f.id,
      title: f.title,
      slug: f.slug,
      network: f.network,
      contractAddress: f.contractAddress,
      event: f.document.settings.event ?? null,
      draw: Boolean(f.document.settings.draw),
      guests: f.document.settings.guests ?? 0,
    },
    holders: entries.length,
    drawn: f.document.settings.draw ? Boolean(f.draw) : null,
    tickets: entries.map((n) => ({ nullifier: n, entry: entryLabel(BigInt(n)) })),
    checkIns: rows.map((r) => ({ nullifier: r.nullifier, entry: entryLabel(BigInt(r.nullifier)), checkedInAt: r.at.toISOString(), guests: r.guests, manual: r.manual })),
  };
}

// --- Door links ------------------------------------------------------------

export async function createDoorLink(formId: string, label: string, userId: string) {
  await ticketedForm(formId);
  const existing = (await db.select({ n: count() }).from(doorLink).where(eq(doorLink.formId, formId)))[0]?.n ?? 0;
  if (existing >= DOOR_LINKS_PER_FORM) fail(409, `A form keeps up to ${DOOR_LINKS_PER_FORM} door links. Delete an old one first.`);
  const token = newDoorToken();
  const [row] = await db.insert(doorLink).values({ id: newId('dor'), formId, tokenHash: hashDoorToken(token), label, createdBy: userId }).returning();
  return { link: toDoorLinkJson(row!), token };
}

export const toDoorLinkJson = (l: typeof doorLink.$inferSelect) => ({ id: l.id, label: l.label, createdAt: l.createdAt.toISOString(), revokedAt: l.revokedAt?.toISOString() ?? null });

export const listDoorLinks = async (formId: string) =>
  (await db.select().from(doorLink).where(eq(doorLink.formId, formId)).orderBy(desc(doorLink.createdAt))).map(toDoorLinkJson);

export async function revokeDoorLink(formId: string, id: string) {
  await db.update(doorLink).set({ revokedAt: new Date() }).where(and(eq(doorLink.id, id), eq(doorLink.formId, formId), isNull(doorLink.revokedAt)));
}

export async function deleteDoorLink(formId: string, id: string) {
  await db.delete(doorLink).where(and(eq(doorLink.id, id), eq(doorLink.formId, formId)));
}

/** The door link a volunteer's token names, if it's still good. */
export async function doorLinkFor(token: string) {
  if (!/^[a-z0-9]{32}$/.test(token)) return fail(404, 'This door link doesn’t work');
  const [row] = await db.select().from(doorLink).where(eq(doorLink.tokenHash, hashDoorToken(token))).limit(1);
  if (!row) return fail(404, 'This door link doesn’t work');
  if (row.revokedAt) return fail(410, 'This door link was turned off by the form’s team');
  return row;
}
