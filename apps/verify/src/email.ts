// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Email through Resend's HTTP API; in development without a key, the code is logged.
import { env, isProduction } from './env.js';
import { log } from './log.js';
import { writeDevMail } from '@mitome/db/dev-mail';

export async function sendCode(to: string, code: string, formTitle: string) {
  const text = `Your Mitome code for "${formTitle}" is ${code}.\n\nIt expires in 10 minutes. If you didn't ask for it, ignore this email.`;
  if (!env.RESEND_API_KEY) {
    if (isProduction) throw new Error('RESEND_API_KEY is not set');
    log.info({ to }, `email code (not sent in development): ${code}`);
    await writeDevMail(to, `${code} is your Mitome code`, text);
    return;
  }
  const html = `<!doctype html><html><body style="margin:0;padding:32px 16px;background:#fafafa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#171717">
<table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#fff;border:1px solid #ebebeb;border-radius:12px"><tr><td style="padding:32px">
<p style="margin:0 0 16px;font-size:15px;font-weight:600">Mitome</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.5">Your code for this form:</p>
<p style="margin:0 0 24px;font:600 28px/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:6px">${code}</p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#666">It expires in 10 minutes. The form's owner learns only that your email passed their check, never the address itself.</p>
</td></tr></table></body></html>`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_FROM, to, subject: `${code} is your Mitome code`, text, html }),
  });
  if (!res.ok) throw new Error(`Resend refused the email: ${res.status}`);
}
