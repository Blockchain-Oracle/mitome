// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The owner's forms, in their active workspace. Drafts save as the owner edits
// (half-written questions are normal mid-edit; the editor validates live and
// publishing validates fully). Saves name the revision they started from, so
// two tabs can't silently overwrite each other.
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, desc, eq, inArray, isNotNull, isNull, lt, sql, count } from 'drizzle-orm';
import { checksOf, emptyForm, FormDocumentSchema, type FormDocument } from '@mitome/form-schema';
import { toBase64Url, toHex } from '@mitome/crypto';
import { Phase } from '@mitome/contract/signing';
import { db } from '../db/client.js';
import { announcement, answerFile, checkIn, claim, form, formDraw, formSlugAlias, formVersion, ownerAction, submission, user } from '../db/schema.js';
import { getFile } from '../lib/files.js';
import { base64url, fieldText, signatureJson } from '../lib/encoding.js';
import { fail, requireWorkspace, type AppEnv } from '../lib/http.js';
import { newId, newSlug } from '../lib/ids.js';
import { latestPublishJob, onPublishEvent, publishForm, type PublishEvent } from '../services/publish.js';
import { ownerActionStatus, relayOwnerAction } from '../services/owner-actions.js';
import { drawForOwner } from '../services/draws.js';
import { purgeForm } from '../services/answers.js';
import { chainFor } from '../midnight/chain.js';
import { NETWORKS } from '../env.js';

const MAX_DRAFT_BYTES = 512 * 1024;
const PAGE = 50;

const draftBody = z
  .object({ version: z.literal(1), title: z.string().max(200) })
  .passthrough()
  .refine((d) => JSON.stringify(d).length <= MAX_DRAFT_BYTES, 'This form is too large');

/** One of the active workspace's forms, or 404. */
/** A form's link: 3–48 lowercase letters, digits and single hyphens. */
const slugText = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens')
  .min(3, 'At least 3 characters')
  .max(48, 'At most 48 characters');

async function ownForm(id: string, organizationId: string) {
  const [row] = await db.select().from(form).where(and(eq(form.id, id), eq(form.organizationId, organizationId))).limit(1);
  return row ?? fail(404, 'No such form');
}

/**
 * How a form hands out its spots, from what people see: the published version
 * once there is one, else the draft. `drawn` is set once the result is sealed on chain.
 */
function entryOf(doc: FormDocument, drawSealed: boolean) {
  const { draw, responseLimit, closesAt } = doc.settings;
  if (draw) return { kind: 'draw' as const, winners: draw.winners, closesAt: closesAt ?? null, drawn: drawSealed };
  if (responseLimit) return { kind: 'first-come' as const, limit: responseLimit };
  return null;
}

const summary = (row: typeof form.$inferSelect, responses: number, published?: FormDocument | null, drawSealed = false, announcements = 0) => ({
  id: row.id,
  slug: row.slug,
  title: row.title,
  status: row.status,
  responses,
  checks: checksOf(row.draft as FormDocument).map((c) => c.kind),
  contractAddress: row.contractAddress,
  network: row.network,
  publishedAt: row.publishedAt,
  updatedAt: row.updatedAt,
  archivedAt: row.archivedAt,
  deletedAt: row.deletedAt,
  entry: entryOf(published ?? (row.draft as FormDocument), drawSealed),
  announcements,
  /** The published version gives out tickets (the door checks tickets against what people answered). */
  tickets: Boolean(published?.settings.tickets),
  /** When it opens and closes, as people see it: a live form outside these shows as Scheduled or Ended. */
  opensAt: (published ?? (row.draft as FormDocument)).settings?.opensAt ?? null,
  closesAt: (published ?? (row.draft as FormDocument)).settings?.closesAt ?? null,
});

