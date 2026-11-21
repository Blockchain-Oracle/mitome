// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// A server that receives Mitome's `answer.recorded` webhooks, checks they came
// from Mitome, and opens each answer with your exported answer key.
//
//   npm install
//   MITOME_WEBHOOK_SECRET=whsec_... MITOME_ANSWER_KEY=./mitome-answer-key.json node receiver.mjs
//
// It needs nothing from Mitome's code: the box format is the one in
// packages/crypto/src/sealed-box.ts, built only on @noble's audited primitives.
import { createServer } from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ed25519, x25519 } from '@noble/curves/ed25519.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';

const PORT = Number(process.env.PORT ?? 8099);
const SECRET = process.env.MITOME_WEBHOOK_SECRET;
const KEY_FILE = process.env.MITOME_ANSWER_KEY ?? './mitome-answer-key.json';
/** Reject deliveries signed more than five minutes ago (replays). */
const TOLERANCE_S = 300;
if (!SECRET) throw new Error('Set MITOME_WEBHOOK_SECRET to the signing secret shown when you added the webhook');

const utf8 = new TextEncoder();
const fromHex = (h) => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
const fromB64u = (s) => new Uint8Array(Buffer.from(s, 'base64url'));
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) out.set(p, (at += p.length) - p.length);
  return out;
};

const key = JSON.parse(readFileSync(KEY_FILE, 'utf8'));
if (key.type !== 'mitome-answer-key') throw new Error(`${KEY_FILE} is not a Mitome answer key file`);
const secretKey = fromB64u(key.secretKey);

// --- 1. Standard Webhooks signature (standardwebhooks.com) -------------------

function verifySignature(headers, body) {
  const id = headers['webhook-id'];
  const timestamp = Number(headers['webhook-timestamp']);
  if (!id || !Number.isFinite(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > TOLERANCE_S) return false;
  const expected = createHmac('sha256', Buffer.from(SECRET.replace(/^whsec_/, ''), 'base64'))
    .update(`${id}.${timestamp}.${body}`)
    .digest();
  return String(headers['webhook-signature'] ?? '')
    .split(' ')
    .some((sig) => {
      const [version, value] = sig.split(',');
      const given = Buffer.from(value ?? '', 'base64');
      return version === 'v1' && given.length === expected.length && timingSafeEqual(given, expected);
    });
}

// --- 2. The answer's own signature: the box is exactly what the person sent ---

function verifyAnswer({ box, signature, formAddress, answerKey }) {
  const message = concat(utf8.encode('mitome:answer-signature:v1'), formAddress, sha256(box));
  return ed25519.verify(signature, message, answerKey);
}

// --- 3. Open the sealed box with your key -------------------------------------
//
// 0x01 ‖ ephPub(32) ‖ n(1) ‖ n × [fingerprint(8) ‖ nonce(24) ‖ wrappedKey(48)] ‖ nonce(24) ‖ body

function openBox(box, { formAddress, answerKey }) {
  const HEADER = 34;
  const WRAP = 80;
  if (box[0] !== 1) throw new Error('Not a Mitome sealed box');
  const ephPub = box.subarray(1, 33);
  const n = box[33];
  const aad = concat(box.subarray(0, HEADER), formAddress, answerKey);
  const publicKey = x25519.getPublicKey(secretKey);
  const fingerprint = sha256(concat(utf8.encode('mitome:key'), publicKey)).subarray(0, 8);
  const kek = hkdf(sha256, x25519.getSharedSecret(secretKey, ephPub), concat(ephPub, publicKey), utf8.encode('mitome:answer:v1'), 32);
  for (let i = 0; i < n; i++) {
    const wrap = box.subarray(HEADER + i * WRAP, HEADER + (i + 1) * WRAP);
    if (!wrap.subarray(0, 8).every((b, j) => b === fingerprint[j])) continue;
    const contentKey = xchacha20poly1305(kek, wrap.subarray(8, 32), aad).decrypt(wrap.subarray(32));
    const bodyAt = HEADER + n * WRAP;
    const plain = xchacha20poly1305(contentKey, box.subarray(bodyAt, bodyAt + 24), aad).decrypt(box.subarray(bodyAt + 24));
    // Length-prefixed JSON, zero-padded so the stored size doesn't reveal how long the answers are.
    const length = new DataView(plain.buffer, plain.byteOffset).getUint32(0);
    return JSON.parse(new TextDecoder().decode(plain.subarray(4, 4 + length)));
  }
  throw new Error('This answer was not sealed to your key (were you on the team when it was sent?)');
}

// --- The server -----------------------------------------------------------------

createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    if (req.method !== 'POST' || !verifySignature(req.headers, body)) {
      res.writeHead(401).end('bad signature');
      return;
    }
    const event = JSON.parse(body);
    res.writeHead(204).end(); // acknowledge first; Mitome retries anything that isn't 2xx
    if (event.type !== 'answer.recorded' || !event.data.box) return; // a deleted answer has no box
    const { form, receiptId, answerKey: answerKeyHex } = event.data;
    const sealed = {
      box: fromB64u(event.data.box),
      signature: fromB64u(event.data.signature),
      formAddress: fromHex(form.contractAddress),
      answerKey: fromHex(answerKeyHex),
    };
    if (!verifyAnswer(sealed)) return console.error(`${receiptId}: the box doesn't match its signature, ignoring it`);
    const answer = openBox(sealed.box, sealed);
    console.log(`New answer to “${form.title}” (receipt ${receiptId}):`);
    console.dir(answer, { depth: null });
  });
}).listen(PORT, () => console.log(`Waiting for Mitome webhooks on http://localhost:${PORT}`));
