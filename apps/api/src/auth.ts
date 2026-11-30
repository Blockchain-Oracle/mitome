// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from 'better-auth/api';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from './db/client.js';
import * as schema from './db/schema.js';
import { authPlugins, isGuestEmail, onRequestedAddress } from './auth-plugins.js';
import { env, isProduction } from './env.js';
import { actionEmail, sendEmail } from './lib/email.js';
import { log } from './lib/log.js';

// Development only: production refuses to start without BETTER_AUTH_SECRET (env.ts).
const DEVELOPMENT_SECRET = 'mitome-local-development-secret-do-not-use-in-production';

const GUEST_WORKSPACE_NAME = 'Guest workspace';

const workspaceName = (user: { name?: string | null; email: string; isAnonymous?: boolean | null }) => {
  if (user.isAnonymous) return GUEST_WORKSPACE_NAME;
  const name = user.name?.trim() || user.email.split('@')[0]!.split('+')[0]!;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}'s workspace`;
};

/** Everyone starts with a workspace of their own; teammates are invited into it. */
async function createPersonalWorkspace(user: { id: string; name?: string | null; email: string; isAnonymous?: boolean | null }) {
  const id = crypto.randomUUID();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(schema.organization).values({ id, name: workspaceName(user), slug: `w-${id.slice(0, 13)}`, createdAt: now });
    await tx.insert(schema.member).values({ id: crypto.randomUUID(), organizationId: id, userId: user.id, role: 'owner', createdAt: now });
  });
}

/** The workspace a guest started keeps its placeholder name until they keep it. */
async function renameGuestWorkspace(userId: string, name: string) {
  const owned = db.select({ id: schema.member.organizationId }).from(schema.member).where(and(eq(schema.member.userId, userId), eq(schema.member.role, 'owner')));
  await db.update(schema.organization).set({ name }).where(and(eq(schema.organization.name, GUEST_WORKSPACE_NAME), inArray(schema.organization.id, owned)));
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

/**
 * A guest's "keep my workspace" link must be opened in their own signed-in browser.
 * Otherwise anyone could ask to keep a workspace under someone else's address and
 * wait for its owner to click the link, taking the address over. The token's payload
 * is read here only to decide that; Better Auth checks its signature right after.
 */
async function requireSameGuest(ctx: Parameters<Parameters<typeof createAuthMiddleware>[0]>[0]) {
  const token = typeof ctx.query?.['token'] === 'string' ? (ctx.query['token'] as string) : '';
  let payload: { updateTo?: string; userId?: string } = {};
  try {
    payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as typeof payload;
  } catch {
    return;
  }
  if (!payload.updateTo) return;
  const session = await getSessionFromCtx(ctx);
  if (session?.user.id === payload.userId) return;
  throw ctx.redirect(`${env.APP_ORIGINS[0]}/sign-in?notice=keep-device`);
}

/** Read from the database, not the session's cookie cache, which can lag a guest keeping their workspace. */
async function isGuest(userId: string | undefined) {
  if (!userId) return false;
  const [row] = await db.select({ isAnonymous: schema.user.isAnonymous }).from(schema.user).where(eq(schema.user.id, userId)).limit(1);
  return Boolean(row?.isAnonymous);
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
  // The jwt plugin's own /token would hand out JWTs for browser sessions; agents get theirs from /oauth2/token.
  disabledPaths: ['/token'],
  // A guest keeps their workspace by adding an email to the same account (see auth-plugins.ts). The
  // email only changes once the link sent to it is opened, so nobody can claim an address they don't read.
  user: { changeEmail: { enabled: true } },
  emailVerification: {
    sendVerificationEmail: async ({ user, url }, request) => {
      sendEmail(
        actionEmail({
          to: user.email,
          subject: 'Keep your Mitome workspace',
          intro: 'Someone asked to keep a Mitome guest workspace with this email. If it was you, open this link in the same browser you used, and you can sign in with this email from any device.',
          action: 'Keep my workspace',
          url: onRequestedAddress(url, request),
          outro: "If you didn't ask for this, you can ignore this email.",
        }),
      ).catch((err: unknown) => log.error({ err }, 'email failed'));
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === '/verify-email') return requireSameGuest(ctx);
      if (ctx.path !== '/organization/invite-member' && ctx.path !== '/change-email') return;
      const guest = await isGuest((await getSessionFromCtx(ctx))?.user.id);
      if (ctx.path === '/organization/invite-member') {
        if (guest) throw new APIError('FORBIDDEN', { message: 'Keep your workspace with a passkey or email to invite teammates' });
        return;
      }
      // Guests, and people who kept a guest workspace with a passkey (still on the placeholder address).
      const placeholder = isGuestEmail((await getSessionFromCtx(ctx))?.user.email ?? '');
      if (!guest && !placeholder) throw new APIError('FORBIDDEN', { message: 'Only a guest workspace can add an email here' });
      if (isGuestEmail(String((ctx.body as { newEmail?: unknown } | undefined)?.newEmail ?? ''))) throw new APIError('BAD_REQUEST', { message: 'Use your own email' });
    }),
    after: createAuthMiddleware(async (ctx) => {
      // A guest who registered a passkey has a way back in: they're no longer a guest. (After-hooks
      // also run when the endpoint failed, so a failed registration changes nothing.)
      if (ctx.path !== '/passkey/verify-registration' || isAPIError(ctx.context.returned) || !ctx.context.returned) return;
      const userId = ctx.context.session?.user.id ?? (await getSessionFromCtx(ctx))?.user.id;
      if (!userId || !(await isGuest(userId))) return;
      await db.update(schema.user).set({ isAnonymous: false }).where(eq(schema.user.id, userId));
      // No email to name it after yet; they can rename it in Settings.
      await renameGuestWorkspace(userId, 'My workspace');
    }),
  },
  databaseHooks: {
    user: {
      create: { after: async (user) => createPersonalWorkspace(user) },
      // A guest whose confirmed email just replaced the placeholder one is no longer a guest,
      // and their "Guest workspace" takes their name.
      update: {
        // Only a guest's confirmed link changes an email (requireSameGuest), so the address is proven.
        // The placeholder name "Guest" goes too, so the app names them from their email.
        before: async (data) =>
          typeof data.email === 'string' && !isGuestEmail(data.email) ? { data: { ...data, isAnonymous: false, emailVerified: true, name: '' } } : undefined,
        after: async (user) => {
          if (isGuestEmail(user.email)) return;
          await renameGuestWorkspace(user.id, workspaceName({ email: user.email }));
        },
      },
    },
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
