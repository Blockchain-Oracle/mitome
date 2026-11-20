// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// "Email at a domain" and "on the owner's email list": a six-digit code sent
// to the address. For a list, whether the address is on it is only revealed
// after the code is confirmed, so nobody can probe the list.
import { randomInt } from 'node:crypto';
import { emailDomain, normalizeListEntry } from '@mitome/form-schema';
import { sendCode } from '../email.js';
import { onList } from '../lists.js';
import { secretDigest, seedFor } from '../seeds.js';
import { clearPending, fail, markPassed, setPending, type FormForChecks, type Session } from '../sessions.js';

const CODE_TTL_MS = 10 * 60_000;
const RESEND_AFTER_MS = 30_000;
const MAX_ATTEMPTS = 5;

type Pending = { email: string; digest: string; expiresAt: number; sentAt: number; attempts: number };

const emailCheck = (f: FormForChecks) => {
  const c = f.checks.find((x) => x.kind === 'email');
  return c?.kind === 'email' ? c : fail(422, 'This form has no email check');
};

export async function startEmail(session: Session, f: FormForChecks, rawEmail: string) {
  const check = emailCheck(f);
  const email = normalizeListEntry('email', rawEmail);
  if (!email) return fail(422, "That doesn't look like an email address");
  if (check.mode === 'domain') {
    const domains = (check.domains ?? []).map((d) => d.toLowerCase());
    if (!domains.includes(emailDomain(email))) return fail(422, `This form only accepts addresses at ${domains.join(', ')}`);
  }
  const previous = session.pending['email'] as Pending | undefined;
  if (previous && previous.email === email && Date.now() - previous.sentAt < RESEND_AFTER_MS) return fail(429, 'A code is on its way. You can ask again in a few seconds.');
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const pending: Pending = { email, digest: secretDigest(`${session.id}|${code}`), expiresAt: Date.now() + CODE_TTL_MS, sentAt: Date.now(), attempts: 0 };
  await setPending(session.id, 'email', pending);
  await sendCode(email, code, f.title);
}

export async function confirmEmail(session: Session, f: FormForChecks, code: string) {
  const check = emailCheck(f);
  const pending = session.pending['email'] as Pending | undefined;
  if (!pending || pending.expiresAt < Date.now()) return fail(410, 'That code has expired. Ask for a new one.');
  if (pending.attempts >= MAX_ATTEMPTS) return fail(429, 'Too many tries. Ask for a new code.');
  if (secretDigest(`${session.id}|${code.trim()}`) !== pending.digest) {
    await setPending(session.id, 'email', { ...pending, attempts: pending.attempts + 1 });
    return fail(422, "That code isn't right");
  }
  await clearPending(session.id, 'email');
  if (check.mode === 'list' && (!check.list || !(await onList(check.list.listId, 'email', pending.email)))) {
    return fail(403, "This email isn't on the list for this form");
  }
  await markPassed(session.id, ['email'], { kind: 'email', value: seedFor('email', pending.email, f.contractAddress) });
}
