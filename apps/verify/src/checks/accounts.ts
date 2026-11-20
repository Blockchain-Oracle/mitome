// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// "Owns a GitHub, Discord or X account" (optionally one on the owner's list),
// with the OAuth 2.0 authorization-code flow written out here, so the step
// that confirms people's accounts depends on nothing but fetch. No Mitome
// account is made: the checker reads the account's id and handle once, keeps
// a keyed hash of the id as the nullifier seed, and forgets the rest.
//
// The flow runs in a popup on this service's origin:
//   start     -> sets a cookie binding the flow to this browser, redirects
//   provider  -> the person signs in and approves
//   callback  -> checks state and cookie, exchanges the code, reads the account,
//                marks the session, posts the result to the opener, closes
// Without the cookie check, someone could send a victim their own start link
// and collect a pass for the victim's account.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { normalizeListEntry } from '@mitome/form-schema';
import { env, isProduction } from '../env.js';
import { log } from '../log.js';
import { onList } from '../lists.js';
import { secretDigest, seedFor } from '../seeds.js';
import { clearPending, fail, loadSession, markPassed, setPending, type FormForChecks } from '../sessions.js';

export type Provider = 'github' | 'discord' | 'x';

interface ProviderConfig {
  name: string;
  authorize: string;
  token: string;
  scopes: string[];
  /** PKCE (S256). Discord refuses it for confidential clients; X requires it. */
  pkce: boolean;
  clientId?: string;
  clientSecret?: string;
  me(token: string): Promise<{ id: string; handle: string }>;
}

const getJson = async (url: string, token: string) => {
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}`, accept: 'application/json', 'user-agent': 'Mitome-Checker' } });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return (await res.json()) as Record<string, any>;
};

const PROVIDERS: Record<Provider, ProviderConfig> = {
  github: {
    name: 'GitHub',
    authorize: 'https://github.com/login/oauth/authorize',
    token: 'https://github.com/login/oauth/access_token',
    scopes: [], // no scope: public profile only
    pkce: true,
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_CLIENT_SECRET,
    me: async (t) => {
      const u = await getJson('https://api.github.com/user', t);
      return { id: String(u['id']), handle: String(u['login']) };
    },
  },
  discord: {
    name: 'Discord',
    authorize: 'https://discord.com/oauth2/authorize',
    token: 'https://discord.com/api/oauth2/token',
    scopes: ['identify'],
    pkce: false,
    clientId: env.DISCORD_CLIENT_ID,
    clientSecret: env.DISCORD_CLIENT_SECRET,
    me: async (t) => {
      const u = await getJson('https://discord.com/api/users/@me', t);
      return { id: String(u['id']), handle: String(u['username']) };
    },
  },
  x: {
    name: 'X',
    authorize: 'https://x.com/i/oauth2/authorize',
    token: 'https://api.x.com/2/oauth2/token',
    scopes: ['users.read', 'tweet.read'],
    pkce: true,
    clientId: env.X_CLIENT_ID,
    clientSecret: env.X_CLIENT_SECRET,
    me: async (t) => {
      const u = await getJson('https://api.x.com/2/users/me', t);
      return { id: String(u['data']?.id), handle: String(u['data']?.username) };
    },
  },
};

const FLOW_TTL_MS = 10 * 60_000;
const COOKIE = 'mitome_oauth';
const b64url = (b: Buffer) => b.toString('base64url');
const redirectUri = (p: Provider) => `${env.PUBLIC_URL}/v1/accounts/callback/${p}`;
const sameText = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

type Pending = { provider: Provider; state: string; verifier: string; binding: string; expiresAt: number };

/** Which account providers are configured on this server. */
export const availableProviders = () => (Object.keys(PROVIDERS) as Provider[]).filter((p) => PROVIDERS[p].clientId && PROVIDERS[p].clientSecret);

function accountCheck(f: FormForChecks) {
  const c = f.checks.find((x) => x.kind === 'account');
  return c?.kind === 'account' ? c : fail(422, 'This form has no account check');
}

/** GET …/accounts/:provider/start: opened in the popup. */
export async function startAccount(c: Context, sessionId: string, provider: Provider) {
  const { session, form } = await loadSession(sessionId);
  const check = accountCheck(form);
  if (!check.providers.includes(provider)) return fail(422, `This form doesn't accept ${PROVIDERS[provider].name} accounts`);
  const cfg = PROVIDERS[provider];
  if (!cfg.clientId || !cfg.clientSecret) return fail(503, `${cfg.name} sign-in isn't set up on this server yet`);

  const state = `${session.id}.${b64url(randomBytes(24))}`;
  const verifier = b64url(randomBytes(32));
  const binding = b64url(randomBytes(24));
  await setPending(session.id, 'oauth', { provider, state, verifier, binding: secretDigest(binding), expiresAt: Date.now() + FLOW_TTL_MS } satisfies Pending);
  setCookie(c, COOKIE, binding, { httpOnly: true, secure: isProduction, sameSite: 'Lax', path: '/v1/accounts/callback', maxAge: FLOW_TTL_MS / 1000 });

  const url = new URL(cfg.authorize);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', cfg.clientId);
  url.searchParams.set('redirect_uri', redirectUri(provider));
  url.searchParams.set('state', state);
  if (cfg.scopes.length) url.searchParams.set('scope', cfg.scopes.join(' '));
  if (cfg.pkce) {
    url.searchParams.set('code_challenge', b64url(createHash('sha256').update(verifier).digest()));
    url.searchParams.set('code_challenge_method', 'S256');
  }
  return c.redirect(url.toString(), 302);
}

