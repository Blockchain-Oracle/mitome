// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// What a person's browser keeps, and only in this browser:
// - one random secret per form (their hidden identity for that form; a
//   different secret per form keeps their answers to different forms apart);
// - for each answer they send, the one-time answer key, so they can prove an
//   answer is theirs and delete it later.
// Nothing here is ever sent, except signatures made with it.
import type { WirePass } from '@mitome/contract/wire';

const DB_NAME = 'mitome-respond';
const STORE = 'values';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = op(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** This browser's secret for one form, made on first visit. */
export async function formSecret(formId: string): Promise<Uint8Array> {
  const key = `secret:${formId}`;
  try {
    const existing = await run<Uint8Array | undefined>('readonly', (s) => s.get(key));
    if (existing) return existing;
    const fresh = crypto.getRandomValues(new Uint8Array(32));
    await run('readwrite', (s) => s.put(fresh, key));
    return fresh;
  } catch {
    // Private windows without IndexedDB: a secret for this page view only.
    return crypto.getRandomValues(new Uint8Array(32));
  }
}

export interface SentAnswer {
  receiptId: string;
  formId: string;
  formSlug: string;
  formTitle: string;
  contractAddress: string;
  answerSecretKey: Uint8Array;
  answerPublicKey: Uint8Array;
  /** Kept so this browser can re-prove the answer if its first proof went stale. */
  pass?: WirePass;
  sentAt: number;
}

export const rememberAnswer = (a: SentAnswer) => run('readwrite', (s) => s.put(a, `answer:${a.receiptId}`)).catch(() => undefined);
export const recallAnswer = (receiptId: string) => run<SentAnswer | undefined>('readonly', (s) => s.get(`answer:${receiptId}`)).catch(() => undefined);

/** The last answer this browser sent to a form, if any. */
export async function answerForForm(formId: string): Promise<SentAnswer | undefined> {
  try {
    const all = await run<SentAnswer[]>('readonly', (s) => s.getAll());
    return all.filter((v) => (v as SentAnswer | undefined)?.formId === formId).sort((a, b) => b.sentAt - a.sentAt)[0];
  } catch {
    return undefined;
  }
}
