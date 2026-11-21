// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The page's side of answering a form. Everything Midnight runs in the answer
// worker (engine.worker.ts); this module only talks to it, seals the answers
// and sends them. The page never holds the person's secret.
//
//   1. The worker derives the subject key (for the checker's pass) and the
//      nullifier from this browser's secret for the form.
//   2. The answer is proven as early as possible: at once for forms without
//      checks, right after the last check otherwise. The proof records only the
//      nullifier and a one-time answer key made here.
//   3. At Submit, the answers are sealed to the team's keys read from the chain
//      (not from Mitome's server), signed with the answer key, and sent with the
//      proof. Mitome's sponsor pays the fee.
//   4. If the proof went stale before its block (the receipts map changed
//      shape), the sponsor asks for a new one and the worker makes it, with the
//      same answer key.
import type { WirePass } from '@mitome/contract/wire';
import { fromHex, newAnswerKeyPair, sealAnswer, sealFile, signRebuild, toBase64Url, type AnswerKeyPair } from '@mitome/crypto';
import { ANSWER_PAYLOAD_VERSION, type AnswerPayload } from '@mitome/form-schema';
import { API_URL, ApiError, publicApi } from '@/lib/api';
import { savePending, type PendingAnswer } from './local-store';
import { sendPending } from './send';
import type { WorkerMessage, WorkerRequest } from './engine.worker';
import type { PublicForm, Receipt, ReceiptStatus } from './types';

/** Re-prove at Submit when the proof is older than this, well inside its one-hour validity. */
export const PROOF_FRESH_MS = 45 * 60_000;
const RECEIPT_POLL_MS = 1_500;
const MAX_PAUSE_MS = 30_000;

/** A new proof would record a different nullifier: this browser's secret changed. */
class RebuildRefused extends Error {}

type Refusal = 'answered' | 'paused' | 'not_open' | 'closed' | 'bad_pass';
const REFUSAL_TEXT: Record<Refusal, string> = {
  answered: 'You have already answered this form.',
  paused: 'This form is paused right now.',
  not_open: "This form isn't open yet.",
  closed: 'This form has closed.',
  bad_pass: 'Your verification has expired. Verify again to continue.',
};

/** The form contract itself refuses this answer, in the person's words. */
export class RefusedError extends Error {
  constructor(readonly reason: Refusal) {
    super(REFUSAL_TEXT[reason]);
    this.name = 'RefusedError';
  }
}

export type ProveStage = 'building' | 'proving' | 'sealing';

export interface Prepared {
  txHex: string;
  answerKey: AnswerKeyPair;
  nullifier: bigint;
  pass?: WirePass;
  provedAt: number;
}

/** Uploads a sealed file (raw bytes, no cookies). */
async function upload(path: string, bytes: Uint8Array): Promise<{ fileId: string }> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'content-type': 'application/octet-stream' },
      body: new Blob([bytes as Uint8Array<ArrayBuffer>]),
    });
  } catch {
    throw new ApiError(0, "Can't reach Mitome. Check your connection and try again.");
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(res.status, String(json['error'] ?? 'Something went wrong'), json);
  return json as { fileId: string };
}

export type Engine = Awaited<ReturnType<typeof openEngine>>;

