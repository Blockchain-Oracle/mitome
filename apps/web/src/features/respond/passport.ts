// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The passport step's link to the ZKPassport app. Loaded only when a person
// reaches a passport check. The request is built from the checker's own
// description of the form's checks (applyPassportChecks, shared with the
// checker), so what the phone proves is exactly what the checker verifies.
//
// onSuccess hands over the proofs unverified; the checker verifies them
// (verifierMode "local") and decides. Using onSuccess rather than the
// deprecated onResult also keeps the SDK's in-browser verifier off this page.
import { NullifierType, ZKPassport } from '@zkpassport/sdk';
import { applyPassportChecks } from '@mitome/form-schema';
import type { PassportRequest } from './checker';

export type PassportPhase = 'waiting' | 'scanned' | 'proving' | 'checking';

export interface PassportHandlers {
  onPhase: (p: PassportPhase) => void;
  /** Forwards the proofs to the checker; resolves true when it accepted them. */
  onProofs: (proofs: unknown[], result: unknown) => Promise<boolean>;
  onReject: () => void;
  onError: (message: string) => void;
}

export async function requestPassport(req: PassportRequest, form: { title: string; logoUrl?: string }, h: PassportHandlers) {
  const zk = new ZKPassport(req.domain);
  const builder = await zk.request({
    name: form.title,
    logo: form.logoUrl ?? `${location.origin}/mitome-mark.png`,
    purpose: 'Prove you meet this form’s requirements without sharing your document',
    scope: req.scope,
    validity: req.validity,
    devMode: req.devMode,
    uniqueIdentifierType: req.salted ? NullifierType.SALTED : NullifierType.NON_SALTED,
  });
  const { url, requestId, onRequestReceived, onGeneratingProof, onSuccess, onReject, onError } = applyPassportChecks(builder, req.checks).done();
  onRequestReceived(() => h.onPhase('scanned'));
  onGeneratingProof(() => h.onPhase('proving'));
  onSuccess(async ({ proofs, result }) => {
    h.onPhase('checking');
    return h.onProofs(proofs, result);
  });
  onReject(() => h.onReject());
  onError((e) => h.onError(e));
  return { url, cancel: () => zk.cancelRequest(requestId) };
}
