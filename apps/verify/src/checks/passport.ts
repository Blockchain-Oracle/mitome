// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Passport checks (minimum age, nationality, real unique person, identity
// check) with ZKPassport. The person's phone proves facts from the document's
// chip; their browser forwards the proofs here. The checker rebuilds the query
// itself, verifies the proofs locally (verifierMode "local": proofs never leave
// this server), reads each result, and keeps only a keyed hash of the per-form
// unique identifier as the nullifier seed.
import { createRequire } from 'node:module';
import {
  PASSPORT_VALIDITY_SECONDS,
  applyPassportChecks,
  passportChecks,
  passportResultProblems,
  passportScope,
  passportUsesSaltedIdentifier,
  type CheckKind,
} from '@mitome/form-schema';
import type { ZKPassport as ZKPassportClass } from '@zkpassport/sdk';
import { env } from '../env.js';
import { log } from '../log.js';
import { seedFor } from '../seeds.js';
import { fail, markPassed, type FormForChecks, type Session } from '../sessions.js';

// The SDK's ESM build imports 'buffer/' as a directory, which Node's ESM loader
// refuses; its CommonJS build loads fine.
const { ZKPassport, NullifierType } = createRequire(import.meta.url)('@zkpassport/sdk') as typeof import('@zkpassport/sdk');

/** What the person's browser needs to make the identical request. */
export function passportRequest(f: FormForChecks) {
  const checks = passportChecks(f.checks);
  if (checks.length === 0) return fail(422, 'This form has no passport checks');
  return {
    domain: env.ZKPASSPORT_DOMAIN,
    scope: passportScope(f.id),
    validity: PASSPORT_VALIDITY_SECONDS,
    devMode: env.ZKPASSPORT_DEV_MODE,
    salted: passportUsesSaltedIdentifier(checks),
    checks,
  };
}

export async function verifyPassport(session: Session, f: FormForChecks, proofs: unknown[], result: Record<string, unknown>) {
  const checks = passportChecks(f.checks);
  if (checks.length === 0) return fail(422, 'This form has no passport checks');
  const zk: ZKPassportClass = new ZKPassport(env.ZKPASSPORT_DOMAIN);
  const { query } = applyPassportChecks(zk.createQuery(), checks).done();
  const salted = passportUsesSaltedIdentifier(checks);
  let verification: Awaited<ReturnType<ZKPassportClass['verify']>>;
  try {
    verification = await zk.verify({
      proofs: proofs as never,
      originalQuery: query,
      queryResult: result as never,
      scope: passportScope(f.id),
      validity: PASSPORT_VALIDITY_SECONDS,
      devMode: env.ZKPASSPORT_DEV_MODE,
      uniqueIdentifierType: salted ? NullifierType.SALTED : NullifierType.NON_SALTED,
      verifierMode: 'local',
      ...(env.ZKPASSPORT_RPC_URL ? { config: { rpcUrl: env.ZKPASSPORT_RPC_URL } } : {}),
    } as never);
  } catch (err) {
    log.warn({ err }, 'passport verification threw');
    return fail(422, "We couldn't check those passport proofs. Try again.");
  }
  if (!verification.verified || !verification.uniqueIdentifier) {
    log.info({ errors: verification.queryResultErrors }, 'passport proofs did not verify');
    return fail(422, "Those passport proofs didn't check out. Try scanning again.");
  }
  // A valid proof can still say "under 18": each requirement must hold.
  const problems = passportResultProblems(checks, result);
  if (problems.length > 0) return fail(403, problems[0]!);
  // One scan covers every passport check on the form, "real, unique person" included.
  const passed: CheckKind[] = checks.map((c) => c.kind);
  await markPassed(session.id, passed, { kind: 'passport', value: seedFor('passport', verification.uniqueIdentifier, f.contractAddress) });
}
