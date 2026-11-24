// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// What a person's browser keeps, and only in this browser:
// - one random secret per form (their hidden identity for that form; a
//   different secret per form keeps their answers to different forms apart);
// - for each answer they send, the one-time answer key, so they can prove an
//   answer is theirs and delete it later, or send a new proof if it goes stale;
// - while an answer is being sent, the sealed answer itself, so a lost reply or
//   a closed tab can't leave it half sent.
// Nothing here is ever sent, except signatures made with it and the sealed
// answer going to Mitome as intended.
import type { WirePass } from '@mitome/contract/wire';

const DB_NAME = 'mitome-respond';
const STORE = 'values';

/** This browser won't keep data for the page (private mode, blocked storage). */
export class NoStorageError extends Error {
  constructor() {
    super('NO_STORAGE: this browser is not keeping data for this page');
    this.name = 'NoStorageError';
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new NoStorageError());
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new NoStorageError());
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

/**
 * This browser's secret for one form, made on first visit. Created with
 * `add` so two tabs opening the form at once can't end up with different
 * secrets: the second add fails and that tab reads the first one's secret.
 */
export async function formSecret(formId: string): Promise<Uint8Array> {
  const key = `secret:${formId}`;
  const existing = await run<Uint8Array | undefined>('readonly', (s) => s.get(key));
  if (existing) return existing;
  const fresh = crypto.getRandomValues(new Uint8Array(32));
  try {
    await run('readwrite', (s) => s.add(fresh, key));
    return fresh;
  } catch (err) {
    if ((err as DOMException)?.name !== 'ConstraintError') throw err instanceof NoStorageError ? err : new NoStorageError();
    const winner = await run<Uint8Array | undefined>('readonly', (s) => s.get(key));
    if (!winner) throw new NoStorageError();
    return winner;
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
  /** The nullifier the first proof recorded; a new proof must record the same one. */
  nullifier: string;
  /** Kept so this browser can re-prove the answer if its first proof went stale. */
  pass?: WirePass;
  sentAt: number;
}

/** An answer sealed and about to be sent (or sent, with the reply lost). */
export interface PendingAnswer extends Omit<SentAnswer, 'receiptId' | 'sentAt'> {
  body: Record<string, unknown>;
  savedAt: number;
}

export const rememberAnswer = (a: SentAnswer) => run('readwrite', (s) => s.put(a, `answer:${a.receiptId}`)).catch(() => undefined);
export const recallAnswer = (receiptId: string) => run<SentAnswer | undefined>('readonly', (s) => s.get(`answer:${receiptId}`)).catch(() => undefined);

export const savePending = (p: PendingAnswer) => run('readwrite', (s) => s.put(p, `pending:${p.formId}`));
export const pendingFor = (formId: string) => run<PendingAnswer | undefined>('readonly', (s) => s.get(`pending:${formId}`)).catch(() => undefined);
export const clearPending = (formId: string) => run('readwrite', (s) => s.delete(`pending:${formId}`)).catch(() => undefined);

/** Answers typed but not sent yet, so someone can close the tab and carry on later. Only on this device. */
export interface Progress {
  formId: string;
  /** The published version they were answering; a newer version starts fresh. */
  version: number;
  answers: Record<string, unknown>;
  other: Record<string, string>;
  /** Where they were, and the way back. */
  screenId?: string;
  path: string[];
  savedAt: number;
}

export const saveProgress = (p: Progress) => run('readwrite', (s) => s.put(p, `progress:${p.formId}`)).catch(() => undefined);
export const progressFor = (formId: string) => run<Progress | undefined>('readonly', (s) => s.get(`progress:${formId}`)).catch(() => undefined);
export const clearProgress = (formId: string) => run('readwrite', (s) => s.delete(`progress:${formId}`)).catch(() => undefined);

/** Every answer this browser has sent, newest first: the "My entries" page. Nothing leaves the device. */
export async function allAnswers(): Promise<SentAnswer[]> {
  try {
    const all = await run<unknown[]>('readonly', (s) => s.getAll());
    return (all as SentAnswer[]).filter((v) => v && typeof v === 'object' && 'receiptId' in v && 'formTitle' in v).sort((a, b) => b.sentAt - a.sentAt);
  } catch {
    return [];
  }
}

/** The last answer this browser sent to a form, if any. */
export async function answerForForm(formId: string): Promise<SentAnswer | undefined> {
  try {
    const all = await run<unknown[]>('readonly', (s) => s.getAll());
    return (all as SentAnswer[]).filter((v) => v && typeof v === 'object' && 'receiptId' in v && v.formId === formId).sort((a, b) => b.sentAt - a.sentAt)[0];
  } catch {
    return undefined;
  }
}
