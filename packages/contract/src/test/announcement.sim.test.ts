// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Announcements: signed with the workspace owner key, checked against the key a
// form's contract holds. No chain needed, so it runs with the sim tests.
import { describe, expect, it } from 'vitest';
import { announcementDigest, announcementIsValid, newSigningKey, signAnnouncement, verifyingKeyOf } from '../signing.js';

const form = new Uint8Array(32).fill(7);
const other = new Uint8Array(32).fill(8);
const at = Date.UTC(2026, 10, 24, 9, 30);

describe('announcements', () => {
  const sk = newSigningKey();
  const pk = verifyingKeyOf(sk);
  const body = 'Tickets go out by email on Friday.';
  const sig = signAnnouncement(sk, form, announcementDigest(form, at, body));

  it('verifies with the form owner key', () => {
    expect(announcementIsValid(sig, pk, form, announcementDigest(form, at, body))).toBe(true);
  });

  it('fails for edited text, another time, another form or another key', () => {
    expect(announcementIsValid(sig, pk, form, announcementDigest(form, at, `${body}!`))).toBe(false);
    expect(announcementIsValid(sig, pk, form, announcementDigest(form, at + 1, body))).toBe(false);
    expect(announcementIsValid(sig, pk, other, announcementDigest(other, at, body))).toBe(false);
    expect(announcementIsValid(sig, verifyingKeyOf(newSigningKey()), form, announcementDigest(form, at, body))).toBe(false);
  });
});
