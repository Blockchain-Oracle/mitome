// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The daily email to a form's team: what happened on their forms since the last one (new answers, claims,
// check-ins, draws), only on days something did. Counts only: answers stay sealed and never go in an email.
// On by default; Settings turns it off, and so does the one-click link in every email.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { and, count, eq, gte, inArray, isNull, notLike, or } from 'drizzle-orm';
import { db } from '../db/client.js';
import { checkIn, claim, form, formDraw, member, organization, submission, user, userSetting } from '../db/schema.js';
import { env } from '../env.js';
import { sendEmail, type Email } from '../lib/email.js';
import { log } from '../lib/log.js';

/** The hour (UTC) digests go out: 09:00 in Lagos, 08:00 in London, early evening in Tokyo. */
export const DIGEST_HOUR_UTC = 8;
const DAY = 24 * 60 * 60_000;
const APP = env.APP_ORIGINS[0]!;
const API = new URL(env.BETTER_AUTH_URL).origin;
const SECRET = env.BETTER_AUTH_SECRET ?? 'mitome-development-only-secret';

// --- One-click unsubscribe -------------------------------------------------------------

const mac = (userId: string) => createHmac('sha256', SECRET).update(`digest-off:${userId}`).digest('base64url');
export const unsubscribeUrl = (userId: string) => `${API}/api/public/digest/off?u=${encodeURIComponent(userId)}&t=${mac(userId)}`;
export function unsubscribeTokenOk(userId: string, token: string) {
  const want = Buffer.from(mac(userId));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}

export async function setDigest(userId: string, on: boolean) {
  await db
    .insert(userSetting)
    .values({ userId, digest: on })
    .onConflictDoUpdate({ target: userSetting.userId, set: { digest: on, updatedAt: new Date() } });
}

export async function digestSetting(userId: string) {
  const [row] = await db.select({ digest: userSetting.digest }).from(userSetting).where(eq(userSetting.userId, userId)).limit(1);
  return { digest: row?.digest ?? true };
}

// --- What happened ---------------------------------------------------------------------

type FormNews = { title: string; answers: number; claims: number; checkIns: number; drawn: boolean };

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

/** Each workspace's forms with something new since `since`, and its open claims. */
async function newsFor(userId: string, since: Date) {
  const spaces = await db
    .select({ id: organization.id, name: organization.name })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId));
  const out: { workspace: string; forms: FormNews[]; openClaims: number }[] = [];
  for (const ws of spaces) {
    const forms = await db.select({ id: form.id, title: form.title }).from(form).where(and(eq(form.organizationId, ws.id), isNull(form.deletedAt)));
    if (forms.length === 0) continue;
    const ids = forms.map((f) => f.id);
    const tally = async (rows: Promise<{ id: string; n: number }[]>) => new Map((await rows).map((r) => [r.id, Number(r.n)]));
    const [answers, claims, doors, draws, [open]] = await Promise.all([
      tally(
        db
          .select({ id: submission.formId, n: count() })
          .from(submission)
          .where(and(inArray(submission.formId, ids), eq(submission.status, 'recorded'), gte(submission.recordedAt, since)))
          .groupBy(submission.formId),
      ),
      tally(db.select({ id: claim.formId, n: count() }).from(claim).where(and(inArray(claim.formId, ids), gte(claim.createdAt, since))).groupBy(claim.formId)),
      tally(db.select({ id: checkIn.formId, n: count() }).from(checkIn).where(and(inArray(checkIn.formId, ids), gte(checkIn.checkedInAt, since))).groupBy(checkIn.formId)),
      db.select({ id: formDraw.formId }).from(formDraw).where(and(inArray(formDraw.formId, ids), gte(formDraw.recordedAt, since))),
      db.select({ n: count() }).from(claim).where(and(inArray(claim.formId, ids), isNull(claim.handledAt))),
    ]);
    const drawn = new Set(draws.map((d) => d.id));
    const news = forms
      .map((f) => ({ title: f.title, answers: answers.get(f.id) ?? 0, claims: claims.get(f.id) ?? 0, checkIns: doors.get(f.id) ?? 0, drawn: drawn.has(f.id) }))
      .filter((f) => f.answers || f.claims || f.checkIns || f.drawn)
      .sort((a, b) => b.answers - a.answers);
    if (news.length) out.push({ workspace: ws.name, forms: news, openClaims: Number(open?.n ?? 0) });
  }
  return out;
}

