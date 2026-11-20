// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The ZKPassport request for a form's passport checks, built the same way in
// the person's browser (to ask the ZKPassport app) and on the checker (to
// verify the proofs against a query it rebuilt itself, never the browser's).
// Written against the SDK's query builder methods (@zkpassport/sdk 0.20.1)
// without importing the SDK, so this package stays light.
import type { Check } from './schema.js';
import { PASSPORT_CHECKS } from './rules.js';

/** The SDK builder methods we use (each returns the builder; the SDK types it loosely). */
export interface PassportQueryBuilder {
  gte(key: 'age', value: number): unknown;
  in(key: 'nationality', values: string[]): unknown;
  out(key: 'nationality', values: string[]): unknown;
  sanctions(countries?: 'all', lists?: 'all', options?: { strict?: boolean }): unknown;
  facematch(mode?: 'strict' | 'regular'): unknown;
}

/** How long a passport proof stays acceptable (also what the app is told). */
export const PASSPORT_VALIDITY_SECONDS = 24 * 60 * 60;

/** The scope that makes the passport's unique identifier per form. */
export const passportScope = (formId: string) => `mitome-form-${formId}`;

export const passportChecks = (checks: readonly Check[]) => checks.filter((c) => PASSPORT_CHECKS.includes(c.kind));

/**
 * Salted identifiers can't be recomputed by someone who knows the document's
 * data; ZKPassport only offers them together with a strict face match.
 */
export const passportUsesSaltedIdentifier = (checks: readonly Check[]) => checks.some((c) => c.kind === 'identity' && c.faceMatch);

export function applyPassportChecks<B extends PassportQueryBuilder>(builder: B, checks: readonly Check[]): B {
  let q = builder as PassportQueryBuilder;
  for (const c of checks) {
    if (c.kind === 'age') q = q.gte('age', c.minAge) as PassportQueryBuilder;
    else if (c.kind === 'country') q = (c.mode === 'allow' ? q.in('nationality', [...c.countries]) : q.out('nationality', [...c.countries])) as PassportQueryBuilder;
    else if (c.kind === 'identity') {
      if (c.sanctions) q = q.sanctions('all', 'all', { strict: false }) as PassportQueryBuilder;
      if (c.faceMatch) q = q.facematch('strict') as PassportQueryBuilder;
    }
  }
  return q as B;
}

/** What each passport check needs to see in ZKPassport's query result. */
export function passportResultProblems(checks: readonly Check[], result: Record<string, any>): string[] {
  const problems: string[] = [];
  for (const c of checks) {
    if (c.kind === 'age' && result['age']?.gte?.result !== true) problems.push(`You need to be at least ${c.minAge}`);
    if (c.kind === 'country') {
      const ok = c.mode === 'allow' ? result['nationality']?.in?.result : result['nationality']?.out?.result;
      if (ok !== true) problems.push("This form isn't open to your nationality");
    }
    if (c.kind === 'identity') {
      if (c.sanctions && result['sanctions']?.passed !== true) problems.push("This form can't accept your answer");
      if (c.faceMatch && result['facematch']?.passed !== true) problems.push("The face check didn't match your document");
    }
  }
  return problems;
}