/** Omit over each member of a union. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Pick<T, Exclude<keyof T, K>> : never;

function startWorker() {
  const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module', name: 'mitome-answer' });
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; onStage?: (s: ProveStage) => void }>();
  let nextId = 0;
  let markReady: () => void;
  let failReady: (e: Error) => void;
  const ready = new Promise<void>((resolve, reject) => ((markReady = resolve), (failReady = reject)));

  worker.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
    if (data.op === 'ready') return markReady();
    const p = pending.get(data.id);
    if (!p) return;
    if (data.op === 'stage') return p.onStage?.(data.stage);
    pending.delete(data.id);
    if (data.ok) p.resolve(data.result);
    else p.reject(data.refused ? new RefusedError(data.refused) : new Error(data.error));
  };
  worker.onerror = (e) => {
    const err = new Error(e.message || 'The answer worker stopped');
    failReady(err);
    for (const p of pending.values()) p.reject(err);
    pending.clear();
  };

  const call = async <T>(msg: DistributiveOmit<WorkerRequest, 'id'>, onStage?: (s: ProveStage) => void): Promise<T> => {
    await ready;
    const id = nextId++;
    return new Promise<T>((resolve, reject) => {
      pending.set(id, { resolve: resolve as (v: unknown) => void, reject, onStage });
      worker.postMessage({ ...msg, id });
    });
  };
  return { call, stop: () => worker.terminate() };
}

export async function openEngine(form: PublicForm) {
  const instance = fromHex(form.contractAddress);
  const worker = startWorker();
  const { subject } = await worker.call<{ subject: string }>({
    op: 'open',
    form: { id: form.id, contractAddress: form.contractAddress, network: form.network, needsPass: form.needsPass },
  });

  /** Whether this browser (or, with a seeded pass, this person) already answered. */
  const hasAnswered = (pass?: WirePass) => worker.call<boolean>({ op: 'hasAnswered', pass });

  const prove = (pass: WirePass | undefined, answerKey: AnswerKeyPair, onStage?: (s: ProveStage) => void) =>
    worker.call<{ txHex: string; nullifier: string }>({ op: 'prove', pass, answerPublicKey: answerKey.publicKey }, onStage);

  /** Builds, proves and seals an answer with a new one-time answer key. */
  async function prepare(pass: WirePass | undefined, onStage?: (s: ProveStage) => void): Promise<Prepared> {
    const answerKey = newAnswerKeyPair();
    const { txHex, nullifier } = await prove(pass, answerKey, onStage);
    return { txHex, answerKey, nullifier: BigInt(nullifier), pass, provedAt: Date.now() };
  }

  /** Seals the answers (and files) to the team's on-chain keys, saves them here, then sends them. */
  async function send(prepared: Prepared, payload: Omit<AnswerPayload, 'version'>, files: Map<string, File>): Promise<{ receiptId: string; status: ReceiptStatus }> {
    const recipients = await worker.call<Uint8Array[]>({ op: 'recipients' });
    if (recipients.length === 0) throw new Error('This form has no keys to seal answers to. Tell the form owner.');
    const seal = { formAddress: instance, answerKey: prepared.answerKey, recipients };

    const answers = { ...payload.answers };
    const fileIds: string[] = [];
    for (const [questionId, file] of files) {
      const sealedFile = sealFile({ name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) }, seal);
      const { fileId } = await upload(`/api/public/forms/${form.slug}/files`, sealedFile);
      answers[questionId] = { name: file.name, size: file.size, type: file.type, ref: fileId };
      fileIds.push(fileId);
    }

    const sealed = sealAnswer({ ...payload, answers, version: ANSWER_PAYLOAD_VERSION } satisfies AnswerPayload, seal);
    const pending: PendingAnswer = {
      formId: form.id,
      formSlug: form.slug,
      formTitle: form.document.title,
      contractAddress: form.contractAddress,
      answerSecretKey: prepared.answerKey.secretKey,
      answerPublicKey: prepared.answerKey.publicKey,
      nullifier: prepared.nullifier.toString(),
      pass: prepared.pass,
      body: {
        tx: toBase64Url(fromHex(prepared.txHex)),
        nullifier: prepared.nullifier.toString(),
        answerKey: toBase64Url(prepared.answerKey.publicKey),
        box: toBase64Url(sealed.box),
        signature: toBase64Url(sealed.signature),
        fileIds: fileIds.length ? fileIds : undefined,
      },
      savedAt: Date.now(),
    };
    // Saved before sending: if the reply is lost or the tab closes, the next
    // try (or the next visit) sends the same answer and gets its receipt.
    await savePending(pending);
    const { receiptId, status } = await sendPending(form.slug, pending);
    return { receiptId, status };
  }

  /**
   * Follows a receipt until it is recorded (or refused). When the sponsor asks
   * for a new proof, makes one with the same answer key and pass, signed with
   * that key. Only one tab rebuilds a given answer at a time; errors are
   * retried with a growing pause rather than ending the loop.
   */
  async function follow(
    receiptId: string,
    keep: { answerKey: AnswerKeyPair; pass?: WirePass; nullifier?: string },
    onStatus: (s: ReceiptStatus | 'stuck') => void,
    signal: AbortSignal,
  ) {
    let last: ReceiptStatus | undefined;
    let pause = RECEIPT_POLL_MS;
    while (!signal.aborted) {
      try {
        const { receipt } = await publicApi<{ receipt: Receipt }>(`/api/public/receipts/${receiptId}`, { signal });
        if (receipt.status !== last) {
          last = receipt.status;
          onStatus(receipt.status);
        }
        if (receipt.status === 'recorded' || receipt.status === 'rejected') return receipt.status;
        if (receipt.status === 'rebuild') await rebuildOnce(receiptId, keep);
        pause = RECEIPT_POLL_MS;
      } catch (err) {
        if (signal.aborted) break;
        if (err instanceof RebuildRefused) {
          onStatus('stuck');
          return last;
        }
        // 409: another tab already sent the new proof. Anything else: try again later.
        pause = err instanceof ApiError && err.status === 409 ? RECEIPT_POLL_MS : Math.min(pause * 2, MAX_PAUSE_MS);
      }
      await new Promise((r) => setTimeout(r, pause));
    }
    return last;
  }

  async function rebuildOnce(receiptId: string, keep: { answerKey: AnswerKeyPair; pass?: WirePass; nullifier?: string }) {
    const work = async () => {
      const fresh = await prove(keep.pass, keep.answerKey);
      // Same secret, same nullifier: anything else would be a different answer.
      if (keep.nullifier && fresh.nullifier !== keep.nullifier) throw new RebuildRefused();
      const tx = fromHex(fresh.txHex);
      const signature = signRebuild({ formAddress: instance, answerKey: keep.answerKey, receiptId, tx });
      await publicApi(`/api/public/receipts/${receiptId}`, { method: 'PUT', body: { tx: toBase64Url(tx), signature: toBase64Url(signature) } });
    };
    // One tab at a time: the others keep polling and see the result.
    if (navigator.locks) await navigator.locks.request(`mitome-rebuild:${receiptId}`, { ifAvailable: true }, (lock) => (lock ? work() : undefined));
    else await work();
  }

  return { subject: BigInt(subject), hasAnswered, prepare, send, follow, stop: worker.stop };
}
