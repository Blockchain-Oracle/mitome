// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { bodyLimit } from 'hono/body-limit';
import { auth } from './auth.js';
import { env } from './env.js';
import { log } from './lib/log.js';
import { withSession, type AppEnv } from './lib/http.js';
import { keyRoutes } from './routes/keys.js';
import { formRoutes } from './routes/forms.js';
import { MAX_SEALED_FILE_BYTES, clientIp, publicRoutes } from './routes/public.js';
import { allow } from './lib/rate-limit.js';
import { webhookRoutes } from './routes/webhooks.js';
import { meRoutes } from './routes/me.js';
import { listRoutes } from './routes/lists.js';
import { domainRoutes } from './routes/domains.js';
import { inboxRoutes } from './routes/inbox.js';
import { checkInRoutes } from './routes/check-in.js';

const MAX_BODY_BYTES = 1024 * 1024;

const app = new Hono<AppEnv>();

// The app (app.mitome.io) and this API (api.mitome.io) are the same site.
app.use('*', secureHeaders({ crossOriginResourcePolicy: 'same-site' }));
app.use('/api/*', cors({ origin: env.APP_ORIGINS, credentials: true, maxAge: 600 }));
const tooLarge = (c: Context) => c.json({ error: 'That request is too large' }, 413);
const jsonLimit = bodyLimit({ maxSize: MAX_BODY_BYTES, onError: tooLarge });
const fileLimit = bodyLimit({ maxSize: MAX_SEALED_FILE_BYTES, onError: tooLarge });
app.use('/api/*', (c, next) => (c.req.method === 'POST' && /^\/api\/public\/forms\/[^/]+\/files$/.test(c.req.path) ? fileLimit : jsonLimit)(c, next));

// Better Auth: sign-in links, passkeys, sessions, workspaces and invitations.
// New guest workspaces ("Try it now") are rate-limited per address.
app.post('/api/auth/sign-in/anonymous', (c, next) =>
  allow(`guest:${clientIp(c)}`, env.GUEST_SIGNUPS_PER_IP_PER_HOUR, 60 * 60_000) ? next() : c.json({ error: 'Too many new guest workspaces from your network. Try again later.' }, 429),
);
app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw));

// People answering forms are never looked up: public routes don't read sessions,
// so an answer can't be tied to a Mitome account even if a cookie comes along.
app.use('/api/*', (c, next) => (c.req.path.startsWith('/api/public/') ? next() : withSession(c, next)));

const routes = app
  .basePath('/api')
  .route('/', meRoutes)
  .route('/', keyRoutes)
  .route('/', formRoutes)
  .route('/', webhookRoutes)
  .route('/', listRoutes)
  .route('/', domainRoutes)
  .route('/', inboxRoutes)
  .route('/', checkInRoutes)
  .route('/', publicRoutes);

app.get('/health', (c) => c.json({ ok: true }));

app.notFound((c) => c.json({ error: 'Not found' }, 404));
app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  log.error({ err, path: c.req.path }, 'unhandled error');
  return c.json({ error: 'Something went wrong on our side' }, 500);
});

export default app;
/** The typed API for the web app's client (`hc<AppType>`). */
export type AppType = typeof routes;