const formLine = (f: FormNews) =>
  [
    f.answers && plural(f.answers, 'new answer'),
    f.drawn && 'winners drawn on Midnight',
    f.claims && plural(f.claims, 'new claim'),
    f.checkIns && `${plural(f.checkIns, 'ticket')} checked in`,
  ]
    .filter(Boolean)
    .join(', ');

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The email, or null when nothing happened (unless `always`, for "send me one now"). */
async function digestEmail(person: { id: string; email: string }, since: Date, always = false): Promise<Email | null> {
  const news = await newsFor(person.id, since);
  if (news.length === 0 && !always) return null;
  const answers = news.reduce((n, w) => n + w.forms.reduce((m, f) => m + f.answers, 0), 0);
  const subject = news.length === 0 ? 'Nothing new on your forms yesterday' : answers ? `Your forms yesterday: ${plural(answers, 'new answer')}` : 'What happened on your forms yesterday';
  const off = unsubscribeUrl(person.id);
  const textBlocks = news.length
    ? news.map((w) => [news.length > 1 ? w.workspace : '', ...w.forms.map((f) => `${f.title}: ${formLine(f)}`), w.openClaims ? `${plural(w.openClaims, 'claim')} waiting in your inbox` : ''].filter(Boolean).join('\n'))
    : ['No new answers, claims or check-ins in the last day.'];
  const text = [...textBlocks, '', `Open Mitome: ${APP}/home`, '', 'Answers stay sealed: this email only counts them.', `Turn these emails off: ${off}`].join('\n');
  const htmlBlocks = news.length
    ? news
        .map(
          (w) => `${news.length > 1 ? `<p style="margin:16px 0 6px;font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:#888">${esc(w.workspace)}</p>` : ''}
<table role="presentation" width="100%" style="border-collapse:collapse">${w.forms
            .map((f) => `<tr><td style="padding:10px 0;border-top:1px solid #f0f0f0;font-size:14px"><strong style="font-weight:600">${esc(f.title)}</strong><br><span style="color:#555">${esc(formLine(f))}</span></td></tr>`)
            .join('')}</table>${w.openClaims ? `<p style="margin:12px 0 0;font-size:14px">${esc(plural(w.openClaims, 'claim'))} waiting in your <a href="${APP}/claims" style="color:#171717">inbox</a></p>` : ''}`,
        )
        .join('')
    : '<p style="margin:0;font-size:14px;color:#555">No new answers, claims or check-ins in the last day.</p>';
  const html = `<!doctype html><html><body style="margin:0;padding:32px 16px;background:#fafafa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#171717">
<table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #ebebeb;border-radius:12px"><tr><td style="padding:32px">
<p style="margin:0 0 20px;font-size:15px;font-weight:600">Mitome</p>
${htmlBlocks}
<p style="margin:24px 0 0"><a href="${APP}/home" style="display:inline-block;background:#171717;color:#fff;text-decoration:none;padding:10px 16px;border-radius:6px;font-size:14px;font-weight:500">Open Mitome</a></p>
<p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:#888">Answers stay sealed: this email only counts them. <a href="${esc(off)}" style="color:#888">Turn these emails off</a>.</p>
</td></tr></table></body></html>`;
  return { to: person.email, subject, text, html, headers: { 'List-Unsubscribe': `<${off}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } };
}

// --- Sending ----------------------------------------------------------------------------

/** People who can get a digest: a real address (not a guest's), and not turned off. */
async function recipients() {
  return db
    .select({ id: user.id, email: user.email, last: userSetting.lastDigestAt })
    .from(user)
    .leftJoin(userSetting, eq(userSetting.userId, user.id))
    .where(and(notLike(user.email, '%.invalid'), or(isNull(userSetting.userId), eq(userSetting.digest, true))));
}

/** Once an hour; at DIGEST_HOUR_UTC, each person gets the last day's news (once, even across restarts). */
export async function runDigests(now = new Date()) {
  if (now.getUTCHours() !== DIGEST_HOUR_UTC) return;
  const people = await recipients();
  for (const p of people) {
    if (p.last && now.getTime() - p.last.getTime() < 20 * 60 * 60_000) continue;
    try {
      // Since the last one (a missed day is caught up, up to two), else the last day.
      const since = p.last && now.getTime() - p.last.getTime() < 2 * DAY ? p.last : new Date(now.getTime() - DAY);
      const email = await digestEmail(p, since);
      if (email) await sendEmail(email);
      await db
        .insert(userSetting)
        .values({ userId: p.id, lastDigestAt: now })
        .onConflictDoUpdate({ target: userSetting.userId, set: { lastDigestAt: now, updatedAt: now } });
    } catch (err) {
      log.error({ err, userId: p.id }, 'digest failed');
    }
  }
}

/** "Send me one now" from Settings: the last day, even if nothing happened. */
export async function sendDigestNow(person: { id: string; email: string }) {
  if (person.email.endsWith('.invalid')) throw new Error('Add an email address first: a guest workspace has none');
  const email = await digestEmail(person, new Date(Date.now() - DAY), true);
  await sendEmail(email!);
}

export function startDigests() {
  setInterval(() => void runDigests().catch((err: unknown) => log.error({ err }, 'digests failed')), 60 * 60_000).unref();
}
