// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// AI agents someone connected to this workspace (Claude, ChatGPT, Cursor…),
// and disconnecting them. Disconnecting removes the approval and its refresh
// tokens; /mcp also checks the approval on every call, so the agent stops at
// once, not when its current access token runs out.
import { Hono } from 'hono';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken } from '../db/schema.js';
import { fail, requireWorkspace, type AppEnv } from '../lib/http.js';

export const connectedAppRoutes = new Hono<AppEnv>()
  .get('/connected-apps', async (c) => {
    const { user, organizationId } = await requireWorkspace(c);
    const rows = await db
      .select({ id: oauthConsent.id, clientId: oauthConsent.clientId, scopes: oauthConsent.scopes, createdAt: oauthConsent.createdAt, name: oauthClient.name, uri: oauthClient.uri, icon: oauthClient.icon, redirectUris: oauthClient.redirectUris })
      .from(oauthConsent)
      .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
      .where(and(eq(oauthConsent.userId, user.id), eq(oauthConsent.referenceId, organizationId)))
      .orderBy(desc(oauthConsent.createdAt));
    return c.json({
      apps: rows.map((r) => {
        let host: string | null = null;
        try {
          host = r.redirectUris[0] ? new URL(r.redirectUris[0]).host || null : null;
        } catch {
          host = null;
        }
        return { id: r.id, name: r.name ?? host ?? 'An app', host, icon: r.icon, scopes: r.scopes, connectedAt: r.createdAt.toISOString() };
      }),
    });
  })
  .delete('/connected-apps/:id', async (c) => {
    const { user, organizationId } = await requireWorkspace(c);
    const [consent] = await db
      .select()
      .from(oauthConsent)
      .where(and(eq(oauthConsent.id, c.req.param('id')), eq(oauthConsent.userId, user.id), eq(oauthConsent.referenceId, organizationId)))
      .limit(1);
    if (!consent) return fail(404, 'No such connected app');
    await db.transaction(async (tx) => {
      await tx.delete(oauthRefreshToken).where(and(eq(oauthRefreshToken.userId, user.id), eq(oauthRefreshToken.clientId, consent.clientId), eq(oauthRefreshToken.referenceId, organizationId)));
      await tx.delete(oauthAccessToken).where(and(eq(oauthAccessToken.userId, user.id), eq(oauthAccessToken.clientId, consent.clientId), eq(oauthAccessToken.referenceId, organizationId)));
      await tx.delete(oauthConsent).where(eq(oauthConsent.id, consent.id));
    });
    return c.body(null, 204);
  });
