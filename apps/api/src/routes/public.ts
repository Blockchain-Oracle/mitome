// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// What a person filling in a form talks to. No account, no cookie: a receipt
// id and the answer key (held in their browser) are all that identify an
// answer, and nothing here learns who they are.
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { getConnInfo } from '@hono/node-server/conninfo';
import { z } from 'zod';
import type { Context } from 'hono';
import { LIMITS, checksOf, formHasChecks, needsPassport } from '@mitome/form-schema';
import { base64url, fieldText } from '../lib/encoding.js';
import { fail, type AppEnv } from '../lib/http.js';
import { env, NETWORKS } from '../env.js';
import { acceptAnswer, deleteAnswer, publishedForm, receipt, recordedCount, resubmitAnswer, storeFile } from '../services/answers.js';
import { ownerBadge } from '../services/domains.js';
import { relayIndexerQuery } from '../services/indexer-relay.js';
import { MAX_CLAIM_BYTES, claimSpot, publicDraw } from '../services/draws.js';
import { allow } from '../lib/rate-limit.js';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { announcement } from '../db/schema.js';
import { toAnnouncementJson } from './inbox.js';
import { setDigest, unsubscribeTokenOk } from '../services/digest.js';
import { sendHello, subscribe, unsubscribe, vapidKeys } from '../services/push.js';

/** Indexer reads per address per minute: a person answering makes a handful. */
const INDEXER_READS_PER_MINUTE = 240;

const MAX_TX_BYTES = 64 * 1024;
const MAX_BOX_BYTES = 256 * 1024;
/** The file itself plus padding and the sealed box's headers. */
export const MAX_SEALED_FILE_BYTES = LIMITS.fileBytes + 64 * 1024;

/**
 * The caller's address, for rate limits only (kept in memory, never stored).
 * X-Forwarded-For is only trusted for the TRUST_PROXY_HOPS proxies in front of
 * this server, read from the right: each proxy appends the address it saw, so
 * the entries further left are whatever the client sent and can be forged.
 */
