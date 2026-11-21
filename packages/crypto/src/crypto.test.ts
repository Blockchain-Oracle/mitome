// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { randomBytes } from '@noble/hashes/utils.js';
import {
  PAD_TO,
  decodeAnswerPayload,
  encodeAnswerPayload,
  formatRecoveryKey,
  newAnswerKeyPair,
  newBoxKeyPair,
  newRecoveryKey,
  openAnswer,
  openVault,
  openWorkspaceSecret,
  parseRecoveryKey,
  recipientsOf,
  sealAnswer,
  sealVault,
  sealWorkspaceSecret,
  signDeletion,
  signRebuild,
  verifyAnswer,
  verifyDeletion,
  verifyRebuild,
  keyFingerprint,
  sealFile,
  openFile,
  FILE_PAD_TO,
} from './index.js';

const form = () => randomBytes(32);
const answers = { q1: 'Ada Lovelace', q2: ['rust', 'compact'], q3: 9, consent: true };

describe('answers', () => {
  it('any of the form’s answer keys opens a sealed answer, and only those', () => {
    const owner = newBoxKeyPair();
    const teammate = newBoxKeyPair();
    const outsider = newBoxKeyPair();
    const formAddress = form();
    const answerKey = newAnswerKeyPair();
    const { box } = sealAnswer(answers, { formAddress, answerKey, recipients: [owner.publicKey, teammate.publicKey] });
    for (const k of [owner, teammate]) {
      expect(openAnswer(box, { formAddress, answerPublicKey: answerKey.publicKey, secretKey: k.secretKey })).toEqual(answers);
    }
    expect(() => openAnswer(box, { formAddress, answerPublicKey: answerKey.publicKey, secretKey: outsider.secretKey })).toThrow();
    expect(recipientsOf(box)).toEqual([keyFingerprint(owner.publicKey), keyFingerprint(teammate.publicKey)]);
  });

  it('won’t open when moved to another form or another receipt, or when altered', () => {
    const owner = newBoxKeyPair();
    const formAddress = form();
    const answerKey = newAnswerKeyPair();
    const { box } = sealAnswer(answers, { formAddress, answerKey, recipients: [owner.publicKey] });
    const read = (b: Uint8Array, f = formAddress, k = answerKey.publicKey) => openAnswer(b, { formAddress: f, answerPublicKey: k, secretKey: owner.secretKey });
    expect(() => read(box, form())).toThrow();
    expect(() => read(box, formAddress, newAnswerKeyPair().publicKey)).toThrow();
    const altered = box.slice();
    altered[altered.length - 1]! ^= 1;
    expect(() => read(altered)).toThrow();
  });

  it('the answer key’s signature proves a stored box is the one that was sent', () => {
    const owner = newBoxKeyPair();
    const formAddress = form();
    const answerKey = newAnswerKeyPair();
    const { box, signature } = sealAnswer(answers, { formAddress, answerKey, recipients: [owner.publicKey] });
    expect(verifyAnswer({ formAddress, answerPublicKey: answerKey.publicKey, box, signature })).toBe(true);
    const swapped = sealAnswer({ q1: 'forged' }, { formAddress, answerKey: newAnswerKeyPair(), recipients: [owner.publicKey] });
    expect(verifyAnswer({ formAddress, answerPublicKey: answerKey.publicKey, box: swapped.box, signature })).toBe(false);
    expect(verifyAnswer({ formAddress: form(), answerPublicKey: answerKey.publicKey, box, signature })).toBe(false);
  });

  it('seals a file to the same keys and binds it to the same answer', () => {
    const owner = newBoxKeyPair();
    const formAddress = form();
    const answerKey = newAnswerKeyPair();
    const bytes = randomBytes(10_000);
    const box = sealFile({ name: 'cv.pdf', type: 'application/pdf', bytes }, { formAddress, answerKey, recipients: [owner.publicKey] });
    expect(box.length % FILE_PAD_TO).toBeGreaterThan(0); // header + wraps + tag on top of the padded body
    const opened = openFile(box, { formAddress, answerPublicKey: answerKey.publicKey, secretKey: owner.secretKey });
    expect(opened.name).toBe('cv.pdf');
    expect(opened.bytes).toEqual(bytes);
    expect(() => openFile(box, { formAddress, answerPublicKey: newAnswerKeyPair().publicKey, secretKey: owner.secretKey })).toThrow();
    // A file box can't be passed off as an answer box.
    expect(() => openAnswer(box, { formAddress, answerPublicKey: answerKey.publicKey, secretKey: owner.secretKey })).toThrow();
  });

  it('pads answers so the stored size hides their length', () => {
    expect(encodeAnswerPayload({ a: 'x' }).length).toBe(PAD_TO);
    expect(encodeAnswerPayload({ a: 'x'.repeat(100) }).length).toBe(PAD_TO);
    expect(encodeAnswerPayload({ a: 'x'.repeat(300) }).length).toBe(2 * PAD_TO);
    expect(decodeAnswerPayload(encodeAnswerPayload(answers))).toEqual(answers);
  });

  it('a deletion request is accepted only with the answer key and only for a few minutes', () => {
    const formAddress = form();
    const answerKey = newAnswerKeyPair();
    const at = 1_800_000_000;
    const signature = signDeletion({ formAddress, answerKey, at });
    expect(verifyDeletion({ formAddress, answerPublicKey: answerKey.publicKey, at, signature, now: at + 60 })).toBe(true);
    expect(verifyDeletion({ formAddress, answerPublicKey: answerKey.publicKey, at, signature, now: at + 3600 })).toBe(false);
    expect(verifyDeletion({ formAddress, answerPublicKey: newAnswerKeyPair().publicKey, at, signature, now: at })).toBe(false);
    expect(verifyDeletion({ formAddress, answerPublicKey: answerKey.publicKey, at: at + 1, signature, now: at })).toBe(false);
  });
});

