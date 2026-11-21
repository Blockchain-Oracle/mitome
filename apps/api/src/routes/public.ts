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
import { env } from '../env.js';
import { acceptAnswer, deleteAnswer, publishedForm, receipt, recordedCount, resubmitAnswer, storeFile } from '../services/answers.js';
import { ownerBadge } from '../services/domains.js';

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
function clientIp(c: Context): string {
  const hops = env.TRUST_PROXY_HOPS;
  const chain = (c.req.header('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (hops > 0 && chain.length >= hops) return chain[chain.length - hops]!;
  return getConnInfo(c).remote.address || 'unknown';
}

export const publicRoutes = new Hono<AppEnv>()
  .get('/public/forms/:slug', async (c) => {
    const { row, document } = await publishedForm(c.req.param('slug'));
    const limit = document.settings.responseLimit;
    const limitReached = limit !== undefined && row.status === 'live' && (await recordedCount(row.id)) >= limit;
    const owner = await ownerBadge(row.organizationId);
    const etag = `"${row.id}.${row.publishedVersion}.${row.status}.${limitReached ? 1 : 0}.${owner?.domain ?? ''}"`;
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
  .get('/public/receipts/:id', async (c) => c.json({ receipt: await receipt(c.req.param('id')) }))
  .put('/public/receipts/:id', zValidator('json', z.object({ tx: base64url(MAX_TX_BYTES), signature: base64url(64) })), async (c) => {
    const { tx, signature } = c.req.valid('json');
    return c.json(await resubmitAnswer(c.req.param('id'), tx, signature), 202);
  })
  .delete('/public/receipts/:id', zValidator('json', z.object({ at: z.number().int(), signature: base64url(64) })), async (c) => {
    const { at, signature } = c.req.valid('json');
    await deleteAnswer(c.req.param('id'), at, signature);
    return c.json({ ok: true });
  });
