// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Reminders without an email address: a person turns them on from their receipt, and their browser gets a push
// a day before the event, again an hour before, and when the draw is done. The subscription belongs to the
// receipt; Mitome never learns who it is, and the push service sees only the message's destination, not the form.
// The server's VAPID key pair is made on first use and kept in the database, so nothing needs configuring.
import webpush from 'web-push';
import { and, eq, isNotNull } from 'drizzle-orm';
import type { FormDocument } from '@mitome/form-schema';
import { db } from '../db/client.js';
import { form, formDraw, formVersion, pushSubscription, serverKey, submission } from '../db/schema.js';
import { env } from '../env.js';
import { fail } from '../lib/http.js';
import { newId } from '../lib/ids.js';
import { log } from '../lib/log.js';

const APP = env.APP_ORIGINS[0]!;
const HOUR = 60 * 60_000;
/** Subscriptions per receipt (a phone and a laptop, say). */
const PER_RECEIPT = 5;

let vapid: Promise<{ publicKey: string; privateKey: string }> | null = null;

/** The server's VAPID keys: made once, then read back. */
export function vapidKeys() {
  vapid ??= (async () => {
    const [row] = await db.select({ value: serverKey.value }).from(serverKey).where(eq(serverKey.name, 'vapid')).limit(1);
    if (row?.value.publicKey && row.value.privateKey) return { publicKey: row.value.publicKey, privateKey: row.value.privateKey };
    const made = webpush.generateVAPIDKeys();
    await db.insert(serverKey).values({ name: 'vapid', value: { publicKey: made.publicKey, privateKey: made.privateKey } }).onConflictDoNothing();
    // Another instance may have won the race: use what's stored.
    const [kept] = await db.select({ value: serverKey.value }).from(serverKey).where(eq(serverKey.name, 'vapid')).limit(1);
    return { publicKey: kept!.value.publicKey!, privateKey: kept!.value.privateKey! };
  })();
  vapid.catch(() => (vapid = null));
  return vapid;
}

export interface PushSubscriptionJson {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export async function subscribe(receiptId: string, sub: PushSubscriptionJson) {
  if (!/^https:\/\//.test(sub.endpoint)) fail(422, 'Not a push subscription');
  const [s] = await db.select({ id: submission.id, status: submission.status }).from(submission).where(eq(submission.id, receiptId)).limit(1);
  if (!s) fail(404, 'No such receipt');
  const existing = await db.select({ id: pushSubscription.id }).from(pushSubscription).where(eq(pushSubscription.submissionId, receiptId));
  if (existing.length >= PER_RECEIPT) fail(409, `Reminders are on for ${PER_RECEIPT} devices already`);
  await db
    .insert(pushSubscription)
    .values({ id: newId('psh'), submissionId: receiptId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth })
    .onConflictDoUpdate({ target: [pushSubscription.submissionId, pushSubscription.endpoint], set: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
}

/** Reminders off for one receipt in this browser (others it has on stay on). */
export async function unsubscribe(receiptId: string, endpoint: string) {
  await db.delete(pushSubscription).where(and(eq(pushSubscription.submissionId, receiptId), eq(pushSubscription.endpoint, endpoint)));
}

type Message = { title: string; body: string; url: string; tag: string };

/** "Sat 12 Dec, 19:00 WAT" in the event's zone. */
const when = (startsAt: number, timeZone?: string) => {
  try {
    return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: timeZone ?? 'UTC', timeZoneName: 'short' })
      .format(new Date(startsAt * 1000))
      .replace(/ at /, ', ');
  } catch {
    return new Date(startsAt * 1000).toUTCString();
  }
};

async function send(sub: typeof pushSubscription.$inferSelect, message: Message): Promise<'sent' | 'gone' | 'failed'> {
  const keys = await vapidKeys();
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(message), {
      vapidDetails: { subject: APP.startsWith('https://') ? APP : 'mailto:hello@mitome.site', publicKey: keys.publicKey, privateKey: keys.privateKey },
      TTL: 6 * 60 * 60,
      urgency: 'normal',
    });
    return 'sent';
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return 'gone'; // Unsubscribed in the browser, or expired.
    log.warn({ err: err instanceof Error ? err.message : err, status }, 'push failed');
    return 'failed';
  }
}

