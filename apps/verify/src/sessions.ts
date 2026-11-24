// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// A verification session: one person working through one form's checks. The
// session id is a random bearer token held by their page; it is bound to their
// subject key, so the pass it ends in only works with their secret.
import { and, eq, lt, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { form, formSlugAlias, formVersion, verificationSession } from '@mitome/db';
import { checksOf, type Check, type CheckKind, type FormDocument } from '@mitome/form-schema';
import { db } from './db.js';

const SESSION_TTL_MS = 60 * 60_000;
const ID_ALPHABET = 'abcdefghjkmnpqrstvwxyz0123456789';

export const fail = (status: 400 | 403 | 404 | 409 | 410 | 422 | 429 | 503, message: string): never => {
  throw new HTTPException(status, { message });
};

const newSessionId = () => `ver_${Array.from(crypto.getRandomValues(new Uint8Array(26)), (b) => ID_ALPHABET[b & 31]).join('')}`;

export interface FormForChecks {
  id: string;
  slug: string;
  title: string;
  contractAddress: string;
  rulesHash: string;
  document: FormDocument;
  checks: Check[];
}

/** A form's id from its link, or from a link it had before (a custom link keeps the old one working). */
async function formIdForSlug(slug: string): Promise<string | undefined> {
  const [current] = await db.select({ id: form.id }).from(form).where(eq(form.slug, slug)).limit(1);
  if (current) return current.id;
  const [alias] = await db.select({ id: formSlugAlias.formId }).from(formSlugAlias).where(eq(formSlugAlias.slug, slug)).limit(1);
  return alias?.id;
}

export async function publishedForm(by: { slug?: string; id?: string }): Promise<FormForChecks> {
  const id = by.id ?? (await formIdForSlug(by.slug!));
  if (!id) return fail(404, 'This form does not exist');
  const [row] = await db
    .select({ f: form, document: formVersion.document })
    .from(form)
    .innerJoin(formVersion, and(eq(formVersion.formId, form.id), eq(formVersion.version, form.publishedVersion)))
    .where(eq(form.id, id))
    .limit(1);
  if (!row || !row.f.contractAddress || !row.f.rulesHash || row.f.archivedAt || row.f.deletedAt) return fail(404, 'This form does not exist');
  if (row.f.status !== 'live') return fail(410, 'This form is not accepting answers');
  return {
    id: row.f.id,
    slug: row.f.slug,
    title: row.f.title,
    contractAddress: row.f.contractAddress,
    rulesHash: row.f.rulesHash,
    document: row.document,
    checks: checksOf(row.document),
  };
}

export async function createSession(slug: string, subject: string) {
  const f = await publishedForm({ slug });
  if (f.checks.length === 0) return fail(422, 'This form has no checks');
  const id = newSessionId();
  await db.insert(verificationSession).values({ id, formId: f.id, subject, expiresAt: new Date(Date.now() + SESSION_TTL_MS) });
  return { id, form: f };
}

export type Session = typeof verificationSession.$inferSelect;

export async function loadSession(id: string): Promise<{ session: Session; form: FormForChecks }> {
  const [session] = await db.select().from(verificationSession).where(eq(verificationSession.id, id)).limit(1);
  if (!session || session.expiresAt < new Date()) return fail(404, 'This check has expired. Start again.');
  return { session, form: await publishedForm({ id: session.formId }) };
}

/** The checks this form asks for that the session hasn't passed yet. */
export const remaining = (session: Session, f: FormForChecks): CheckKind[] =>
  f.checks.map((c) => c.kind).filter((k) => !session.passed.includes(k));

export async function markPassed(id: string, kinds: CheckKind[], seed?: { kind: string; value: string }) {
  await db
    .update(verificationSession)
    .set({
      passed: sql`(select coalesce(jsonb_agg(distinct k), '[]'::jsonb) from jsonb_array_elements_text(${verificationSession.passed} || ${JSON.stringify(kinds)}::jsonb) as k)`,
      ...(seed ? { seeds: sql`${verificationSession.seeds} || ${JSON.stringify({ [seed.kind]: seed.value })}::jsonb` } : {}),
    })
    .where(eq(verificationSession.id, id));
}

export async function setPending(id: string, key: string, value: unknown) {
  await db
    .update(verificationSession)
    .set({ pending: sql`${verificationSession.pending} || ${JSON.stringify({ [key]: value })}::jsonb` })
    .where(eq(verificationSession.id, id));
}

export async function clearPending(id: string, key: string) {
  await db
    .update(verificationSession)
    .set({ pending: sql`${verificationSession.pending} - ${key}` })
    .where(eq(verificationSession.id, id));
}

export const pruneSessions = () => db.delete(verificationSession).where(lt(verificationSession.expiresAt, new Date()));