/** GET /v1/accounts/callback/:provider: the provider sends the person back here. */
export async function finishAccount(c: Context, provider: Provider): Promise<{ ok: boolean; message: string; sessionId?: string }> {
  const state = c.req.query('state') ?? '';
  const sessionId = state.split('.')[0] ?? '';
  if (c.req.query('error')) return { ok: false, message: 'You cancelled the sign-in.', sessionId };
  const code = c.req.query('code');
  const binding = getCookie(c, COOKIE);
  deleteCookie(c, COOKIE, { path: '/v1/accounts/callback' });

  const { session, form } = await loadSession(sessionId);
  const pending = session.pending['oauth'] as Pending | undefined;
  await clearPending(session.id, 'oauth');
  if (!pending || pending.expiresAt < Date.now() || pending.provider !== provider || !sameText(pending.state, state) || !code) {
    return { ok: false, message: 'This sign-in link has expired. Start again from the form.', sessionId };
  }
  if (!binding || !sameText(secretDigest(binding), pending.binding)) {
    return { ok: false, message: 'Start the sign-in from the form in this browser.', sessionId };
  }

  const cfg = PROVIDERS[provider];
  let account: { id: string; handle: string };
  try {
    const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(provider) });
    if (cfg.pkce) body.set('code_verifier', pending.verifier);
    const res = await fetch(cfg.token, {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64')}`,
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body,
    });
    const tokens = (await res.json()) as { access_token?: string; error?: string };
    if (!res.ok || !tokens.access_token) throw new Error(`token exchange failed: ${tokens.error ?? res.status}`);
    account = await cfg.me(tokens.access_token);
    if (!account.id || account.id === 'undefined') throw new Error('no account id');
  } catch (err) {
    log.warn({ err, provider }, 'account check failed');
    return { ok: false, message: `${cfg.name} didn't confirm your account. Try again.`, sessionId };
  }

  const check = accountCheck(form);
  if (check.list) {
    const handle = normalizeListEntry('account', account.handle);
    if (!handle || !(await onList(check.list.listId, 'account', handle))) {
      return { ok: false, message: `@${account.handle} isn't on the list for this form.`, sessionId };
    }
  }
  await markPassed(session.id, ['account'], { kind: 'account', value: seedFor('account', `${provider}:${account.id}`, form.contractAddress) });
  return { ok: true, message: `Confirmed: @${account.handle} on ${cfg.name}. You can close this window.`, sessionId };
}

/** The popup's last page: tells the form (in the opener) and closes. */
export function popupPage(result: { ok: boolean; message: string; sessionId?: string }) {
  // `<` escaped so nothing in a message can end the script block.
  const safeJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
  const payload = safeJson({ type: 'mitome:check', kind: 'account', ok: result.ok, message: result.message, sessionId: result.sessionId ?? null });
  const origins = safeJson(env.APP_ORIGINS);
  const text = result.message.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mitome</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fafafa;color:#171717;font:15px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}p{max-width:320px;text-align:center;padding:24px}</style></head>
<body><p>${text}</p><script>
(function(){var m=${payload};var o=${origins};if(window.opener){for(var i=0;i<o.length;i++){try{window.opener.postMessage(m,o[i])}catch(e){}}${result.ok ? 'setTimeout(function(){window.close()},600)' : ''}}})();
</script></body></html>`;
}
