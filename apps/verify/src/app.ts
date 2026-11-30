// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The checker's API, called from the respondent page:
//   POST /v1/sessions                     start checking a form, for one subject key
//   GET  /v1/sessions/:id                 which checks are done
//   POST /v1/sessions/:id/email           send a code     POST .../email/confirm   confirm it
//   POST /v1/sessions/:id/pass            the signed pass, once every check passed
//   GET  /v1/sessions/:id/passport       the ZKPassport request to make  POST: the proofs
//   GET  /v1/sessions/:id/accounts/:p/start   (popup) sign in with GitHub, Discord or X
//   POST /v1/sessions/:id/wallet/challenge     the message to sign   POST .../wallet: the signature
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { bodyLimit } from 'hono/body-limit';
import { zValidator } from '@hono/zod-validator';
import { getConnInfo } from '@hono/node-server/conninfo';
import { z } from 'zod';
import { env } from './env.js';
import { log } from './log.js';
import { allow } from './rate-limit.js';
import { createSession, fail, loadSession, remaining } from './sessions.js';
import { confirmEmail, startEmail } from './checks/email.js';
import { issuePass } from './pass.js';
import { passportRequest, verifyPassport } from './checks/passport.js';
import { availableProviders, finishAccount, popupPage, startAccount } from './checks/accounts.js';
import { verifyWallet, walletChallenge } from './checks/wallet.js';

const HOUR = 60 * 60_000;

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
const limit = (c: Context, bucket: string, max: number) => {
  if (!allow(`${bucket}:${clientIp(c)}`, max, HOUR)) fail(429, 'Too many tries from your network. Try again later.');
};

const app = new Hono();
app.use('*', secureHeaders({ crossOriginResourcePolicy: 'same-site' }));
app.use('/v1/*', cors({ origin: env.APP_ORIGINS, maxAge: 600 }));
app.use('/v1/*', bodyLimit({ maxSize: 512 * 1024, onError: (c) => c.json({ error: 'That request is too large' }, 413) }));

const routes = app
  .basePath('/v1')
  .post('/sessions', zValidator('json', z.object({ slug: z.string().min(3).max(48).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/), subject: z.string().regex(/^\d{1,80}$/) })), async (c) => {
    limit(c, 'sessions', 120);
    const { slug, subject } = c.req.valid('json');
    const { id, form } = await createSession(slug, subject);
    return c.json({ sessionId: id, required: form.checks.map((x) => x.kind), passed: [] as string[], accountProviders: availableProviders() }, 201);
  })
  .get('/sessions/:id', async (c) => {
    const { session, form } = await loadSession(c.req.param('id'));
    return c.json({ required: form.checks.map((x) => x.kind), passed: session.passed, remaining: remaining(session, form) });
  })
  .post('/sessions/:id/email', zValidator('json', z.object({ email: z.string().max(320) })), async (c) => {
    limit(c, 'email', 20);
    const { session, form } = await loadSession(c.req.param('id'));
    await startEmail(session, form, c.req.valid('json').email);
    return c.json({ sent: true });
  })
  .post('/sessions/:id/email/confirm', zValidator('json', z.object({ code: z.string().regex(/^\s*\d{6}\s*$/) })), async (c) => {
    limit(c, 'email-confirm', 60);
    const { session, form } = await loadSession(c.req.param('id'));
    await confirmEmail(session, form, c.req.valid('json').code);
    return c.json({ passed: true });
  })
  .get('/sessions/:id/passport', async (c) => {
    const { form } = await loadSession(c.req.param('id'));
    return c.json(passportRequest(form));
  })
  .post('/sessions/:id/passport', zValidator('json', z.object({ proofs: z.array(z.record(z.string(), z.unknown())).min(1).max(20), result: z.record(z.string(), z.unknown()) })), async (c) => {
    limit(c, 'passport', 30);
    const { session, form } = await loadSession(c.req.param('id'));
    const { proofs, result } = c.req.valid('json');
    await verifyPassport(session, form, proofs, result);
    return c.json({ passed: true });
  })
  .get('/sessions/:id/accounts/:provider/start', async (c) => {
    limit(c, 'accounts', 30);
    const provider = c.req.param('provider');
    if (provider !== 'github' && provider !== 'discord' && provider !== 'x') return fail(404, 'Unknown account provider');
    return startAccount(c, c.req.param('id'), provider);
  })
  .post('/sessions/:id/wallet/challenge', zValidator('json', z.object({ address: z.string().max(64) })), async (c) => {
    limit(c, 'wallet', 30);
    const { session, form } = await loadSession(c.req.param('id'));
    return c.json(await walletChallenge(session, form, c.req.valid('json').address, c.req.header('origin')));
  })
  .post('/sessions/:id/wallet', zValidator('json', z.object({ message: z.string().max(2_000), signature: z.string().regex(/^0x[0-9a-fA-F]+$/).max(4_000) })), async (c) => {
    const { session, form } = await loadSession(c.req.param('id'));
    const { message, signature } = c.req.valid('json');
    await verifyWallet(session, form, message, signature as `0x${string}`);
    return c.json({ passed: true });
  })
  .post('/sessions/:id/pass', async (c) => {
    const { session, form } = await loadSession(c.req.param('id'));
    return c.json({ pass: issuePass(session, form) });
  });

// The OAuth callback renders a page in the popup rather than JSON.
app.get('/v1/accounts/callback/:provider', async (c) => {
  const provider = c.req.param('provider');
  if (provider !== 'github' && provider !== 'discord' && provider !== 'x') return c.html(popupPage({ ok: false, message: 'Unknown account provider.' }), 404);
  try {
    return c.html(popupPage(await finishAccount(c, provider)));
  } catch (err) {
    const message = err instanceof HTTPException ? err.message : 'Something went wrong. Start again from the form.';
    return c.html(popupPage({ ok: false, message }), 400);
  }
});

app.get('/health', (c) => c.json({ ok: true }));
// Which account checks this checker can run, so the editor can mark the others "not set up"
// instead of letting a form fail for the people answering it.
app.get('/v1/providers', (c) => {
  c.header('cache-control', 'public, max-age=300');
  return c.json({
    accounts: {
      github: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
      discord: Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET),
      x: Boolean(env.X_CLIENT_ID && env.X_CLIENT_SECRET),
    },
  });
});
app.notFound((c) => c.json({ error: 'Not found' }, 404));
app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  log.error({ err, path: c.req.path }, 'unhandled error');
  return c.json({ error: 'Something went wrong on our side' }, 500);
});

export default app;
export type CheckerType = typeof routes;
