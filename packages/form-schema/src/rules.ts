// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The rules hash: the 32 bytes a form contract is deployed with (`rulesHash`)
// and every pass names. Mitome's API computes it when it deploys a form and the
// checker computes it when it signs a pass, from the same document, so both
// must get identical bytes: checks are put in a fixed order, lists sorted and
// de-duplicated, case folded where case doesn't matter, display-only text
// (titles, list names) left out.
//
// Owner lists are referenced by id, so adding people to a list later doesn't
// change the hash (and doesn't need a new contract).
import { sha256 } from '@noble/hashes/sha2.js';
import type { Check, CheckKind, FormDocument } from './schema.js';

const RULES_VERSION = 1;
const KIND_ORDER: readonly CheckKind[] = ['age', 'country', 'person', 'identity', 'email', 'account', 'token', 'wallet'];

/** All-zero rules: a form with no checks (answers use submitOpen). */
export const NO_RULES = new Uint8Array(32);

export const checksOf = (doc: Pick<FormDocument, 'blocks'>): Check[] =>
  doc.blocks.flatMap((b) => (b.type === 'verification' ? [b.check] : [])).sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));

const sortedUnique = (xs: readonly string[]) => [...new Set(xs)].sort();

/** A check reduced to what it enforces. */
function canonicalCheck(c: Check): Record<string, unknown> {
  switch (c.kind) {
    case 'age':
      return { kind: c.kind, minAge: c.minAge };
    case 'country':
      return { kind: c.kind, mode: c.mode, countries: sortedUnique(c.countries.map((x) => x.toUpperCase())) };
    case 'person':
      return { kind: c.kind };
    case 'identity':
      return { kind: c.kind, sanctions: c.sanctions, faceMatch: c.faceMatch };
    case 'email':
      return {
        kind: c.kind,
        mode: c.mode,
        domains: c.mode === 'domain' ? sortedUnique((c.domains ?? []).map((d) => d.toLowerCase())) : [],
        list: c.mode === 'list' ? (c.list?.listId ?? null) : null,
      };
    case 'account':
      return { kind: c.kind, providers: sortedUnique(c.providers), list: c.list?.listId ?? null };
    case 'token':
      return { kind: c.kind, chain: c.chain, standard: c.standard, contract: c.contract.toLowerCase(), minBalance: BigInt(c.minBalance).toString() };
    case 'wallet':
      return { kind: c.kind, list: c.list.listId };
  }
}

/** JSON with object keys sorted, so equal values always give equal text. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** The text the rules hash is taken over (shown in the owner's "verify this form" view). */
export const canonicalRules = (doc: Pick<FormDocument, 'blocks'>): string =>
  canonicalJson({ mitomeRules: RULES_VERSION, checks: checksOf(doc).map(canonicalCheck) });

/** The form contract's `rulesHash`: SHA-256 of the canonical rules, or all zeros with no checks. */
export function rulesHash(doc: Pick<FormDocument, 'blocks'>): Uint8Array {
  if (checksOf(doc).length === 0) return NO_RULES.slice();
  return sha256(new TextEncoder().encode(canonicalRules(doc)));
}

export const formHasChecks = (doc: Pick<FormDocument, 'blocks'>): boolean => checksOf(doc).length > 0;

/** Checks the person proves with one ZKPassport scan. */
export const PASSPORT_CHECKS: readonly CheckKind[] = ['age', 'country', 'person', 'identity'];
export const needsPassport = (doc: Pick<FormDocument, 'blocks'>): boolean => checksOf(doc).some((c) => PASSPORT_CHECKS.includes(c.kind));
