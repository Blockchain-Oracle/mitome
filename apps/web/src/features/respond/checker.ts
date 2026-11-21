// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The respondent page's client for Mitome's checker (apps/verify). A session is
// one person working through one form's checks, bound to their subject key;
// it ends in a signed pass that only works with this browser's secret.
import type { Check, CheckKind } from '@mitome/form-schema';
import type { WirePass } from '@mitome/contract/wire';
import { CHECKER_URL } from '@/lib/api';

export type AccountProvider = 'github' | 'discord' | 'x';

export class CheckError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'CheckError';
  }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${CHECKER_URL}/v1${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new CheckError(0, "Can't reach the checker. Check your connection and try again.");
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new CheckError(res.status, String(json['error'] ?? 'Something went wrong. Try again.'));
  return json as T;
}

export interface SessionInfo {
  sessionId: string;
  required: CheckKind[];
  passed: CheckKind[];
  accountProviders: AccountProvider[];
}

export interface PassportRequest {
  domain: string;
  scope: string;
  validity: number;
  devMode: boolean;
  salted: boolean;
  checks: Check[];
}

export const checker = {
  start: (slug: string, subject: bigint) => call<SessionInfo>('POST', '/sessions', { slug, subject: subject.toString() }),
  status: (id: string) => call<{ required: CheckKind[]; passed: CheckKind[]; remaining: CheckKind[] }>('GET', `/sessions/${id}`),
  sendEmail: (id: string, email: string) => call<{ sent: true }>('POST', `/sessions/${id}/email`, { email }),
  confirmEmail: (id: string, code: string) => call<{ passed: true }>('POST', `/sessions/${id}/email/confirm`, { code }),
  passportRequest: (id: string) => call<PassportRequest>('GET', `/sessions/${id}/passport`),
  passportProofs: (id: string, proofs: unknown[], result: unknown) => call<{ passed: true }>('POST', `/sessions/${id}/passport`, { proofs, result }),
  walletChallenge: (id: string, address: string) => call<{ message: string }>('POST', `/sessions/${id}/wallet/challenge`, { address }),
  walletVerify: (id: string, message: string, signature: string) => call<{ passed: true }>('POST', `/sessions/${id}/wallet`, { message, signature }),
  accountStartUrl: (id: string, provider: AccountProvider) => `${CHECKER_URL}/v1/sessions/${id}/accounts/${provider}/start`,
  pass: (id: string) => call<{ pass: WirePass }>('POST', `/sessions/${id}/pass`),
};

/**
 * Opens the account sign-in in a popup and resolves with the checker's verdict,
 * posted back by the popup's last page.
 */
export function connectAccount(id: string, provider: AccountProvider): Promise<{ ok: boolean; message?: string }> {
  const width = 520;
  const height = 680;
  const left = window.screenX + Math.max(0, (window.outerWidth - width) / 2);
  const top = window.screenY + Math.max(0, (window.outerHeight - height) / 2);
  const popup = window.open(checker.accountStartUrl(id, provider), 'mitome-account', `popup,width=${width},height=${height},left=${left},top=${top}`);
  if (!popup) return Promise.resolve({ ok: false, message: 'Your browser blocked the sign-in window. Allow pop-ups for this page and try again.' });
  const checkerOrigin = new URL(CHECKER_URL).origin;
  return new Promise((resolve) => {
    const done = (r: { ok: boolean; message?: string }) => {
      window.removeEventListener('message', onMessage);
      clearInterval(closed);
      resolve(r);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== checkerOrigin) return;
      const d = e.data as { type?: string; kind?: string; ok?: boolean; message?: string; sessionId?: string | null };
      if (d?.type !== 'mitome:check' || d.kind !== 'account' || (d.sessionId && d.sessionId !== id)) return;
      done({ ok: !!d.ok, message: d.message });
    };
    window.addEventListener('message', onMessage);
    // A popup closed without finishing is a cancel, not an error.
    const closed = setInterval(() => popup.closed && done({ ok: false }), 500);
  });
}
