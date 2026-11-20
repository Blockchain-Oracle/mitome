// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Owner keys. The server only ever holds ciphertext and public keys:
// - a vault per person (sealed in their browser with their recovery key);
// - a workspace owner key, shared with members as boxes sealed to each
//   member's own key, also made in browsers.
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, eq, sql } from 'drizzle-orm';
import { equalBytes, isUsableBoxKey, toBase64Url } from '@mitome/crypto';
import { db } from '../db/client.js';
import { member, user, vault, workspaceKey, workspaceKeyShare } from '../db/schema.js';
import { base64url, point } from '../lib/encoding.js';
import { fail, requireUser, requireWorkspace, type AppEnv } from '../lib/http.js';

const MAX_VAULT_BYTES = 4_096;
const MAX_SHARE_BYTES = 1_024;

export const keyRoutes = new Hono<AppEnv>()
  .get('/vault', async (c) => {
    const me = requireUser(c);
    const [row] = await db.select().from(vault).where(eq(vault.userId, me.id)).limit(1);
    if (!row) return c.json({ vault: null });
    return c.json({ vault: { sealed: toBase64Url(row.sealed), boxPublicKey: toBase64Url(row.boxPublicKey), updatedAt: row.updatedAt } });
  })
  .put('/vault', zValidator('json', z.object({ sealed: base64url(MAX_VAULT_BYTES), boxPublicKey: base64url(32) })), async (c) => {
    const me = requireUser(c);
    const { sealed, boxPublicKey } = c.req.valid('json');
    if (!isUsableBoxKey(boxPublicKey)) fail(422, 'That public key cannot receive answers');
    const [existing] = await db.select().from(vault).where(eq(vault.userId, me.id)).limit(1);
    // A new recovery key may re-seal the same keys; swapping the key itself would
    // orphan every answer sealed to the old one.
    if (existing && !equalBytes(existing.boxPublicKey, boxPublicKey)) fail(409, 'Your vault already holds a different key');
    await db
      .insert(vault)
      .values({ userId: me.id, sealed, boxPublicKey })
      .onConflictDoUpdate({ target: vault.userId, set: { sealed, updatedAt: new Date() } });
    return c.json({ ok: true });
  })
  .get('/workspace/keys', async (c) => {
    const { user: me, organizationId } = await requireWorkspace(c);
    const [key] = await db.select().from(workspaceKey).where(eq(workspaceKey.organizationId, organizationId)).limit(1);
    const members = await db
      .select({ userId: member.userId, role: member.role, name: user.name, email: user.email, boxPublicKey: vault.boxPublicKey, share: workspaceKeyShare.box })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .leftJoin(vault, eq(vault.userId, member.userId))
      .leftJoin(workspaceKeyShare, and(eq(workspaceKeyShare.organizationId, member.organizationId), eq(workspaceKeyShare.userId, member.userId)))
      .where(eq(member.organizationId, organizationId));
    const mine = members.find((m) => m.userId === me.id);
    return c.json({
      signingPublicKey: key?.signingPublicKey ?? null,
      myShare: mine?.share ? toBase64Url(mine.share) : null,
      members: members.map((m) => ({
        userId: m.userId,
        name: m.name,
        email: m.email,
        role: m.role,
        boxPublicKey: m.boxPublicKey ? toBase64Url(m.boxPublicKey) : null,
        hasShare: m.share !== null,
      })),
    });
  })
  .post(
    '/workspace/keys',
    zValidator('json', z.object({ signingPublicKey: point, shares: z.array(z.object({ userId: z.string(), box: base64url(MAX_SHARE_BYTES) })).min(1).max(8) })),
    async (c) => {
      const { user: me, organizationId } = await requireWorkspace(c, 'admin');
      const body = c.req.valid('json');
      if (!body.shares.some((s) => s.userId === me.id)) fail(422, 'Keep a share for yourself');
      await db.transaction(async (tx) => {
        const inserted = await tx
          .insert(workspaceKey)
          .values({ organizationId, signingPublicKey: body.signingPublicKey, createdBy: me.id })
          .onConflictDoNothing()
          .returning();
        if (inserted.length === 0) fail(409, 'This workspace already has an owner key');
        await tx.insert(workspaceKeyShare).values(body.shares.map((s) => ({ organizationId, userId: s.userId, box: s.box, sharedBy: me.id })));
      });
      return c.json({ ok: true }, 201);
    },
  )
  .put(
    '/workspace/keys/shares',
    zValidator('json', z.object({ shares: z.array(z.object({ userId: z.string(), box: base64url(MAX_SHARE_BYTES) })).min(1).max(8) })),
    async (c) => {
      const { user: me, organizationId } = await requireWorkspace(c);
      const [mine] = await db
        .select()
        .from(workspaceKeyShare)
        .where(and(eq(workspaceKeyShare.organizationId, organizationId), eq(workspaceKeyShare.userId, me.id)))
        .limit(1);
      if (!mine) fail(403, 'Only members who hold the workspace key can share it');
      const memberIds = new Set((await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, organizationId))).map((m) => m.userId));
      const { shares } = c.req.valid('json');
      if (shares.some((s) => !memberIds.has(s.userId))) fail(422, 'Shares can only go to members of this workspace');
      await db
        .insert(workspaceKeyShare)
        .values(shares.map((s) => ({ organizationId, userId: s.userId, box: s.box, sharedBy: me.id })))
        .onConflictDoUpdate({
          target: [workspaceKeyShare.organizationId, workspaceKeyShare.userId],
          set: { box: sql`excluded.box`, sharedBy: me.id, updatedAt: new Date() },
        });
      return c.json({ ok: true });
    },
  );
