// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// This device's copy of the owner's keys. The vault on the server only opens
// with the recovery key; once opened here, the keys are kept in IndexedDB
// encrypted with an AES-GCM key that WebCrypto creates as non-extractable, so
// page scripts can use it but can't read it out. Signing out forgets them.
import { fromBase64Url, toBase64Url, type VaultContents } from '@mitome/crypto';

const DB_NAME = 'mitome-keys';
const STORE = 'keys';
const DEVICE_KEY = 'device-key';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function deviceKey(): Promise<CryptoKey> {
  const existing = await tx<CryptoKey | undefined>('readonly', (s) => s.get(DEVICE_KEY));
  if (existing) return existing;
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  await tx('readwrite', (s) => s.put(key, DEVICE_KEY));
  return key;
}

type Stored = { iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer };

export async function rememberKeys(userId: string, contents: VaultContents): Promise<void> {
  const plain = new TextEncoder().encode(JSON.stringify({ box: toBase64Url(contents.boxSecretKey), sign: contents.signingKey.toString() }));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(userId) }, await deviceKey(), plain);
  await tx('readwrite', (s) => s.put({ iv, ciphertext } satisfies Stored, `vault:${userId}`));
}

export async function recallKeys(userId: string): Promise<VaultContents | null> {
  const stored = await tx<Stored | undefined>('readonly', (s) => s.get(`vault:${userId}`));
  if (!stored) return null;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: stored.iv, additionalData: new TextEncoder().encode(userId) }, await deviceKey(), stored.ciphertext);
    const parsed = JSON.parse(new TextDecoder().decode(plain)) as { box: string; sign: string };
    return { boxSecretKey: fromBase64Url(parsed.box), signingKey: BigInt(parsed.sign) };
  } catch {
    return null;
  }
}

export async function forgetKeys(userId: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(`vault:${userId}`));
}