export const formRoutes = new Hono<AppEnv>()
  .get('/forms', zValidator('query', z.object({ archived: z.enum(['0', '1']).default('0'), trash: z.enum(['0', '1']).default('0') })), async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const archived = c.req.valid('query').archived === '1';
    const trash = c.req.valid('query').trash === '1';
    const responses = db
      .select({ formId: submission.formId, n: count().as('n') })
      .from(submission)
      .where(eq(submission.status, 'recorded'))
      .groupBy(submission.formId)
      .as('responses');
    const posts = db.select({ formId: announcement.formId, n: count().as('posts') }).from(announcement).groupBy(announcement.formId).as('posts');
    const doors = db.select({ formId: checkIn.formId, n: count().as('checked_in') }).from(checkIn).groupBy(checkIn.formId).as('doors');
    const rows = await db
      .select({ form, n: responses.n, published: formVersion.document, drawTx: formDraw.recordedTxId, posts: posts.n, checkedIn: doors.n })
      .from(form)
      .leftJoin(responses, eq(responses.formId, form.id))
      .leftJoin(posts, eq(posts.formId, form.id))
      .leftJoin(doors, eq(doors.formId, form.id))
      .leftJoin(formVersion, and(eq(formVersion.formId, form.id), eq(formVersion.version, form.publishedVersion)))
      .leftJoin(formDraw, eq(formDraw.formId, form.id))
      .where(
        and(
          eq(form.organizationId, organizationId),
          trash ? isNotNull(form.deletedAt) : and(isNull(form.deletedAt), archived ? isNotNull(form.archivedAt) : isNull(form.archivedAt)),
        ),
      )
      .orderBy(desc(form.updatedAt));
    return c.json({ forms: rows.map((r) => ({ ...summary(r.form, Number(r.n ?? 0), r.published, Boolean(r.drawTx), Number(r.posts ?? 0)), checkedIn: Number(r.checkedIn ?? 0) })) });
  })
  .post('/forms', zValidator('json', z.object({ title: z.string().trim().min(1).max(120).optional(), document: draftBody.optional() })), async (c) => {
    const { user, organizationId } = await requireWorkspace(c);
    const body = c.req.valid('json');
    // A complete document gets its defaults filled in (a theme or settings left out), so the editor can open it.
    const parsed = body.document ? FormDocumentSchema.safeParse(body.document) : undefined;
    const draft = (parsed?.success ? parsed.data : (body.document ?? emptyForm(body.title ?? 'Untitled form'))) as FormDocument;
    const [row] = await db
      .insert(form)
      .values({ id: newId('frm'), organizationId, slug: newSlug(), title: draft.title, draft, createdBy: user.id })
      .returning();
    return c.json({ form: { ...summary(row!, 0), draft: row!.draft, revision: row!.revision } }, 201);
  })
  .get('/forms/:id', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const row = await ownForm(c.req.param('id'), organizationId);
    const [{ n }] = (await db.select({ n: count() }).from(submission).where(and(eq(submission.formId, row.id), eq(submission.status, 'recorded')))) as [{ n: number }];
    // What people see (spots, tickets) comes from the published version, not the draft being edited.
    const [published] = row.publishedVersion
      ? await db.select({ document: formVersion.document }).from(formVersion).where(and(eq(formVersion.formId, row.id), eq(formVersion.version, row.publishedVersion))).limit(1)
      : [];
    const [sealed] = await db.select({ tx: formDraw.recordedTxId }).from(formDraw).where(eq(formDraw.formId, row.id)).limit(1);
    return c.json({
      form: {
        ...summary(row, n, published?.document ?? null, Boolean(sealed?.tx)),
        draft: row.draft,
        revision: row.revision,
        publishedVersion: row.publishedVersion,
        rulesHash: row.rulesHash,
        /** What people see now, so the editor can show unpublished changes and discard them. */
        published: published?.document ?? null,
      },
    });
  })
  .patch('/forms/:id', zValidator('json', z.object({ draft: draftBody, revision: z.number().int().min(1) })), async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const { draft, revision } = c.req.valid('json');
    const updated = await db
      .update(form)
      .set({ draft: draft as FormDocument, title: draft.title || 'Untitled form', revision: sql`${form.revision} + 1` })
      .where(and(eq(form.id, c.req.param('id')), eq(form.organizationId, organizationId), eq(form.revision, revision)))
      .returning({ revision: form.revision, updatedAt: form.updatedAt });
    if (updated.length === 0) {
      const current = await ownForm(c.req.param('id'), organizationId);
      return c.json({ error: 'This form changed in another tab', draft: current.draft, revision: current.revision }, 409);
    }
    return c.json(updated[0]!);
  })
  .post('/forms/:id/duplicate', async (c) => {
    const { user, organizationId } = await requireWorkspace(c);
    const source = await ownForm(c.req.param('id'), organizationId);
    const draft = { ...(source.draft as FormDocument), title: `Copy of ${source.title}`.slice(0, 120) };
    const [row] = await db.insert(form).values({ id: newId('frm'), organizationId, slug: newSlug(), title: draft.title, draft, createdBy: user.id }).returning();
    return c.json({ form: summary(row!, 0) }, 201);
  })
  .post('/forms/:id/archive', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    await ownForm(c.req.param('id'), organizationId);
    await db.update(form).set({ archivedAt: new Date() }).where(eq(form.id, c.req.param('id')));
    return c.json({ ok: true });
  })
  // The trash: hidden everywhere (its link stops working), restorable for 30 days, then purged.
  .post('/forms/:id/trash', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const row = await ownForm(c.req.param('id'), organizationId);
    if (row.status === 'publishing') fail(409, 'Wait for it to finish publishing first');
    await db.update(form).set({ deletedAt: new Date() }).where(eq(form.id, row.id));
    return c.json({ ok: true });
  })
  .post('/forms/:id/restore', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    await ownForm(c.req.param('id'), organizationId);
    await db.update(form).set({ deletedAt: null }).where(eq(form.id, c.req.param('id')));
    return c.json({ ok: true });
  })
  // For good, from the trash only: the sealed answers go with it. Receipts on Midnight stay (they never held answers).
  .delete('/forms/:id', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const row = await ownForm(c.req.param('id'), organizationId);
    if (!row.deletedAt) fail(409, 'Move it to the trash first');
    await purgeForm(row.id);
    return c.body(null, 204);
  })
  // A custom link. The old one keeps working (printed QR codes, shared posts): it becomes an alias.
  .patch('/forms/:id/slug', zValidator('json', z.object({ slug: slugText })), async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const row = await ownForm(c.req.param('id'), organizationId);
    const slug = c.req.valid('json').slug;
    if (slug === row.slug) return c.json({ slug });
    const [taken] = await db.select({ id: form.id }).from(form).where(eq(form.slug, slug)).limit(1);
    const [alias] = await db.select({ formId: formSlugAlias.formId }).from(formSlugAlias).where(eq(formSlugAlias.slug, slug)).limit(1);
    if (taken || (alias && alias.formId !== row.id)) fail(409, 'That link is taken. Try another.');
    await db.transaction(async (tx) => {
      if (alias) await tx.delete(formSlugAlias).where(eq(formSlugAlias.slug, slug));
      await tx.insert(formSlugAlias).values({ slug: row.slug, formId: row.id }).onConflictDoNothing();
      await tx.update(form).set({ slug }).where(eq(form.id, row.id));
    });
    return c.json({ slug });
  })
  .post('/forms/:id/unarchive', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    await ownForm(c.req.param('id'), organizationId);
    await db.update(form).set({ archivedAt: null }).where(eq(form.id, c.req.param('id')));
    return c.json({ ok: true });
  })
  .get('/forms/:id/versions', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    await ownForm(c.req.param('id'), organizationId);
    const versions = await db
      .select({
        version: formVersion.version,
        createdAt: formVersion.createdAt,
        createdBy: sql<string | null>`coalesce(nullif(${user.name}, ''), ${user.email})`,
        title: sql<string>`${formVersion.document}->>'title'`,
        questions: sql<number>`jsonb_array_length(${formVersion.document}->'blocks')`,
      })
      .from(formVersion)
      .leftJoin(user, eq(user.id, formVersion.createdBy))
      .where(eq(formVersion.formId, c.req.param('id')))
      .orderBy(desc(formVersion.version));
    return c.json({ versions });
  })
  .post('/forms/:id/versions/:version/restore', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const row = await ownForm(c.req.param('id'), organizationId);
    const [v] = await db
      .select()
      .from(formVersion)
      .where(and(eq(formVersion.formId, row.id), eq(formVersion.version, Number(c.req.param('version')))))
      .limit(1);
    if (!v) return fail(404, 'No such version');
    const [updated] = await db
      .update(form)
      .set({ draft: v.document, title: v.document.title, revision: sql`${form.revision} + 1` })
      .where(eq(form.id, row.id))
      .returning({ revision: form.revision });
    return c.json({ draft: v.document, revision: updated!.revision });
  })
  .post('/forms/:id/publish', zValidator('json', z.object({ network: z.enum(NETWORKS).optional() }).optional()), async (c) => {
    const { user, organizationId } = await requireWorkspace(c);
    return c.json(await publishForm(c.req.param('id'), organizationId, user.id, c.req.valid('json')?.network), 202);
  })
  .get('/forms/:id/publish/latest', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    await ownForm(c.req.param('id'), organizationId);
    return c.json({ job: await latestPublishJob(c.req.param('id')) });
  })
  .get('/forms/:id/publish/:jobId/events', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    await ownForm(c.req.param('id'), organizationId);
    const jobId = c.req.param('jobId');
    const job = await latestPublishJob(c.req.param('id'));
    if (!job || job.id !== jobId) return fail(404, 'No such publish');
    // Every step so far, then each new one (see onPublishEvent).
    const queue: PublishEvent[] = [];
    let wake: (() => void) | undefined;
    const { replayed, off } = onPublishEvent(jobId, (e) => {
      queue.push(e);
      wake?.();
    });
    if (!replayed) {
      // Ran before this server started: the saved state is all there is.
      queue.push({ step: job.status === 'failed' ? 'failed' : (job.step as PublishEvent['step']), contractAddress: job.contractAddress ?? undefined, error: job.error ?? undefined });
    }
    return streamSSE(c, async (stream) => {
      stream.onAbort(off);
      try {
        while (!stream.aborted) {
          const next = queue.shift();
          if (!next) {
            await new Promise<void>((r) => (wake = r));
            continue;
          }
          await stream.writeSSE({ event: 'step', data: JSON.stringify(next) });
          if (next.step === 'live' || next.step === 'failed') break;
        }
      } finally {
        off();
      }
    });
  })
  .post(
    '/forms/:id/actions',
    zValidator(
      'json',
      z.discriminatedUnion('action', [
        z.object({ action: z.literal('setPhase'), phase: z.enum(['OPEN', 'PAUSED', 'CLOSED']), nonce: z.string().regex(/^\d+$/), signature: signatureJson }),
        z.object({ action: z.enum(['addAnswerKey', 'removeAnswerKey']), key: base64url(32), nonce: z.string().regex(/^\d+$/), signature: signatureJson }),
        z.object({ action: z.literal('recordDraw'), fingerprint: fieldText, nonce: z.string().regex(/^\d+$/), signature: signatureJson }),
      ]),
    ),
    async (c) => {
      const { user, organizationId } = await requireWorkspace(c);
      return c.json(await relayOwnerAction(c.req.param('id'), organizationId, user.id, c.req.valid('json')), 202);
    },
  )
  .get('/forms/:id/actions/:actionId', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    await ownForm(c.req.param('id'), organizationId);
    const a = await ownerActionStatus(c.req.param('id'), c.req.param('actionId'));
    return c.json({ action: { id: a.id, action: a.action, status: a.status, txId: a.txId, error: a.error } });
  })
  // The form's draw and its winners' sealed claims (opened in the team's browsers).
  .get('/forms/:id/draw', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    await ownForm(c.req.param('id'), organizationId);
    const { draw, claims } = await drawForOwner(c.req.param('id'));
    return c.json({
      draw: draw && {
        winnerCount: draw.winnerCount,
        blockHeight: draw.blockHeight,
        blockHash: draw.blockHash,
        blockTime: draw.blockTime.toISOString(),
        entries: draw.entries,
        winners: draw.winners,
        fingerprint: draw.fingerprint,
        recordedTxId: draw.recordedTxId,
        recordedAt: draw.recordedAt?.toISOString() ?? null,
      },
      claims: claims.map((cl) => ({ ...cl, box: toBase64Url(cl.box), createdAt: cl.createdAt.toISOString() })),
    });
  })
  .get('/forms/:id/actions', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    await ownForm(c.req.param('id'), organizationId);
    const actions = await db
      .select({ id: ownerAction.id, action: ownerAction.action, status: ownerAction.status, createdAt: ownerAction.createdAt })
      .from(ownerAction)
      .where(and(eq(ownerAction.formId, c.req.param('id')), inArray(ownerAction.status, ['running', 'failed'])))
      .orderBy(desc(ownerAction.createdAt))
      .limit(10);
    return c.json({ actions });
  })
  .get('/forms/:id/submissions', zValidator('query', z.object({ before: z.iso.datetime().optional(), limit: z.coerce.number().int().min(1).max(500).default(PAGE) })), async (c) => {
    const { organizationId } = await requireWorkspace(c);
    await ownForm(c.req.param('id'), organizationId);
    const { before, limit } = c.req.valid('query');
    const rows = await db
      .select()
      .from(submission)
      .where(and(eq(submission.formId, c.req.param('id')), eq(submission.status, 'recorded'), before ? lt(submission.createdAt, new Date(before)) : undefined))
      .orderBy(desc(submission.createdAt))
      .limit(limit);
    // Each entry's standing, for the guest list: drawn, claimed, checked in (and with how many guests).
    const formId = c.req.param('id');
    const [draw] = await db.select({ winners: formDraw.winners }).from(formDraw).where(eq(formDraw.formId, formId)).limit(1);
    const winners = draw ? new Set(draw.winners) : null;
    const ids = rows.map((r) => r.id);
    const claimed = new Set(
      ids.length ? (await db.select({ id: claim.submissionId }).from(claim).where(and(eq(claim.formId, formId), inArray(claim.submissionId, ids)))).map((r) => r.id) : [],
    );
    const used = new Map(
      rows.length
        ? (
            await db
              .select({ n: checkIn.nullifier, at: checkIn.checkedInAt, guests: checkIn.guests })
              .from(checkIn)
              .where(and(eq(checkIn.formId, formId), inArray(checkIn.nullifier, rows.map((r) => r.nullifier))))
          ).map((r) => [r.n, r])
        : [],
    );
    return c.json({
      submissions: rows.map((s) => ({
        id: s.id,
        createdAt: s.createdAt,
        recordedAt: s.recordedAt,
        nullifier: s.nullifier,
        answerKey: s.answerKey,
        txId: s.txId,
        box: s.box ? toBase64Url(s.box) : null,
        signature: toBase64Url(s.signature),
        deleted: s.deletedAt !== null,
        starred: s.starred,
        archived: s.archived,
        /** null: no draw yet (or none on this form). */
        won: winners ? winners.has(s.nullifier) : null,
        claimed: claimed.has(s.id),
        checkedInAt: used.get(s.nullifier)?.at.toISOString() ?? null,
        guestsIn: used.get(s.nullifier)?.guests ?? 0,
      })),
      next: rows.length === limit ? rows.at(-1)!.createdAt.toISOString() : null,
    });
  })
  .patch('/forms/:id/submissions/:sid', zValidator('json', z.object({ starred: z.boolean().optional(), archived: z.boolean().optional() })), async (c) => {
    const { organizationId } = await requireWorkspace(c);
    await ownForm(c.req.param('id'), organizationId);
    await db
      .update(submission)
      .set(c.req.valid('json'))
      .where(and(eq(submission.id, c.req.param('sid')), eq(submission.formId, c.req.param('id'))));
    return c.json({ ok: true });
  })
  .get('/forms/:id/files/:fileId', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    await ownForm(c.req.param('id'), organizationId);
    const [file] = await db
      .select({ id: answerFile.id })
      .from(answerFile)
      .where(and(eq(answerFile.id, c.req.param('fileId')), eq(answerFile.formId, c.req.param('id')), isNotNull(answerFile.submissionId)))
      .limit(1);
    if (!file) return fail(404, 'No such file');
    c.header('content-type', 'application/octet-stream');
    c.header('cache-control', 'private, max-age=31536000, immutable');
    return c.body((await getFile(file.id)) as Uint8Array<ArrayBuffer>);
  })
  .get('/forms/:id/chain', zValidator('query', z.object({ receipts: z.enum(['0', '1']).default('0') })), async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const row = await ownForm(c.req.param('id'), organizationId);
    if (!row.contractAddress) return c.json({ chain: null });
    const l = await chainFor(row.network).ledgerOf(row.contractAddress);
    if (!l) return fail(503, "Couldn't read this form's contract");
    return c.json({
      chain: {
        network: row.network,
        contractAddress: row.contractAddress,
        phase: Phase[l.phase],
        count: l.count.toString(),
        ownerNonce: l.ownerNonce.toString(),
        rulesHash: toHex(l.rulesHash),
        opensAt: l.opensAt.toString(),
        closesAt: l.closesAt.toString(),
        answerKeys: [...l.answerKeys].map(toBase64Url),
        receipts: c.req.valid('query').receipts === '1' ? [...l.receipts].map(([n, k]) => ({ nullifier: n.toString(), answerKey: toHex(k) })) : undefined,
      },
    });
  });
