// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Request context shared by every route: who is signed in, which workspace
// they're working in, and the one error shape clients see ({ error }).
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { and, eq } from 'drizzle-orm';
import type { Context } from 'hono';
import { auth, type AuthSession } from '../auth.js';
import { db } from '../db/client.js';
import { member } from '../db/schema.js';

export type AppEnv = {
  Variables: {
    user: AuthSession['user'] | null;
    session: AuthSession['session'] | null;
  };
};

export const withSession = createMiddleware<AppEnv>(async (c, next) => {
  const s = await auth.api.getSession({ headers: c.req.raw.headers });
  c.set('user', s?.user ?? null);
  c.set('session', s?.session ?? null);
  await next();
});

export const fail = (status: 400 | 401 | 403 | 404 | 409 | 410 | 413 | 422 | 429 | 503, message: string): never => {
  throw new HTTPException(status, { message });
};

export function requireUser(c: Context<AppEnv>) {
  const user = c.get('user');
  if (!user) fail(401, 'Sign in to continue');
  return user!;
}

export type Role = 'owner' | 'admin' | 'member';

/** The signed-in person's active workspace and their role in it. */
export async function requireWorkspace(c: Context<AppEnv>, minimum: Role = 'member') {
  const user = requireUser(c);
  const organizationId = (c.get('session') as { activeOrganizationId?: string | null } | null)?.activeOrganizationId;
  if (!organizationId) fail(403, 'Choose a workspace first');
  const [row] = await db
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.organizationId, organizationId!), eq(member.userId, user.id)))
    .limit(1);
  if (!row) fail(403, 'You are not a member of this workspace');
  const roles = row!.role.split(',') as Role[];
  const rank = (r: Role) => ({ member: 0, admin: 1, owner: 2 })[r];
  if (Math.max(...roles.map(rank)) < rank(minimum)) fail(403, `Only workspace ${minimum}s can do this`);
  return { user, organizationId: organizationId!, roles };
}
