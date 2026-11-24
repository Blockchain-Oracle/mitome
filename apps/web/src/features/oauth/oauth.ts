// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// The OAuth request an AI agent started (Claude, ChatGPT, Cursor…), as Better
// Auth hands it to Mitome's sign-in and consent pages: the authorization
// parameters plus a signature over them.
import { siClaude, siCursor, siGithubcopilot, siGooglegemini, siWindsurf } from 'simple-icons';
import { API_URL } from '@/lib/api';

/** Parameters Better Auth adds to sign the request; everything else is the agent's own authorization request. */
const SIGNATURE_PARAMS = new Set(['sig', 'exp', 'ba_iat', 'ba_pl', 'ba_param']);

/** The agent's authorization request again: once signed in, it goes straight on to consent. */
export function authorizeUrl(search = window.location.search): string {
  const params = new URLSearchParams(search);
  for (const name of [...params.keys()]) if (SIGNATURE_PARAMS.has(name)) params.delete(name);
  return `${API_URL}/api/auth/oauth2/authorize?${params.toString()}`;
}

export const oauthParam = (name: string, search = window.location.search) => new URLSearchParams(search).get(name);

/** "claude.ai" from the redirect address: the spec asks consent screens to show where the code goes. */
export function redirectHost(search = window.location.search): string | null {
  const uri = oauthParam('redirect_uri', search);
  if (!uri) return null;
  try {
    const url = new URL(uri);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.host : `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

/** What each permission lets the agent do, in plain words. */
export const SCOPE_WORDS: Record<string, string> = {
  'forms:read': 'See your forms and how many people answered',
  'forms:write': 'Create forms and change drafts',
  'forms:publish': 'Publish forms on Midnight (Mitome pays the fees)',
  offline_access: 'Stay connected until you disconnect it',
};

/** Known agents' marks, so the consent screen shows who is asking instead of a letter. */
export function appMark(name: string, host: string | null): { path: string; hex: string } | null {
  const text = `${name} ${host ?? ''}`.toLowerCase();
  if (text.includes('claude')) return siClaude;
  if (text.includes('cursor')) return siCursor;
  if (text.includes('windsurf')) return siWindsurf;
  if (text.includes('copilot') || text.includes('vscode') || text.includes('visual studio')) return siGithubcopilot;
  if (text.includes('gemini')) return siGooglegemini;
  return null;
}
