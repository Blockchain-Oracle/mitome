// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Email through Resend's HTTP API. Without RESEND_API_KEY in development, the
// message is written to the log instead (so sign-in links work locally).
import { env, isProduction } from '../env.js';
import { log } from './log.js';
import { writeDevMail } from '@mitome/db/dev-mail';

export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Extra headers, like List-Unsubscribe. */
  headers?: Record<string, string>;
}

export async function sendEmail(email: Email): Promise<void> {
  if (!env.RESEND_API_KEY) {
    if (isProduction) throw new Error('RESEND_API_KEY is not set');
    log.info({ to: email.to, subject: email.subject }, `email (not sent in development):\n${email.text}`);
    await writeDevMail(email.to, email.subject, email.text);
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: email.to, subject: email.subject, text: email.text, html: email.html, ...(email.headers && { headers: email.headers }) }),
  });
  if (!res.ok) throw new Error(`Resend refused the email: ${res.status} ${await res.text()}`);
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A plain, accessible email with one action. */
export function actionEmail(opts: { to: string; subject: string; intro: string; action: string; url: string; outro?: string }): Email {
  const text = [opts.intro, '', `${opts.action}: ${opts.url}`, '', opts.outro ?? ''].join('\n').trim();
  const html = `<!doctype html><html><body style="margin:0;padding:32px 16px;background:#fafafa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#171717">
<table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#fff;border:1px solid #ebebeb;border-radius:12px"><tr><td style="padding:32px">
<p style="margin:0 0 24px;font-size:15px;font-weight:600">Mitome</p>
<p style="margin:0 0 24px;font-size:15px;line-height:1.5">${escapeHtml(opts.intro)}</p>
<a href="${escapeHtml(opts.url)}" style="display:inline-block;background:#171717;color:#fff;text-decoration:none;padding:10px 16px;border-radius:6px;font-size:14px;font-weight:500">${escapeHtml(opts.action)}</a>
${opts.outro ? `<p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#666">${escapeHtml(opts.outro)}</p>` : ''}
</td></tr></table></body></html>`;
  return { to: opts.to, subject: opts.subject, text, html };
}
