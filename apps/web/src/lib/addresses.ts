// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Where the API and the checker live. Mitome answers on more than one address: its own domain, and
// the server's earlier one, which links people already shared still open. On a page served from
// `app.<domain>` they are its siblings `api.<domain>` and `verify.<domain>`, so each address keeps
// its own sign-in and the browser never has to send a cookie to another site. Anywhere else (local
// development, the form preview an AI app shows in chat) the build's settings decide.

function sibling(name: 'api' | 'verify', built: string): string {
  // `location` is the page's in a window and the script's in a worker: the same origin either way.
  const here = (globalThis as { location?: Location }).location;
  if (!here || !here.hostname.startsWith('app.')) return built;
  let url: URL;
  try {
    url = new URL(built);
  } catch {
    return built;
  }
  // Only where the build follows the same naming (never on localhost).
  if (!url.hostname.startsWith(`${name}.`)) return built;
  return `${here.protocol}//${name}.${here.hostname.slice('app.'.length)}`;
}

export const API_URL = sibling('api', (import.meta.env['VITE_API_URL'] as string | undefined) ?? 'http://localhost:8787');
export const CHECKER_URL = sibling('verify', (import.meta.env['VITE_CHECKER_URL'] as string | undefined) ?? 'http://127.0.0.1:8788');
