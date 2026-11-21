// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Verified domains: a workspace adds a TXT record `mitome-verify=<token>` at
// `_mitome.<domain>`, Mitome reads it with DNS, and the workspace's forms show
// "Published by <domain>". The record is read again at most once a day when a
// form is opened; if it's gone, the badge goes too.
import { resolveTxt } from 'node:dns/promises';
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { verifiedDomain } from '../db/schema.js';
import { fail } from '../lib/http.js';
import { log } from '../lib/log.js';

const RECHECK_MS = 24 * 60 * 60_000;
const DOMAIN = /^(?=.{4,253}$)(?!-)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/;

export const recordName = (domain: string) => `_mitome.${domain}`;
export const recordValue = (token: string) => `mitome-verify=${token}`;

/** "https://www.Acme.xyz/about" → "acme.xyz"; null if it isn't a domain. */
export function normalizeDomain(input: string): string | null {
  let d = input.trim().toLowerCase();
  d = d.replace(/^[a-z]+:\/\//, '').split(/[/?#]/)[0]!.replace(/:\d+$/, '').replace(/\.$/, '');
  if (d.startsWith('www.')) d = d.slice(4);
  return DOMAIN.test(d) ? d : null;
}

async function hasRecord(domain: string, token: string): Promise<boolean> {
  try {
    const records = await resolveTxt(recordName(domain));
    return records.some((chunks) => chunks.join('') === recordValue(token));
  } catch {
    return false; // NXDOMAIN, no TXT, timeout: not verified (yet)
  }
}

export async function domainOf(organizationId: string) {
  const [row] = await db.select().from(verifiedDomain).where(eq(verifiedDomain.organizationId, organizationId)).limit(1);
  return row ?? null;
}

export async function setDomain(organizationId: string, input: string) {
  const domain = normalizeDomain(input);
  if (!domain) return fail(422, 'Enter a domain like acme.xyz');
  const token = randomBytes(16).toString('hex');
  await db
    .insert(verifiedDomain)
    .values({ organizationId, domain, token })
    .onConflictDoUpdate({ target: verifiedDomain.organizationId, set: { domain, token, verifiedAt: null, checkedAt: null, updatedAt: new Date() } });
  return (await domainOf(organizationId))!;
}

export async function verifyDomain(organizationId: string) {
  const row = await domainOf(organizationId);
  if (!row) return fail(404, 'Add a domain first');
  const ok = await hasRecord(row.domain, row.token);
  const now = new Date();
  await db.update(verifiedDomain).set({ verifiedAt: ok ? (row.verifiedAt ?? now) : null, checkedAt: now }).where(eq(verifiedDomain.organizationId, organizationId));
  if (!ok) return fail(422, `We couldn’t find the record at ${recordName(row.domain)} yet. DNS changes can take a few minutes; try again shortly.`);
  return (await domainOf(organizationId))!;
}

export const removeDomain = (organizationId: string) => db.delete(verifiedDomain).where(eq(verifiedDomain.organizationId, organizationId));

/** The badge a form shows, if its workspace's domain is verified. Re-checks DNS in the background once a day. */
export async function ownerBadge(organizationId: string): Promise<{ domain: string; verifiedAt: string } | null> {
  const row = await domainOf(organizationId);
  if (!row?.verifiedAt) return null;
  if (!row.checkedAt || Date.now() - row.checkedAt.getTime() > RECHECK_MS) {
    void hasRecord(row.domain, row.token).then(async (ok) => {
      await db.update(verifiedDomain).set({ checkedAt: new Date(), ...(ok ? {} : { verifiedAt: null }) }).where(eq(verifiedDomain.organizationId, organizationId));
      if (!ok) log.info({ organizationId, domain: row.domain }, 'domain record gone; badge removed');
    });
  }
  return { domain: row.domain, verifiedAt: row.verifiedAt.toISOString() };
}
