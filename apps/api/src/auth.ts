// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { asc, eq } from 'drizzle-orm';
import { db } from './db/client.js';
import * as schema from './db/schema.js';
import { authPlugins } from './auth-plugins.js';
import { env, isProduction } from './env.js';

// Development only: production refuses to start without BETTER_AUTH_SECRET (env.ts).
const DEVELOPMENT_SECRET = 'mitome-local-development-secret-do-not-use-in-production';

const workspaceName = (user: { name?: string | null; email: string }) => {
  const name = user.name?.trim() || user.email.split('@')[0]!.split('+')[0]!;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}'s workspace`;
};

/** Everyone starts with a workspace of their own; teammates are invited into it. */
async function createPersonalWorkspace(user: { id: string; name?: string | null; email: string }) {
  const id = crypto.randomUUID();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(schema.organization).values({ id, name: workspaceName(user), slug: `w-${id.slice(0, 13)}`, createdAt: now });
    await tx.insert(schema.member).values({ id: crypto.randomUUID(), organizationId: id, userId: user.id, role: 'owner', createdAt: now });
  });
}

async function firstWorkspaceOf(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ organizationId: schema.member.organizationId })
    .from(schema.member)
    .where(eq(schema.member.userId, userId))
    .orderBy(asc(schema.member.createdAt))
    .limit(1);
  return row?.organizationId ?? null;
}

export const auth = betterAuth({
  appName: 'Mitome',
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET ?? DEVELOPMENT_SECRET,
  trustedOrigins: env.APP_ORIGINS,
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  telemetry: { enabled: false },
  advanced: { cookiePrefix: 'mitome', useSecureCookies: isProduction },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  plugins: authPlugins,
  databaseHooks: {
    user: { create: { after: async (user) => createPersonalWorkspace(user) } },
    session: {
      create: {
        before: async (session) => ({
          data: { ...session, activeOrganizationId: (session as { activeOrganizationId?: string | null }).activeOrganizationId ?? (await firstWorkspaceOf(session.userId)) },
        }),
      },
    },
  },
});

export type AuthSession = typeof auth.$Infer.Session;
