// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Opens sealed answers in the owner's browser, off the main thread. For each
// stored answer it checks the answer key's signature over the box (so Mitome
// can't have altered it) and opens it with the owner's own key.
import { fromBase64Url, fromHex, openAnswer, verifyAnswer } from '@mitome/crypto';
import { AnswerPayloadSchema, type AnswerPayload } from '@mitome/form-schema';

export interface SealedRow {
  id: string;
  answerKey: string; // hex
  box: string | null; // base64url; null once the person deleted it
  signature: string; // base64url
}

export type OpenedRow =
  | { id: string; state: 'opened'; signatureValid: boolean; payload: AnswerPayload }
  | { id: string; state: 'deleted'; signatureValid: false }
  | { id: string; state: 'unreadable'; signatureValid: boolean; error: string };

export interface OpenRequest {
  id: number;
  formAddress: string; // hex
  secretKey: Uint8Array;
  rows: SealedRow[];
}

/** Answers sent before the payload had a version were the bare answers object. */
function asPayload(raw: unknown): AnswerPayload {
  const parsed = AnswerPayloadSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const answers = raw && typeof raw === 'object' ? (raw as AnswerPayload['answers']) : {};
  return { version: 1, answers, hidden: {}, variables: {}, other: {} };
}

self.onmessage = ({ data }: MessageEvent<OpenRequest>) => {
  const formAddress = fromHex(data.formAddress);
  const out: OpenedRow[] = data.rows.map((row) => {
    if (!row.box) return { id: row.id, state: 'deleted', signatureValid: false };
    const box = fromBase64Url(row.box);
    const answerPublicKey = fromHex(row.answerKey);
    const signatureValid = verifyAnswer({ formAddress, answerPublicKey, box, signature: fromBase64Url(row.signature) });
    try {
      return { id: row.id, state: 'opened', signatureValid, payload: asPayload(openAnswer(box, { formAddress, answerPublicKey, secretKey: data.secretKey })) };
    } catch (err) {
      return { id: row.id, state: 'unreadable', signatureValid, error: err instanceof Error ? err.message : 'Could not open' };
    }
  });
  self.postMessage({ id: data.id, rows: out });
};

self.postMessage({ op: 'ready' });
