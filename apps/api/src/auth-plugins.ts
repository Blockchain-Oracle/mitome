// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Owner sign-in: an email link or a passkey (no passwords). Workspaces and
// teammates are Better Auth organizations. Kept apart from auth.ts so the
// schema generator (`npm run auth:schema`) can load it without a database.
import { magicLink, organization } from 'better-auth/plugins';
import { passkey } from '@better-auth/passkey';
import { env } from './env.js';
import { actionEmail, sendEmail } from './lib/email.js';
import { log } from './lib/log.js';
import { LIMITS } from '@mitome/form-schema';

const appOrigin = env.APP_ORIGINS[0]!;

const deliver = (email: Parameters<typeof sendEmail>[0]) => {
  // Not awaited: the response time must not reveal whether an address exists.
  sendEmail(email).catch((err: unknown) => log.error({ err, to: email.to }, 'email failed'));
};

export const authPlugins = [
  magicLink({
    expiresIn: 10 * 60,
    sendMagicLink: async ({ email, url }) =>
      deliver(
        actionEmail({
          to: email,
          subject: 'Sign in to Mitome',
          intro: 'Use this link to sign in to Mitome. It works once and expires in 10 minutes.',
          action: 'Sign in',
          url,
          outro: "If you didn't ask for this, you can ignore this email.",
        }),
      ),
  }),
  passkey({ rpID: env.PASSKEY_RP_ID, rpName: 'Mitome', origin: env.APP_ORIGINS }),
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