export function clientIp(c: Context): string {
  const hops = env.TRUST_PROXY_HOPS;
  const chain = (c.req.header('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (hops > 0 && chain.length >= hops) return chain[chain.length - hops]!;
  return getConnInfo(c).remote.address || 'unknown';
}

/** The daily email's "turn these off" link (GET from the email, POST from mail apps' one-click button). */
async function digestOff(c: Context<AppEnv>) {
  const u = c.req.query('u') ?? '';
  const t = c.req.query('t') ?? '';
  if (!u || !unsubscribeTokenOk(u, t)) return c.html(page('This link doesn’t work', 'Turn the daily email off in Mitome’s Settings instead.'), 400);
  await setDigest(u, false);
  return c.html(page('You won’t get the daily email anymore', 'Changed your mind? Turn it back on in Mitome’s Settings.'));
}
const page = (title: string, text: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="margin:0;padding:64px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#171717;background:#fafafa"><main style="max-width:420px;margin:0 auto"><p style="font-weight:600">Mitome</p><h1 style="font-size:22px;font-weight:600">${title}</h1><p style="color:#555;line-height:1.5">${text}</p><p><a href="${env.APP_ORIGINS[0]}/settings#email" style="color:#171717">Open Settings</a></p></main></body></html>`;

const pushBody = z.object({ endpoint: z.string().url().max(2_000), keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }) });

export const publicRoutes = new Hono<AppEnv>()
  // Reminders by browser push, turned on from a receipt (see services/push.ts).
  .get('/public/push/key', async (c) => c.json({ publicKey: (await vapidKeys()).publicKey }))
  .post('/public/receipts/:id/push', zValidator('json', pushBody), async (c) => {
    if (!allow(`push:${clientIp(c)}`, 30, 60 * 60_000)) fail(429, 'Too many tries. Wait a moment.');
    const sub = c.req.valid('json');
    await subscribe(c.req.param('id'), sub);
    void sendHello(c.req.param('id'), sub.endpoint).catch(() => undefined);
    return c.json({ on: true });
  })
  .post('/public/receipts/:id/push/off', zValidator('json', z.object({ endpoint: z.string().max(2_000) })), async (c) => {
    await unsubscribe(c.req.param('id'), c.req.valid('json').endpoint);
    return c.json({ on: false });
  })
  .get('/public/digest/off', digestOff)
  .post('/public/digest/off', digestOff)
  .get('/public/forms/:slug', async (c) => {
    const { row, document } = await publishedForm(c.req.param('slug'));
    const limit = document.settings.responseLimit;
    // Entries so far (each one is also a receipt on Midnight, which the entries page reads itself).
    const entered = await recordedCount(row.id);
    const taken = limit !== undefined ? entered : undefined;
    const limitReached = limit !== undefined && row.status === 'live' && taken! >= limit;
    const owner = await ownerBadge(row.organizationId);
    const draw = await publicDraw(row.id, document);
    const etag = `"${row.id}.${row.publishedVersion}.${row.status}.${entered}.${draw?.state ?? '-'}.${owner?.domain ?? ''}"`;
    if (c.req.header('if-none-match') === etag) return c.body(null, 304);
    c.header('etag', etag);
    c.header('cache-control', 'public, max-age=0, must-revalidate');
    return c.json({
      form: {
        id: row.id,
        slug: row.slug,
        status: row.status,
        version: row.publishedVersion,
        network: row.network,
        contractAddress: row.contractAddress,
        rulesHash: row.rulesHash,
        document,
        checks: checksOf(document).map((x) => x.kind),
        needsPass: formHasChecks(document),
        needsPassport: needsPassport(document),
        limitReached,
        /** How many have entered ("Protected by Midnight · 312 entered"). */
        entered,
        /** Spots taken out of the response limit ("37 of 100 left"). */
        spots: limit !== undefined ? { limit, taken: taken! } : null,
        /** The fair draw, for a form that hands out spots by draw. */
        draw,
        /** The workspace's verified domain, if any: "Published by acme.xyz". */
        owner,
      },
    });
  })
  .post(
    '/public/forms/:slug/answers',
    zValidator(
      'json',
      z.object({
        tx: base64url(MAX_TX_BYTES),
        nullifier: fieldText,
        answerKey: base64url(32),
        box: base64url(MAX_BOX_BYTES),
        signature: base64url(64),
        fileIds: z.array(z.string().regex(/^fil_[a-z0-9]{16}$/)).max(20).optional(),
      }),
    ),
    async (c) => {
      const result = await acceptAnswer(c.req.param('slug'), c.req.valid('json'), clientIp(c));
      return c.json(result, 202);
    },
  )
  .post('/public/forms/:slug/files', async (c) => {
    // A sealed file, as raw bytes (the body limit for this path is set in app.ts).
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (bytes.length === 0) fail(422, 'That file is empty');
    if (bytes.length > MAX_SEALED_FILE_BYTES) fail(413, 'That file is too large');
    return c.json(await storeFile(c.req.param('slug'), bytes, clientIp(c)), 201);
  })
  // Everything public about a form's entries and draw: the entries page reads this, then checks it against Midnight.
  .get('/public/forms/:slug/draw', async (c) => {
    const { row, document } = await publishedForm(c.req.param('slug'));
    const draw = await publicDraw(row.id, document);
    if (!draw) return fail(404, 'This form has no draw');
    c.header('cache-control', 'no-store');
    return c.json({ draw });
  })
  // The team's signed updates to everyone who entered; each page checks the signatures against the form's contract.
  .get('/public/forms/:slug/announcements', async (c) => {
    const { row } = await publishedForm(c.req.param('slug'));
    const rows = await db.select().from(announcement).where(eq(announcement.formId, row.id)).orderBy(desc(announcement.postedAt));
    c.header('cache-control', 'public, max-age=30');
    return c.json({ announcements: rows.map(toAnnouncementJson) });
  })
  .get('/public/receipts/:id', async (c) => c.json({ receipt: await receipt(c.req.param('id')) }))
  .post('/public/receipts/:id/claim', zValidator('json', z.object({ box: base64url(MAX_CLAIM_BYTES), signature: base64url(64) })), async (c) => {
    const { box, signature } = c.req.valid('json');
    return c.json(await claimSpot(c.req.param('id'), box, signature), 201);
  })
  .put('/public/receipts/:id', zValidator('json', z.object({ tx: base64url(MAX_TX_BYTES), signature: base64url(64) })), async (c) => {
    const { tx, signature } = c.req.valid('json');
    return c.json(await resubmitAnswer(c.req.param('id'), tx, signature), 202);
  })
  .delete('/public/receipts/:id', zValidator('json', z.object({ at: z.number().int(), signature: base64url(64) })), async (c) => {
    const { at, signature } = c.req.valid('json');
    await deleteAnswer(c.req.param('id'), at, signature);
    return c.json({ ok: true });
  })
  // Read-only GraphQL for a network whose indexer needs Mitome's key (Preprod).
  .post(
    '/public/indexer/:network',
    zValidator('param', z.object({ network: z.enum(NETWORKS) })),
    zValidator('json', z.object({ query: z.string().max(8_000), variables: z.record(z.string(), z.unknown()).optional(), operationName: z.string().max(100).optional() })),
    async (c) => {
      if (!allow(`indexer:${clientIp(c)}`, INDEXER_READS_PER_MINUTE, 60_000)) fail(429, 'Too many reads from your network. Try again in a minute.');
      const reply = await relayIndexerQuery(c.req.valid('param').network, c.req.valid('json'));
      c.header('cache-control', 'no-store');
      return c.body(reply.body, reply.status as 200, { 'content-type': 'application/json' });
    },
  );
