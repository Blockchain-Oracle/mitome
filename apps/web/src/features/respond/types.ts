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
  /** Spots taken out of the response limit. */
  /** How many have entered so far. */
  entered?: number;
  spots?: { limit: number; taken: number } | null;
  /** The fair draw, for a form that hands out spots by draw. */
  draw?: PublicDraw | null;
  /** The workspace's verified domain, if any. */
  owner?: { domain: string; verifiedAt: string } | null;
}

/** open: still taking entries; waiting: closed, the dice-roll block not seen yet; drawn: winners known; sealed: recorded on Midnight. */
export type DrawState = 'open' | 'waiting' | 'drawn' | 'sealed';

export interface PublicDraw {
  state: DrawState;
  winnerCount: number;
  /** Unix seconds. */
  closesAt: number;
  drawAt: number;
  result: {
    blockHeight: number;
    blockHash: string;
    blockTime: string;
    entries: number;
    /** Winning nullifiers (decimal), lowest ticket first. */
    winners: string[];
    fingerprint: string;
    recordedTxId: string | null;
    recordedAt: string | null;
  } | null;
}

/** A receipt's place in its form's draw. */
export interface ReceiptDraw {
  state: DrawState;
  drawAt: number;
  winnerCount: number;
  /** null until drawn. */
  won: boolean | null;
  claimed: boolean;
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
  /** Hex; the entry's one-time answer key, as the chain records it. */
  answerKey?: string;
  /** The entry's short label, as on the entries page. */
  entry?: string;
  form: {
    title: string;
    slug: string;
    contractAddress: string;
    network: string;
    /** The event a ticket lets them into. */
    event?: EventDetails | null;
    coverImageUrl?: string | null;
    /** How to reach the organiser. */
    contact?: string | null;
  };
  /** For a form with a draw, once this entry is recorded. */
  draw?: ReceiptDraw | null;
  /** For a form that gives out tickets. */
  ticket?: ReceiptTicket | null;
}

export interface EventDetails {
  /** Unix seconds. */
  startsAt: number;
  endsAt?: number;
  place?: string;
  /** IANA zone the organiser set the times in. */
  timeZone?: string;
}

export interface ReceiptTicket {
  /** true: this entry holds a ticket; false: it doesn't (not drawn, not recorded); null: the draw hasn't happened. */
  holds: boolean | null;
  checkedInAt: string | null;
  /** People it gets in: the holder plus the form's allowed guests (older API: absent, one). */
  admits?: number;
  /** Guests who came in with it. */
  guestsIn?: number;
}

/** What the person's own browser learns about this form before they start. */
export type Standing = { kind: 'fresh' } | { kind: 'answered'; receiptId?: string };

/** Real progress of the proof made in this browser. */
export type ProofStage = 'loading' | 'building' | 'proving' | 'sealing' | 'ready';