describe('recovery key and vault', () => {
  it('formats as 14 groups of 4 and reads back however it is typed', () => {
    const key = newRecoveryKey();
    const text = formatRecoveryKey(key);
    expect(text).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){13}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(parseRecoveryKey(text)).toEqual(key);
    expect(parseRecoveryKey(text.toLowerCase().replace(/-/g, ' '))).toEqual(key);
  });

  it('catches a typo', () => {
    const text = formatRecoveryKey(newRecoveryKey());
    const i = 7;
    const typo = text.slice(0, i) + (text[i] === 'A' ? 'B' : 'A') + text.slice(i + 1);
    expect(() => parseRecoveryKey(typo)).toThrow(/typo/);
  });

  it('opens only with the right recovery key and for the right person', () => {
    const contents = { boxSecretKey: newBoxKeyPair().secretKey, signingKey: 1234567890123456789012345678901234567890n };
    const recovery = newRecoveryKey();
    const sealed = sealVault(contents, recovery, 'user_1');
    expect(openVault(sealed, recovery, 'user_1')).toEqual(contents);
    expect(() => openVault(sealed, newRecoveryKey(), 'user_1')).toThrow(/does not open/);
    expect(() => openVault(sealed, recovery, 'user_2')).toThrow(/does not open/);
  });

  it('shares a workspace secret with members only', () => {
    const [a, b, c] = [newBoxKeyPair(), newBoxKeyPair(), newBoxKeyPair()];
    const secret = randomBytes(32);
    const box = sealWorkspaceSecret(secret, [a.publicKey, b.publicKey], 'ws_1');
    expect(openWorkspaceSecret(box, b.secretKey, 'ws_1')).toEqual(secret);
    expect(() => openWorkspaceSecret(box, c.secretKey, 'ws_1')).toThrow();
    expect(() => openWorkspaceSecret(box, a.secretKey, 'ws_2')).toThrow();
  });
});

describe('rebuilt proofs', () => {
  it('only the answer key can replace a stale proof, for that receipt and that transaction', () => {
    const formAddress = new Uint8Array(32).fill(7);
    const answerKey = newAnswerKeyPair();
    const tx = new Uint8Array([1, 2, 3]);
    const signature = signRebuild({ formAddress, answerKey, receiptId: 'sub_a', tx });
    expect(verifyRebuild({ formAddress, answerPublicKey: answerKey.publicKey, receiptId: 'sub_a', tx, signature })).toBe(true);
    expect(verifyRebuild({ formAddress, answerPublicKey: answerKey.publicKey, receiptId: 'sub_b', tx, signature })).toBe(false);
    expect(verifyRebuild({ formAddress, answerPublicKey: answerKey.publicKey, receiptId: 'sub_a', tx: new Uint8Array([1, 2, 4]), signature })).toBe(false);
    expect(verifyRebuild({ formAddress, answerPublicKey: newAnswerKeyPair().publicKey, receiptId: 'sub_a', tx, signature })).toBe(false);
  });
});
