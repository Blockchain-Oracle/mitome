// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The holder's side of a ticket: a QR code that re-signs itself every few
// seconds with the entry's one-time answer key (kept only in this browser), so
// a screenshot of it stops working minutes later. Also: moving the ticket to
// another device, and adding the event to a calendar.
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { fieldBytes } from '@mitome/contract/draw';
import { answerPublicKeyOf, equalBytes, encodeTicketCode, fromBase64Url, fromHex, signTicket, toBase64Url, TICKET_REFRESH_SECONDS } from '@mitome/crypto';
import { rememberAnswer, type SentAnswer } from '@/features/respond/local-store';

/** The ticket's QR link: a phone camera opens /t/<slug>, which explains what it is; the code rides in the fragment. */
export const ticketLink = (slug: string, code: string) => `${location.origin}/t/${slug}#${code}`;

const qrSvg = (text: string) => QRCode.toString(text, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#ffffff' } });

/** A live ticket QR (SVG markup) and when it was last signed, re-signed every TICKET_REFRESH_SECONDS while shown. */
export function useTicketQr(mine: SentAnswer | undefined, slug: string, contractAddress: string, active: boolean) {
  const [state, setState] = useState<{ svg: string; signedAt: number } | null>(null);
  useEffect(() => {
    if (!mine || !active) return;
    let cancelled = false;
    const sign = async () => {
      const at = Math.floor(Date.now() / 1000);
      const code = signTicket({
        formAddress: fromHex(contractAddress),
        answerKey: { secretKey: mine.answerSecretKey, publicKey: mine.answerPublicKey },
        nullifier: fieldBytes(BigInt(mine.nullifier)),
        at,
      });
      const svg = await qrSvg(ticketLink(slug, encodeTicketCode(code)));
      if (!cancelled) setState({ svg, signedAt: Date.now() });
    };
    void sign();
    const timer = setInterval(() => void sign(), TICKET_REFRESH_SECONDS * 1000);
    // A phone woken from sleep shows a fresh code straight away.
    const onVisible = () => document.visibilityState === 'visible' && void sign();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [mine, slug, contractAddress, active]);
  return state;
}

// --- Moving a ticket to another device ------------------------------------------

const MOVE_PREFIX = '#move=';

type Moved = { r: string; f: string; s: string; t: string; c: string; k: string; n: string; at: number };

/** A link that carries this entry's answer key to another device, in the fragment (never sent to a server). */
export function moveLink(mine: SentAnswer): string {
  const moved: Moved = {
    r: mine.receiptId,
    f: mine.formId,
    s: mine.formSlug,
    t: mine.formTitle,
    c: mine.contractAddress,
    k: toBase64Url(mine.answerSecretKey),
    n: mine.nullifier,
    at: mine.sentAt,
  };
  return `${location.origin}/r/${mine.receiptId}${MOVE_PREFIX}${toBase64Url(new TextEncoder().encode(JSON.stringify(moved)))}`;
}

/**
 * On a receipt opened from a move link: keeps the entry's key in this browser (if it really is this
 * receipt's key) and clears it from the address bar. Resolves to the stored answer, or undefined.
 */
export async function takeMovedTicket(receiptId: string, answerKeyOnChain?: string): Promise<SentAnswer | undefined> {
  if (!location.hash.startsWith(MOVE_PREFIX)) return undefined;
  const raw = location.hash.slice(MOVE_PREFIX.length);
  history.replaceState(history.state, '', location.pathname + location.search);
  try {
    const m = JSON.parse(new TextDecoder().decode(fromBase64Url(raw))) as Moved;
    if (m.r !== receiptId) return undefined;
    const secretKey = fromBase64Url(m.k);
    const publicKey = answerPublicKeyOf(secretKey);
    if (answerKeyOnChain && !equalBytes(publicKey, fromHex(answerKeyOnChain))) return undefined;
    const answer: SentAnswer = {
      receiptId: m.r,
      formId: m.f,
      formSlug: m.s,
      formTitle: m.t,
      contractAddress: m.c,
      answerSecretKey: secretKey,
      answerPublicKey: publicKey,
      nullifier: m.n,
      sentAt: m.at,
    };
    await rememberAnswer(answer);
    return answer;
  } catch {
    return undefined;
  }
}

export const moveQrSvg = (mine: SentAnswer) => qrSvg(moveLink(mine));
