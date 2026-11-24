// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The team's side of reaching people who entered, without knowing who they are:
// - the claims inbox: winners' sealed notes across every form, opened in the
//   team's browser (Mitome only holds the sealed boxes);
// - announcements: updates to everyone who entered a form, signed in the team's
//   browser with the workspace owner key (the key sealed in each form's
//   contract), so the entries page and receipts can show they're genuine.
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { fromHex, toBase64Url } from '@mitome/crypto';
import { announcementDigest, announcementIsValid } from '@mitome/contract/signing';
import { db } from '../db/client.js';
import { announcement, claim, form, submission, workspaceKey } from '../db/schema.js';
import { pointToBigints, signatureFromJson, signatureJson } from '../lib/encoding.js';
import { fail, requireWorkspace, type AppEnv } from '../lib/http.js';
import { newId } from '../lib/ids.js';

/** Longest announcement, in characters; a few sentences, not a newsletter. */
export const ANNOUNCEMENT_MAX_CHARS = 600;
/** Most announcements a form keeps; the oldest beyond this can't be posted until one is deleted. */
const ANNOUNCEMENTS_PER_FORM = 20;
/** A post's time must be within this of the server's clock. */
const CLOCK_SKEW_MS = 5 * 60_000;

async function ownForm(formId: string, organizationId: string) {
  const [row] = await db.select().from(form).where(and(eq(form.id, formId), eq(form.organizationId, organizationId))).limit(1);
  return row ?? fail(404, 'No such form');
}

export const toAnnouncementJson = (a: typeof announcement.$inferSelect) => ({ id: a.id, body: a.body, postedAt: a.postedAt, signature: a.signature });

export const inboxRoutes = new Hono<AppEnv>()
  .get('/claims', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const rows = await db
      .select({
        id: claim.id,
        formId: form.id,
        formTitle: form.title,
        formSlug: form.slug,
        contractAddress: form.contractAddress,
        receiptId: claim.submissionId,
        nullifier: submission.nullifier,
        answerKey: submission.answerKey,
        box: claim.box,
        createdAt: claim.createdAt,
        handledAt: claim.handledAt,
      })
      .from(claim)
      .innerJoin(form, eq(form.id, claim.formId))
      .innerJoin(submission, eq(submission.id, claim.submissionId))
      .where(and(eq(form.organizationId, organizationId), isNull(form.deletedAt)))
      .orderBy(desc(claim.createdAt));
    return c.json({ claims: rows.map((r) => ({ ...r, box: toBase64Url(r.box) })) });
  })
  .patch('/claims/:id', zValidator('json', z.object({ handled: z.boolean() })), async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const [row] = await db
      .select({ id: claim.id })
      .from(claim)
      .innerJoin(form, eq(form.id, claim.formId))
      .where(and(eq(claim.id, c.req.param('id')), eq(form.organizationId, organizationId)))
      .limit(1);
    if (!row) fail(404, 'No such claim');
    const handledAt = c.req.valid('json').handled ? new Date() : null;
    await db.update(claim).set({ handledAt }).where(eq(claim.id, row!.id));
    return c.json({ id: row!.id, handledAt });
  })
  .get('/forms/:id/announcements', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const f = await ownForm(c.req.param('id'), organizationId);
    const rows = await db.select().from(announcement).where(eq(announcement.formId, f.id)).orderBy(desc(announcement.postedAt));
    return c.json({ announcements: rows.map(toAnnouncementJson) });
  })
  .post(
    '/forms/:id/announcements',
    zValidator('json', z.object({ body: z.string().trim().min(1).max(ANNOUNCEMENT_MAX_CHARS), postedAt: z.number().int().positive(), signature: signatureJson })),
    async (c) => {
      const { user, organizationId } = await requireWorkspace(c);
      const f = await ownForm(c.req.param('id'), organizationId);
      if (!f.contractAddress) fail(409, 'Publish the form first: announcements are checked against its contract on Midnight.');
      const { body, postedAt, signature } = c.req.valid('json');
      if (Math.abs(Date.now() - postedAt) > CLOCK_SKEW_MS) fail(400, 'Your device’s clock is off. Fix the time and post again.');
      const [key] = await db.select({ pk: workspaceKey.signingPublicKey }).from(workspaceKey).where(eq(workspaceKey.organizationId, organizationId)).limit(1);
      if (!key) fail(409, 'This workspace has no owner key yet');
      const instance = fromHex(f.contractAddress!);
      if (!announcementIsValid(signatureFromJson(signature), pointToBigints(key!.pk), instance, announcementDigest(instance, postedAt, body)))
        fail(400, 'The signature doesn’t match this workspace’s owner key');
      // Count and insert under a lock on the form, so posts sent at once can't pass the cap together.
      const row = await db.transaction(async (tx) => {
        await tx.select({ id: form.id }).from(form).where(eq(form.id, f.id)).for('update');
        const existing = await tx.$count(announcement, eq(announcement.formId, f.id));
        if (existing >= ANNOUNCEMENTS_PER_FORM) fail(409, `A form keeps up to ${ANNOUNCEMENTS_PER_FORM} announcements. Delete an old one first.`);
        const [inserted] = await tx
          .insert(announcement)
          .values({ id: newId('ann'), formId: f.id, body, postedAt: new Date(postedAt), signature, createdBy: user.id })
          .returning();
        return inserted!;
      });
      return c.json({ announcement: toAnnouncementJson(row) }, 201);
    },
  )
  .delete('/forms/:id/announcements/:announcementId', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const f = await ownForm(c.req.param('id'), organizationId);
    await db.delete(announcement).where(and(eq(announcement.id, c.req.param('announcementId')), eq(announcement.formId, f.id)));
    return c.body(null, 204);
  });

