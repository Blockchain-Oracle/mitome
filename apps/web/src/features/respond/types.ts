// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Shapes the respondent page reads. No Midnight imports here: the page imports
// these before (and without) the proving engine.
import type { CheckKind, FormDocument } from '@mitome/form-schema';

export type PublicFormStatus = 'live' | 'paused' | 'closed' | 'publishing' | 'draft';

export interface PublicForm {
  id: string;
  slug: string;
  status: PublicFormStatus;
  version: number;
  network: string;
  contractAddress: string;
  rulesHash: string;
  document: FormDocument;
  checks: CheckKind[];
  needsPass: boolean;
  needsPassport: boolean;
  limitReached: boolean;
  /** The workspace's verified domain, if any. */
  owner?: { domain: string; verifiedAt: string } | null;
}

export type ReceiptStatus = 'sponsoring' | 'submitted' | 'recorded' | 'rebuild' | 'rejected';

export interface Receipt {
  id: string;
  status: ReceiptStatus;
  txId: string | null;
  recordedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  error: string | null;
  form: { title: string; slug: string; contractAddress: string; network: string };
}

/** What the person's own browser learns about this form before they start. */
export type Standing = { kind: 'fresh' } | { kind: 'answered'; receiptId?: string };

/** Real progress of the proof made in this browser. */
export type ProofStage = 'loading' | 'building' | 'proving' | 'sealing' | 'ready';
