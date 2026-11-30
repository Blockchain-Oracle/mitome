// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Owner sign-in: an email link or a passkey (no passwords). Workspaces and
// teammates are Better Auth organizations. Kept apart from auth.ts so the
// schema generator (`npm run auth:schema`) can load it without a database.
import { jwt, magicLink, organization } from 'better-auth/plugins';
import { mcp } from '@better-auth/mcp';
import { cimd } from '@better-auth/cimd';
import { fetchClientMetadataResource } from '@better-auth/cimd/node';
import { anonymous } from 'better-auth/plugins/anonymous';
import { passkey } from '@better-auth/passkey';
import { env } from './env.js';
import { actionEmail, sendEmail } from './lib/email.js';
import { log } from './lib/log.js';
import { LIMITS } from '@mitome/form-schema';

const appOrigin = env.APP_ORIGINS[0]!;

/**
 * AI agents (Claude, ChatGPT, Cursor…) connect to Mitome's MCP server at `<api>/mcp`. Its access tokens are
 * bound to that address (RFC 8707) and carry the workspace the owner approved.
 */
export const MCP_RESOURCE = `${new URL(env.BETTER_AUTH_URL).origin}/mcp`;
/** The same server at its earlier addresses: agents connected there keep working (mcp/route.ts). */
export const MCP_RESOURCE_ALIASES = env.API_ALIASES.map((url) => `${new URL(url).origin}/mcp`);

/** Every address this API answers on: its own first, then the earlier ones. */
const apiOrigins = [env.BETTER_AUTH_URL, ...env.API_ALIASES].map((url) => new URL(url));

/**
 * Better Auth builds email links on the API's main address. Someone who asked from an earlier address
 * has their session and keys in that browser, under that address, so their link goes back there.
 */
export function onRequestedAddress(link: string, request: Request | undefined): string {
  const host = request?.headers.get('host');
  const asked = apiOrigins.find((origin) => origin.host === host);
  if (!asked) return link;
  const url = new URL(link);
  url.protocol = asked.protocol;
  url.host = asked.host;
  return url.toString();
}
/** What an agent may do: read forms and counts, change drafts, publish. Never read answers (they're sealed). */
export const MCP_SCOPES = ['forms:read', 'forms:write', 'forms:publish'] as const;

/**
 * The workspace an agent acts in: the one active in the browser that approved it. Membership is checked
 * again on every tool call (mcp/server.ts), so leaving the workspace cuts the agent off.
 */
async function approvedWorkspace({ user, session }: { user: { id: string }; session: Record<string, unknown> }) {
  const organizationId = session['activeOrganizationId'];
  if (typeof organizationId !== 'string' || !organizationId) throw new Error('Choose a workspace in Mitome first');
  // Imported here so the schema generator can load this file without a database.
  const [{ db }, { member }, { and, eq }] = await Promise.all([import('./db/client.js'), import('./db/schema.js'), import('drizzle-orm')]);
  const [row] = await db.select({ id: member.id }).from(member).where(and(eq(member.organizationId, organizationId), eq(member.userId, user.id))).limit(1);
  if (!row) throw new Error('You are not a member of this workspace');
  return organizationId;
}

/** Guests get a placeholder address on a domain that can't receive mail. */
export const GUEST_EMAIL_DOMAIN = 'guest.mitome.invalid';
export const isGuestEmail = (email: string) => email.toLowerCase().endsWith(`@${GUEST_EMAIL_DOMAIN}`);

const deliver = (email: Parameters<typeof sendEmail>[0]) => {
  // Not awaited: the response time must not reveal whether an address exists.
  sendEmail(email).catch((err: unknown) => log.error({ err, to: email.to }, 'email failed'));
};

export const authPlugins = [
  // Signing keys for agents' access tokens (served at /api/auth/jwks). Its own /token is turned off in auth.ts.
  jwt({ disableSettingJwtHeader: true }),
  mcp({
    resource: MCP_RESOURCE,
    // Tokens may also be bound to an earlier address, for apps that were connected there.
    resources: MCP_RESOURCE_ALIASES,
    clientRegistrationDefaultResources: MCP_RESOURCE_ALIASES,
    // OAuth sign-in happens on Mitome's own pages: passkey, email link or "try as guest", then a consent screen.
    loginPage: `${appOrigin}/oauth/sign-in`,
    consentPage: `${appOrigin}/oauth/consent`,
    scopes: ['openid', 'profile', 'email', 'offline_access', ...MCP_SCOPES],
    // Claude, Claude Code and ChatGPT identify themselves by a metadata document (cimd below); Cursor and
    // VS Code register themselves, and some of them leave out their application type.
    allowDynamicClientRegistration: true,
    allowUnauthenticatedClientRegistration: true,
    clientRegistrationDefaultApplicationType: 'infer',
    postLogin: { page: `${appOrigin}/oauth/consent`, shouldRedirect: () => false, consentReferenceId: approvedWorkspace },
    customAccessTokenClaims: ({ referenceId }) => (referenceId ? { org: referenceId } : {}),
  }),
  cimd({ fetchClientMetadataResource, metadataProfile: 'mcp-2026-07-28' }),
  magicLink({
    expiresIn: 10 * 60,
    sendMagicLink: async ({ email, url }, ctx) =>
      deliver(
        actionEmail({
          to: email,
          subject: 'Sign in to Mitome',
          intro: 'Use this link to sign in to Mitome. It works once and expires in 10 minutes.',
          action: 'Sign in',
          url: onRequestedAddress(url, ctx?.request),
          outro: "If you didn't ask for this, you can ignore this email.",
        }),
      ),
  }),
  passkey({ rpID: env.PASSKEY_RP_ID, rpName: 'Mitome', origin: env.APP_ORIGINS }),
  // "Try it now": a real workspace with no email. A guest keeps it by adding a
  // passkey or an email to the same account later (never by signing in to a
  // different one, which would leave the guest's forms behind).
  // Never delete a guest who signs in to another account: their workspace and its forms would lose their only member.
  anonymous({ emailDomainName: GUEST_EMAIL_DOMAIN, generateName: () => 'Guest', disableDeleteAnonymousUser: true }),
  organization({
    creatorRole: 'owner',
    // Each member's key is one of the form's answer keys, and a form holds at most 8.
    membershipLimit: LIMITS.answerKeys,
    invitationExpiresIn: 7 * 24 * 60 * 60,
    sendInvitationEmail: async ({ id, email, organization: workspace, inviter }) =>
      deliver(
        actionEmail({
          to: email,
          subject: `${inviter.user.name || inviter.user.email} invited you to ${workspace.name} on Mitome`,
          intro: `${inviter.user.name || inviter.user.email} invited you to the ${workspace.name} workspace on Mitome, to build forms and read their answers together.`,
          action: 'Accept invitation',
          url: `${appOrigin}/invite/${id}`,
          outro: 'The invitation expires in 7 days.',
        }),
      ),
  }),
];
