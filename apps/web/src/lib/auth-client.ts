// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Better Auth's browser client: email sign-in links, passkeys, workspaces, guests ("Try it now"), and
// approving AI agents (OAuth).
import { createAuthClient } from 'better-auth/react';
import { anonymousClient, magicLinkClient, organizationClient } from 'better-auth/client/plugins';
import { passkeyClient } from '@better-auth/passkey/client';
import { oauthProviderClient } from '@better-auth/oauth-provider/client';
import { API_URL } from './api';

export const authClient = createAuthClient({
  baseURL: API_URL,
  // oauthProviderClient: on the OAuth consent page, sends the signed authorization request with each POST.
  plugins: [magicLinkClient(), passkeyClient(), organizationClient(), anonymousClient(), oauthProviderClient()],
});
