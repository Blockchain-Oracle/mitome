// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Readable random ids: a short type prefix and 16 lowercase base32 characters
// (80 random bits), e.g. frm_k3m9x2qa7bcd4e5f. Slugs are 8 characters.
const ALPHABET = 'abcdefghjkmnpqrstvwxyz0123456789';

function randomText(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = '';
  for (const b of bytes) out += ALPHABET[b & 31];
  return out;
}

export const newId = (prefix: 'frm' | 'ver' | 'job' | 'act' | 'sub' | 'whk' | 'dlv' | 'fil' | 'lst' | 'clm' | 'ann' | 'dor' | 'psh') => `${prefix}_${randomText(16)}`;
export const newSlug = () => randomText(8);
/** A door link's secret (160 random bits); only its hash is stored. */
export const newDoorToken = () => randomText(32);
