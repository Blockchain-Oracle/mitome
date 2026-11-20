// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Webhook URLs are chosen by form owners, so the API must not be talked into
// calling its own network: only public addresses, and HTTPS in production.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { isProduction } from '../env.js';

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith('::ffff:')) return isPrivateAddress(v6.slice(7));
  return v6 === '::1' || v6 === '::' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe80');
}

/** Why a URL can't receive webhooks, or null when it can. */
export async function webhookUrlProblem(raw: string): Promise<string | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return 'Not a URL';
  }
  if (url.protocol !== 'https:' && (isProduction || url.protocol !== 'http:')) return 'Use an https:// URL';
  if (url.username || url.password) return "Don't put credentials in the URL; use the signing secret instead";
  if (!isProduction) return null; // local development may post to localhost
  try {
    const addresses = await lookup(url.hostname, { all: true });
    if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) return 'That address is not reachable from the internet';
  } catch {
    return "That host name doesn't resolve";
  }
  return null;
}
