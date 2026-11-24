// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { form, webhook, webhookDelivery } from '../db/schema.js';
import { fail, requireWorkspace, type AppEnv } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { webhookUrlProblem } from '../lib/public-url.js';
import { newWebhookSecret, sendTest } from '../services/webhooks.js';

const MAX_WEBHOOKS = 20;

export const webhookRoutes = new Hono<AppEnv>()
  .get('/webhooks', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const hooks = await db
      .select({ id: webhook.id, url: webhook.url, formId: webhook.formId, enabled: webhook.enabled, createdAt: webhook.createdAt })
      .from(webhook)
      .where(eq(webhook.organizationId, organizationId))
      .orderBy(desc(webhook.createdAt));
    return c.json({ webhooks: hooks });
  })
  .post('/webhooks', zValidator('json', z.object({ url: z.string().max(2_000), formId: z.string().optional() })), async (c) => {
    const { user, organizationId } = await requireWorkspace(c, 'admin');
    const { url, formId } = c.req.valid('json');
    const problem = await webhookUrlProblem(url);
    if (problem) return fail(422, problem);
    if (formId) {
      const [f] = await db.select({ id: form.id }).from(form).where(and(eq(form.id, formId), eq(form.organizationId, organizationId))).limit(1);
      if (!f) return fail(404, 'No such form');
    }
    const existing = await db.select({ id: webhook.id }).from(webhook).where(eq(webhook.organizationId, organizationId));
    if (existing.length >= MAX_WEBHOOKS) return fail(422, `A workspace can have ${MAX_WEBHOOKS} webhooks`);
    const secret = newWebhookSecret();
    const id = newId('whk');
    await db.insert(webhook).values({ id, organizationId, formId: formId ?? null, url, secret, createdBy: user.id });
    // The secret is shown once, like an API key.
    return c.json({ webhook: { id, url, formId: formId ?? null, secret } }, 201);
  })
  .patch('/webhooks/:id', zValidator('json', z.object({ enabled: z.boolean() })), async (c) => {
    const { organizationId } = await requireWorkspace(c, 'admin');
    const updated = await db
      .update(webhook)
      .set({ enabled: c.req.valid('json').enabled })
      .where(and(eq(webhook.id, c.req.param('id')), eq(webhook.organizationId, organizationId)))
      .returning({ id: webhook.id });
    if (updated.length === 0) return fail(404, 'No such webhook');
    return c.json({ ok: true });
  })
  .delete('/webhooks/:id', async (c) => {
    const { organizationId } = await requireWorkspace(c, 'admin');
    await db.delete(webhook).where(and(eq(webhook.id, c.req.param('id')), eq(webhook.organizationId, organizationId)));
    return c.json({ ok: true });
  })
  .post('/webhooks/:id/test', async (c) => {
    const { organizationId } = await requireWorkspace(c, 'admin');
    const [hook] = await db
      .select({ id: webhook.id, url: webhook.url, secret: webhook.secret, formId: webhook.formId })
      .from(webhook)
      .where(and(eq(webhook.id, c.req.param('id')), eq(webhook.organizationId, organizationId)))
      .limit(1);
    if (!hook) return fail(404, 'No such webhook');
    return c.json(await sendTest(hook));
  })
  .get('/webhooks/:id/deliveries', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const [hook] = await db.select({ id: webhook.id }).from(webhook).where(and(eq(webhook.id, c.req.param('id')), eq(webhook.organizationId, organizationId))).limit(1);
    if (!hook) return fail(404, 'No such webhook');
    const deliveries = await db
      .select({
        id: webhookDelivery.id,
        event: webhookDelivery.event,
        status: webhookDelivery.status,
        attempts: webhookDelivery.attempts,
        responseStatus: webhookDelivery.responseStatus,
        lastError: webhookDelivery.lastError,
        createdAt: webhookDelivery.createdAt,
      })
      .from(webhookDelivery)
      .where(eq(webhookDelivery.webhookId, hook.id))
      .orderBy(desc(webhookDelivery.createdAt))
      .limit(100);
    return c.json({ deliveries });
  });