/** Every few minutes: the day-before and hour-before reminders, and "the draw is done", each once. */
export async function runReminders(now = Date.now()) {
  const rows = await db
    .select({ p: pushSubscription, doc: formVersion.document, title: form.title, drawnAt: formDraw.recordedAt, winners: formDraw.winners, nullifier: submission.nullifier })
    .from(pushSubscription)
    .innerJoin(submission, eq(submission.id, pushSubscription.submissionId))
    .innerJoin(form, eq(form.id, submission.formId))
    .innerJoin(formVersion, and(eq(formVersion.formId, form.id), eq(formVersion.version, form.publishedVersion)))
    .leftJoin(formDraw, and(eq(formDraw.formId, form.id), isNotNull(formDraw.recordedAt)));
  for (const { p, doc, title, drawnAt, winners, nullifier } of rows) {
    const d = doc as FormDocument;
    const url = `${APP}/r/${p.submissionId}`;
    const due: { flag: 'remindedDay' | 'remindedHour' | 'toldDraw'; message: Message }[] = [];
    // On a draw form, only the winners are going: nobody else is reminded of the event.
    const going = !d.settings.draw || Boolean(drawnAt && winners?.includes(nullifier));
    const ev = d.settings.event;
    if (ev && going) {
      const left = ev.startsAt * 1000 - now;
      const where = ev.place ? ` at ${ev.place}` : '';
      if (!p.remindedHour && left > 0 && left <= 65 * 60_000)
        due.push({ flag: 'remindedHour', message: { title: `${title} starts in an hour`, body: `${when(ev.startsAt, ev.timeZone)}${where}. ${d.settings.tickets ? 'Your ticket is on your receipt.' : ''}`.trim(), url, tag: `hour-${p.submissionId}` } });
      else if (!p.remindedDay && left > HOUR && left <= 24 * HOUR)
        due.push({ flag: 'remindedDay', message: { title: `Tomorrow: ${title}`, body: `${when(ev.startsAt, ev.timeZone)}${where}.`, url, tag: `day-${p.submissionId}` } });
    }
    if (d.settings.draw && drawnAt && !p.toldDraw)
      due.push({ flag: 'toldDraw', message: { title: `The draw for ${title} is done`, body: 'Open your receipt to see if you got a spot.', url, tag: `draw-${p.submissionId}` } });
    for (const { flag, message } of due) {
      const result = await send(p, message);
      if (result === 'gone') {
        // The browser dropped it: every receipt it had reminders on for.
        await db.delete(pushSubscription).where(eq(pushSubscription.endpoint, p.endpoint));
        break;
      }
      // A reminder that failed is not retried: a late "starts in an hour" is worse than none.
      await db.update(pushSubscription).set({ [flag]: true }).where(eq(pushSubscription.id, p.id));
    }
  }
}

/** A test push to one subscription, right after turning reminders on. */
export async function sendHello(receiptId: string, endpoint: string) {
  const [p] = await db.select().from(pushSubscription).where(and(eq(pushSubscription.submissionId, receiptId), eq(pushSubscription.endpoint, endpoint))).limit(1);
  if (!p) return;
  await send(p, { title: 'Reminders are on', body: 'Mitome will remind you here before the event, and tell you when a draw is done.', url: `${APP}/r/${receiptId}`, tag: `hello-${receiptId}` });
}

export function startReminders() {
  setInterval(() => void runReminders().catch((err: unknown) => log.error({ err }, 'reminders failed')), 5 * 60_000).unref();
}
