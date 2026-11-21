// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Sending a sealed answer, without Midnight. The sealed answer is saved in this
// browser first; the server treats the same answer (same nullifier and answer
// key) sent twice as one, so a retry after a lost reply, or the next visit,
// finishes it rather than creating a second answer.
import { publicApi } from '@/lib/api';
import { clearPending, rememberAnswer, type PendingAnswer, type SentAnswer } from './local-store';
import type { ReceiptStatus } from './types';

export async function sendPending(slug: string, pending: PendingAnswer): Promise<{ receiptId: string; status: ReceiptStatus; sent: SentAnswer }> {
  const result = await publicApi<{ receiptId: string; status: ReceiptStatus }>(`/api/public/forms/${slug}/answers`, { method: 'POST', body: pending.body });
  const { body: _body, savedAt: _savedAt, ...rest } = pending;
  const sent: SentAnswer = { ...rest, receiptId: result.receiptId, sentAt: Date.now() };
  await rememberAnswer(sent);
  await clearPending(pending.formId);
  return { ...result, sent };
}
