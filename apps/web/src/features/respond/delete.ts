// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// "Delete my answer": a deletion request signed with the answer's one-time key,
// which only the browser that sent the answer holds. The receipt stays on chain.
import { fromHex, signDeletion, toBase64Url } from '@mitome/crypto';
import { publicApi } from '@/lib/api';
import { recallAnswer } from './local-store';

export async function deleteMyAnswer(receiptId: string, contractAddress: string) {
  const mine = await recallAnswer(receiptId);
  if (!mine) throw new Error('This browser didn’t send this answer, so it can’t delete it.');
  const at = Math.floor(Date.now() / 1000);
  const signature = signDeletion({ formAddress: fromHex(contractAddress), answerKey: { secretKey: mine.answerSecretKey, publicKey: mine.answerPublicKey }, at });
  await publicApi(`/api/public/receipts/${receiptId}`, { method: 'DELETE', body: { at, signature: toBase64Url(signature) } });
}
