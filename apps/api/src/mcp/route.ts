// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Where agents connect: POST /mcp, with a Bearer access token from Mitome's
// OAuth server (Better Auth's mcp plugin), plus the discovery documents MCP
// clients fetch from the domain root to find out how to sign in:
// - /.well-known/oauth-protected-resource[/mcp]  (RFC 9728: who issues tokens for /mcp)
// - /.well-known/oauth-authorization-server[/api/auth]  (RFC 8414: the OAuth endpoints)
// - /.well-known/openid-configuration[/api/auth]
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { and, eq } from 'drizzle-orm';
import { createMcpHandler, originValidationResponse } from '@modelcontextprotocol/server';
import { requireMcpAuth } from '@better-auth/mcp';
import { oauthProviderAuthServerMetadata, oauthProviderOpenIdConfigMetadata } from '@better-auth/oauth-provider';
import { auth } from '../auth.js';
import { MCP_RESOURCE, MCP_SCOPES } from '../auth-plugins.js';
import { db } from '../db/client.js';
import { member, oauthConsent } from '../db/schema.js';
import { env, isProduction } from '../env.js';
import { log } from '../lib/log.js';
import { mitomeMcpServer, type Principal } from './server.js';

const handler = createMcpHandler(
  ({ authInfo }) => {
    const principal = authInfo?.extra?.['principal'] as Principal | undefined;
    if (!principal) throw new Error('No principal for this request');
    return mitomeMcpServer(principal);
  },
  { onerror: (err) => log.warn({ err }, 'mcp request') },
);

const deny = (status: number, message: string) => Response.json({ jsonrpc: '2.0', error: { code: -32001, message }, id: null }, { status });

/** Checks the access token, then that its user still belongs to the workspace it was approved for. */
const serveMcp = requireMcpAuth(
  auth,
  async (request, claims) => {
    const userId = typeof claims.sub === 'string' ? claims.sub : undefined;
    const organizationId = typeof claims['org'] === 'string' ? (claims['org'] as string) : undefined;
    if (!userId || !organizationId) return deny(403, 'This connection has no Mitome workspace. Connect Mitome again.');
    const [row] = await db.select({ id: member.id }).from(member).where(and(eq(member.userId, userId), eq(member.organizationId, organizationId))).limit(1);
    if (!row) return deny(403, 'You are no longer a member of the workspace this connection was approved for.');
    const scopes = new Set(String(claims['scope'] ?? '').split(' ').filter(Boolean));
    const principal: Principal = { userId, organizationId, scopes };
    const clientId = String(claims['azp'] ?? claims['client_id'] ?? '');
    // Disconnected in Settings → Connected apps: stop now, not when this token expires.
    const [approved] = await db
      .select({ id: oauthConsent.id })
      .from(oauthConsent)
      .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId), eq(oauthConsent.referenceId, organizationId)))
      .limit(1);
    if (!approved) return deny(401, 'This app was disconnected from Mitome. Connect it again to continue.');
    return handler.fetch(request, { authInfo: { token: '', clientId, scopes: [...scopes], resource: new URL(MCP_RESOURCE), extra: { principal } } });
  },
  { resource: MCP_RESOURCE, challengeScopes: MCP_SCOPES },
);

/** Browsers may only call /mcp from Mitome's own pages (DNS-rebinding guard); agents' servers send no Origin. */
const allowedOrigins = [...env.APP_ORIGINS.map((o) => new URL(o).hostname), ...(isProduction ? [] : ['localhost', '127.0.0.1'])];

const authServerMetadata = oauthProviderAuthServerMetadata(auth);
const openIdMetadata = oauthProviderOpenIdConfigMetadata(auth);
/** The mcp plugin answers the protected-resource document itself when Better Auth's handler sees the root path. */
const protectedResource = (req: Request) => auth.handler(req);

/**
 * The API's own favicon (Mitome's seal), for apps that show a server by its address's icon. Fetched once from
 * the web app, which owns the files.
 */
const icons = new Map<string, { body: ArrayBuffer; type: string }>();
async function icon(file: 'favicon.svg' | 'mitome-mark.png') {
  let hit = icons.get(file);
  if (!hit) {
    const res = await fetch(`${env.APP_ORIGINS[0]}/${file}`);
    if (!res.ok) return new Response(null, { status: 404 });
    hit = { body: await res.arrayBuffer(), type: file.endsWith('.svg') ? 'image/svg+xml' : 'image/png' };
    icons.set(file, hit);
  }
  return new Response(hit.body, { headers: { 'content-type': hit.type, 'cache-control': 'public, max-age=86400' } });
}

export const mcpRoutes = new Hono()
  .get('/favicon.svg', () => icon('favicon.svg'))
  .get('/favicon.ico', () => icon('mitome-mark.png'))
  .get('/favicon.png', () => icon('mitome-mark.png'))
  .get('/apple-touch-icon.png', () => icon('mitome-mark.png'))
  // Discovery documents are public and read by any client, from anywhere.
  .use('/.well-known/*', cors({ origin: '*', allowMethods: ['GET', 'OPTIONS'] }))
  .get('/.well-known/oauth-protected-resource', (c) => protectedResource(c.req.raw))
  .get('/.well-known/oauth-protected-resource/mcp', (c) => protectedResource(c.req.raw))
  .get('/.well-known/oauth-authorization-server', (c) => authServerMetadata(c.req.raw))
  .get('/.well-known/oauth-authorization-server/api/auth', (c) => authServerMetadata(c.req.raw))
  .get('/.well-known/openid-configuration', (c) => openIdMetadata(c.req.raw))
  .get('/.well-known/openid-configuration/api/auth', (c) => openIdMetadata(c.req.raw))
  .use('/mcp', cors({ origin: '*', allowMethods: ['POST', 'OPTIONS'], allowHeaders: ['authorization', 'content-type', 'mcp-protocol-version', 'mcp-session-id'], exposeHeaders: ['www-authenticate'] }))
  .all('/mcp', (c) => originValidationResponse(c.req.raw, allowedOrigins) ?? serveMcp(c.req.raw));
