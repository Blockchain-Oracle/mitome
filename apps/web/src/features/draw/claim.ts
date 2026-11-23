// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// A winner claims their spot: a short note sealed in this browser to the form's
// answer keys (read from Midnight, so a server can't swap one in) and signed
// with the winning entry's one-time key, which only this browser holds.
import { fromHex, sealClaim, toBase64Url, type ClaimNote } from '@mitome/crypto';
import { publicApi } from '@/lib/api';
import { readChain } from '@/features/results/read-chain';
import type { SentAnswer } from '@/features/respond/local-store';

export async function claimMySpot(receipt: { id: string; form: { contractAddress: string; network: string } }, mine: SentAnswer, note: ClaimNote) {
  const chain = await readChain(receipt.form.network, receipt.form.contractAddress);
  const recipients = chain.answerKeys.map(fromHex);
  if (recipients.length === 0) throw new Error('This form has no team keys on Midnight to seal your note to.');
  const sealed = sealClaim(note, {
    formAddress: fromHex(receipt.form.contractAddress),
    answerKey: { secretKey: mine.answerSecretKey, publicKey: mine.answerPublicKey },
    receiptId: receipt.id,
    recipients,
  });
  await publicApi(`/api/public/receipts/${receipt.id}/claim`, { body: { box: toBase64Url(sealed.box), signature: toBase64Url(sealed.signature) } });
}
