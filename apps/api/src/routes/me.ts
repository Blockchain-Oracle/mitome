// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Everything the owner app needs on load: who you are, your workspaces, and
// what's still to set up (keys) before you can publish.
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { member, organization, user, vault, workspaceKey, workspaceKeyShare } from '../db/schema.js';
import { fail, requireUser, type AppEnv } from '../lib/http.js';
import { allow } from '../lib/rate-limit.js';
import { digestSetting, sendDigestNow, setDigest } from '../services/digest.js';
import { chains } from '../midnight/chain.js';

export const meRoutes = new Hono<AppEnv>()
  .get('/me', async (c) => {
    const me = requireUser(c);
    const activeId = (c.get('session') as { activeOrganizationId?: string | null } | null)?.activeOrganizationId ?? null;
    const workspaces = await db
      .select({ id: organization.id, name: organization.name, slug: organization.slug, logo: organization.logo, role: member.role })
      .from(member)
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .where(eq(member.userId, me.id));
    const [myVault] = await db.select({ userId: vault.userId }).from(vault).where(eq(vault.userId, me.id)).limit(1);
    // Read fresh, not from the session's cookie cache: a guest who just kept their workspace stops being one at once.
    const [fresh] = await db.select({ email: user.email, isAnonymous: user.isAnonymous }).from(user).where(eq(user.id, me.id)).limit(1);
    const [key] = activeId ? await db.select({ id: workspaceKey.organizationId }).from(workspaceKey).where(eq(workspaceKey.organizationId, activeId)).limit(1) : [];
    const [share] = activeId
      ? await db
          .select({ id: workspaceKeyShare.userId })
          .from(workspaceKeyShare)
          .where(and(eq(workspaceKeyShare.organizationId, activeId), eq(workspaceKeyShare.userId, me.id)))
          .limit(1)
      : [];
    return c.json({
      user: { id: me.id, name: me.name, email: fresh?.email ?? me.email, image: me.image, isGuest: Boolean(fresh?.isAnonymous) },
      workspace: workspaces.find((w) => w.id === activeId) ?? null,
      workspaces,
      setup: { vault: Boolean(myVault), workspaceKey: Boolean(key), myShare: Boolean(share) },
    });
  })
  // The networks new forms can be published to, the first being the default, and whether each is ready.
  // Your own settings: for now, the daily email.
  .get('/me/settings', async (c) => c.json(await digestSetting(requireUser(c).id)))
  .patch('/me/settings', zValidator('json', z.object({ digest: z.boolean() })), async (c) => {
    const me = requireUser(c);
    await setDigest(me.id, c.req.valid('json').digest);
    return c.json(await digestSetting(me.id));
  })
  .post('/me/digest', async (c) => {
    const me = requireUser(c);
    if (!allow(`digest-now:${me.id}`, 3, 60 * 60_000)) fail(429, 'That’s a few already this hour. Try again later.');
    try {
      await sendDigestNow(me);
    } catch (err) {
      fail(422, err instanceof Error ? err.message : 'Couldn’t send it');
    }
    return c.json({ sent: true, to: me.email });
  })
  .get('/status', (c) => c.json({ midnight: { networks: [...chains.values()].map((ch) => ({ network: ch.network, status: ch.status })) } }));
