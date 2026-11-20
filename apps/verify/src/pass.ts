// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The pass: Mitome's checker signs (form, rules, subject, nullifier seed) once
// every check on the form has passed. The form contract verifies the signature
// in-circuit and binds the pass to the person's secret through the subject.
import { fromHex, equalBytes } from '@mitome/crypto';
import { rulesHash } from '@mitome/form-schema';
import { NO_NULLIFIER_SEED, signPass } from '@mitome/contract/signing';
import { passToWire } from '@mitome/contract/wire';
import { env } from './env.js';
import { chooseSeed } from './seeds.js';
import { fail, remaining, type FormForChecks, type Session } from './sessions.js';

const checkerKey = BigInt(env.MITOME_CHECKER_SIGNING_KEY);

export function issuePass(session: Session, f: FormForChecks) {
  const missing = remaining(session, f);
  if (missing.length > 0) return fail(409, `Some checks aren't done yet: ${missing.join(', ')}`);
  // The rules the contract was deployed with must be the rules we just checked.
  const rules = rulesHash(f.document);
  if (!equalBytes(rules, fromHex(f.rulesHash))) return fail(409, 'This form changed while you were answering. Reload it.');
  const pass = signPass(checkerKey, {
    instance: fromHex(f.contractAddress),
    rules,
    subject: BigInt(session.subject),
    nullifierSeed: chooseSeed(session.seeds) ?? NO_NULLIFIER_SEED,
    checkerIndex: 0,
  });
  return passToWire(pass);
}
