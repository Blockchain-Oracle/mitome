// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Owner lists (emails, accounts, wallets a form accepts). The owner's browser
// normalises and hashes each entry with the list's salt
// (normalizeListEntry + listEntryHash); only hashes reach this API.
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { LIMITS } from '@mitome/form-schema';
import { newListSalt, toBase64Url } from '@mitome/crypto';
import { db } from '../db/client.js';
import { form, formVersion, ownerList, ownerListEntry } from '../db/schema.js';
import { base64url } from '../lib/encoding.js';
import { fail, requireWorkspace, type AppEnv } from '../lib/http.js';
import { newId } from '../lib/ids.js';

const BATCH = 5_000;

async function ownList(id: string, organizationId: string) {
  const [row] = await db.select().from(ownerList).where(and(eq(ownerList.id, id), eq(ownerList.organizationId, organizationId))).limit(1);
  return row ?? fail(404, 'No such list');
}

async function recount(id: string) {
  const [{ n }] = (await db.select({ n: count() }).from(ownerListEntry).where(eq(ownerListEntry.listId, id))) as [{ n: number }];
  await db.update(ownerList).set({ entries: n }).where(eq(ownerList.id, id));
  return n;
}

const view = (l: typeof ownerList.$inferSelect) => ({ id: l.id, kind: l.kind, name: l.name, entries: l.entries, salt: toBase64Url(l.salt), updatedAt: l.updatedAt });

export const listRoutes = new Hono<AppEnv>()
  .get('/lists', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const lists = await db.select().from(ownerList).where(eq(ownerList.organizationId, organizationId)).orderBy(desc(ownerList.updatedAt));
    // Which of the workspace's forms name each list (list ids are random, so a text match is exact enough).
    // The draft and the live version both count: a form keeps checking its live list until it's published again.
    const forms = await db
      .select({
        id: form.id,
        title: form.title,
        status: form.status,
        draft: sql<string>`${form.draft}::text || coalesce((select ${formVersion.document}::text from ${formVersion} where ${formVersion.formId} = ${form.id} and ${formVersion.version} = ${form.publishedVersion}), '')`,
      })
      .from(form)
      .where(eq(form.organizationId, organizationId));
    return c.json({
      lists: lists.map((l) => ({ ...view(l), usedBy: forms.filter((f) => f.draft.includes(`"${l.id}"`)).map(({ id, title, status }) => ({ id, title, status })) })),
    });
  })
  .post('/lists', zValidator('json', z.object({ kind: z.enum(['email', 'account', 'wallet']), name: z.string().trim().min(1).max(80) })), async (c) => {
    const { user, organizationId } = await requireWorkspace(c);
    const { kind, name } = c.req.valid('json');
    const [row] = await db.insert(ownerList).values({ id: newId('lst'), organizationId, kind, name, salt: newListSalt(), createdBy: user.id }).returning();
    return c.json({ list: view(row!) }, 201);
  })
  .get('/lists/:id', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    return c.json({ list: view(await ownList(c.req.param('id'), organizationId)) });
  })
  .patch('/lists/:id', zValidator('json', z.object({ name: z.string().trim().min(1).max(80) })), async (c) => {
    const { organizationId } = await requireWorkspace(c);
    await ownList(c.req.param('id'), organizationId);
    await db.update(ownerList).set({ name: c.req.valid('json').name }).where(eq(ownerList.id, c.req.param('id')));
    return c.json({ ok: true });
  })
  .post('/lists/:id/entries', zValidator('json', z.object({ hashes: z.array(base64url(32)).min(1).max(BATCH) })), async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const list = await ownList(c.req.param('id'), organizationId);
    const { hashes } = c.req.valid('json');
    if (hashes.some((h) => h.length !== 32)) return fail(422, 'Each entry must be a 32-byte hash');
    if (list.entries + hashes.length > LIMITS.listEntries) return fail(422, `A list holds at most ${LIMITS.listEntries.toLocaleString('en')} entries`);
    await db
      .insert(ownerListEntry)
      .values(hashes.map((hash) => ({ listId: list.id, hash })))
      .onConflictDoNothing();
    await db.update(ownerList).set({ updatedAt: sql`now()` }).where(eq(ownerList.id, list.id));
    return c.json({ entries: await recount(list.id) });
  })
  .delete('/lists/:id/entries', zValidator('json', z.object({ hashes: z.array(base64url(32)).min(1).max(BATCH) })), async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const list = await ownList(c.req.param('id'), organizationId);
    await db.delete(ownerListEntry).where(and(eq(ownerListEntry.listId, list.id), inArray(ownerListEntry.hash, c.req.valid('json').hashes)));
    return c.json({ entries: await recount(list.id) });
  })
  .delete('/lists/:id', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    await ownList(c.req.param('id'), organizationId);
    await db.delete(ownerList).where(eq(ownerList.id, c.req.param('id')));
    return c.json({ ok: true });
  });
