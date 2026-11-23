// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The read-only window people's browsers use for a network whose indexer
// needs a key (Preprod is only served by Blockfrost, and its project key must
// stay on this server). It passes on GraphQL queries the answer engine and the
// results page make, and nothing else:
//   - queries only (no mutations: the indexer's `connect` would let anyone
//     sync a wallet on Mitome's key; no subscriptions);
//   - only the root fields those pages read: `block` and `contract`;
//   - a contract address must be a Mitome form on that network.
// Identical queries within a moment share one upstream request, so a crowd
// opening the same form costs one read.
import { and, eq, isNotNull } from 'drizzle-orm';
import { Kind, parse, visit, type DocumentNode } from 'graphql';
import { db } from '../db/client.js';
import { form } from '../db/schema.js';
import { fail } from '../lib/http.js';
import { chainFor } from '../midnight/chain.js';

const ROOT_FIELDS = new Set(['block', 'contract', '__typename']);
const SHARE_MS = 2_000;
const MAX_SHARED = 500;
const KNOWN_FORM_MS = 5 * 60_000;

export type IndexerQuery = { query: string; variables?: Record<string, unknown>; operationName?: string };

/**
 * Throws unless every operation is a query that reads only allowed root
 * fields and every contract address comes from a variable (never written
 * into the query). Returns those variables' names, to check each address.
 */
function addressVariables(doc: DocumentNode): Set<string> {
  for (const def of doc.definitions) {
    if (def.kind !== Kind.OPERATION_DEFINITION || def.operation !== 'query') return fail(403, 'Only queries are allowed here');
    for (const sel of def.selectionSet.selections) {
      if (sel.kind !== Kind.FIELD || !ROOT_FIELDS.has(sel.name.value)) fail(403, 'That query reads something this window does not serve');
    }
  }
  const names = new Set<string>();
  visit(doc, {
    Argument(arg) {
      if (arg.name.value !== 'address') return;
      if (arg.value.kind !== Kind.VARIABLE) fail(403, 'Pass the contract address as a variable');
      else names.add(arg.value.name.value);
    },
  });
  return names;
}

const knownForms = new Map<string, number>();

/** True when `address` is a Mitome form contract on `network` (cached for a few minutes). */
async function isMitomeForm(network: string, address: string): Promise<boolean> {
  const key = `${network}:${address.toLowerCase()}`;
  const seen = knownForms.get(key);
  if (seen && Date.now() - seen < KNOWN_FORM_MS) return true;
  const [row] = await db
    .select({ id: form.id })
    .from(form)
    .where(and(eq(form.network, network), eq(form.contractAddress, address.toLowerCase()), isNotNull(form.contractAddress)))
    .limit(1);
  if (row) knownForms.set(key, Date.now());
  return Boolean(row);
}

const shared = new Map<string, { at: number; reply: Promise<{ status: number; body: string }> }>();

export async function relayIndexerQuery(network: string, body: IndexerQuery): Promise<{ status: number; body: string }> {
  const chain = chainFor(network);
  let doc: DocumentNode;
  try {
    doc = parse(body.query, { maxTokens: 400 });
  } catch {
    return fail(400, 'That query could not be read');
  }
  for (const name of addressVariables(doc)) {
    const address = body.variables?.[name];
    if (typeof address !== 'string' || !(await isMitomeForm(network, address))) return fail(403, 'That contract is not a Mitome form');
  }

  const key = `${network}\n${body.query}\n${JSON.stringify(body.variables ?? {})}`;
  const now = Date.now();
  const hit = shared.get(key);
  if (hit && now - hit.at < SHARE_MS) return hit.reply;

  const reply = fetch(chain.config.indexer, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: body.query, variables: body.variables, operationName: body.operationName }),
    signal: AbortSignal.timeout(20_000),
  }).then(async (res) => ({ status: res.status, body: await res.text() }));
  shared.set(key, { at: now, reply });
  reply.catch(() => shared.delete(key));
  if (shared.size > MAX_SHARED) {
    for (const [k, v] of shared) if (now - v.at >= SHARE_MS) shared.delete(k);
  }
  try {
    return await reply;
  } catch {
    return fail(503, "Couldn't reach Midnight's indexer; try again");
  }
}
