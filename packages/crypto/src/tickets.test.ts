// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { decodeTicketCode, encodeTicketCode, newAnswerKeyPair, signTicket, verifyTicket, TICKET_WINDOW_SECONDS } from './index.js';

const formAddress = new Uint8Array(32).fill(7);
const nullifier = new Uint8Array(32).fill(3);

describe('tickets', () => {
  const answerKey = newAnswerKeyPair();
  const at = 1_800_000_000;
  const code = signTicket({ formAddress, answerKey, nullifier, at });

  it('a fresh code from the entry’s key is valid', () => {
    expect(verifyTicket({ formAddress, answerPublicKey: answerKey.publicKey, code, now: at + 30 })).toBe('valid');
  });

  it('an old picture of the code has expired', () => {
    expect(verifyTicket({ formAddress, answerPublicKey: answerKey.publicKey, code, now: at + TICKET_WINDOW_SECONDS + 1 })).toBe('expired');
  });

  it('another key, another form or a changed time is not the holder’s', () => {
    expect(verifyTicket({ formAddress, answerPublicKey: newAnswerKeyPair().publicKey, code, now: at })).toBe('bad-signature');
    expect(verifyTicket({ formAddress: new Uint8Array(32).fill(8), answerPublicKey: answerKey.publicKey, code, now: at })).toBe('bad-signature');
    expect(verifyTicket({ formAddress, answerPublicKey: answerKey.publicKey, code: { ...code, at: at + 60 }, now: at + 60 })).toBe('bad-signature');
  });

  it('round-trips through the QR text, and rejects anything else', () => {
    const back = decodeTicketCode(encodeTicketCode(code))!;
    expect(verifyTicket({ formAddress, answerPublicKey: answerKey.publicKey, code: back, now: at })).toBe('valid');
    expect(decodeTicketCode('https://example.com')).toBeNull();
    expect(decodeTicketCode('a.b.c')).toBeNull();
  });
});
