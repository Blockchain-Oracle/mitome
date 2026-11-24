// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// A form's results, read and checked in the owner's browser:
//   1. the sealed answers Mitome stored (all pages);
//   2. opened with the owner's key and their signatures checked (open.worker);
//   3. the receipts on Midnight, read from the indexer (chain.worker);
//   4. matched one to one: an answer counts as verified when its signature
//      holds and the chain recorded exactly its answer key for its nullifier.
// Mitome's server is only a store here; it can't add, change or hide an answer
// without this check showing it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { AnswerPayload } from '@mitome/form-schema';
import { api } from '@/lib/api';
import type { ChainSnapshot } from './chain.worker';
import { readChain, runWorker } from './read-chain';
import type { OpenedRow, SealedRow } from './open.worker';

const PAGE = 500;
const OPEN_BATCH = 200;

export interface StoredSubmission extends SealedRow {
  createdAt: string;
  recordedAt: string | null;
  nullifier: string;
  txId: string | null;
  deleted: boolean;
  starred: boolean;
  archived: boolean;
  /** The entry's standing, for the guest list. won: null before a draw, or on a form without one. */
  won: boolean | null;
  claimed: boolean;
  checkedInAt: string | null;
  guestsIn: number;
}

export type Integrity = 'verified' | 'deleted' | 'tampered' | 'not_on_chain' | 'mismatch' | 'checking';

export interface Response {
  submission: StoredSubmission;
  payload?: AnswerPayload;
  integrity: Integrity;
  unreadable?: string;
}

export const resultKeys = {
  submissions: (formId: string) => ['forms', 'detail', formId, 'submissions'] as const,
  chain: (formId: string) => ['forms', 'detail', formId, 'chain'] as const,
};

const openWorker = () => new Worker(new URL('./open.worker.ts', import.meta.url), { type: 'module', name: 'mitome-open' });

export function useResults(form: { id: string; contractAddress: string | null; network: string | null }, secretKey: Uint8Array | null) {
  const submissions = useInfiniteQuery({
    queryKey: resultKeys.submissions(form.id),
    queryFn: ({ pageParam }) =>
      api<{ submissions: StoredSubmission[]; next: string | null }>(`/api/forms/${form.id}/submissions?limit=${PAGE}${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ''}`),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
    enabled: !!form.contractAddress,
    refetchInterval: 15_000,
  });
  // Results are read whole: keep fetching pages until there are none left.
  useEffect(() => {
    if (submissions.hasNextPage && !submissions.isFetchingNextPage) void submissions.fetchNextPage();
  }, [submissions]);

  const chain = useQuery({
    queryKey: resultKeys.chain(form.id),
    queryFn: () => readChain(form.network ?? 'local', form.contractAddress!),
    enabled: !!form.contractAddress,
    refetchInterval: 30_000,
    staleTime: 10_000,
  });

  const rows = useMemo(() => submissions.data?.pages.flatMap((p) => p.submissions) ?? [], [submissions.data]);

  // Open what hasn't been opened yet, in batches, off the main thread.
  const [opened, setOpened] = useState<Map<string, OpenedRow>>(new Map());
  const inFlight = useRef(new Set<string>());
  useEffect(() => {
    if (!secretKey || !form.contractAddress) return;
    const todo = rows.filter((r) => !opened.has(r.id) && !inFlight.current.has(r.id));
    if (todo.length === 0) return;
    let cancelled = false;
    void (async () => {
      for (let i = 0; i < todo.length && !cancelled; i += OPEN_BATCH) {
        const batch = todo.slice(i, i + OPEN_BATCH);
        batch.forEach((r) => inFlight.current.add(r.id));
        const reply = await runWorker<{ id: number; formAddress: string; secretKey: Uint8Array; rows: SealedRow[] }, { rows: OpenedRow[] }>(openWorker, {
          id: i,
          formAddress: form.contractAddress!,
          secretKey,
          rows: batch.map(({ id, answerKey, box, signature }) => ({ id, answerKey, box, signature })),
        });
        batch.forEach((r) => inFlight.current.delete(r.id));
        setOpened((prev) => {
          const next = new Map(prev);
          for (const o of reply.rows) next.set(o.id, o);
          return next;
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [rows, opened, secretKey, form.contractAddress]);

  const result = useMemo(() => check(rows, opened, chain.data), [rows, opened, chain.data]);

  return {
    responses: result.responses,
    integrity: result.summary,
    chain: chain.data,
    loading: submissions.isPending || (rows.length > 0 && opened.size < rows.length),
    error: submissions.error ?? chain.error,
    refetch: () => Promise.all([submissions.refetch(), chain.refetch()]),
  };
}

export interface IntegritySummary {
  /** Receipts on Midnight. */
  onChain: number;
  /** Answers Mitome holds (including ones their senders deleted). */
  stored: number;
  verified: number;
  deleted: number;
  /** Receipts on chain with no answer stored for them. */
  missing: number;
  /** Stored answers whose signature fails, or that the chain doesn't vouch for. */
  problems: number;
  checked: boolean;
}

function check(rows: StoredSubmission[], opened: Map<string, OpenedRow>, chain: ChainSnapshot | undefined) {
  const receipts = new Map(chain?.receipts.map((r) => [r.nullifier, r.answerKey.toLowerCase()]));
  const seen = new Set<string>();
  const responses: Response[] = rows.map((s) => {
    const o = opened.get(s.id);
    seen.add(s.nullifier);
    let integrity: Integrity = 'checking';
    if (chain && o) {
      const onChain = receipts.get(s.nullifier);
      if (onChain === undefined) integrity = 'not_on_chain';
      else if (onChain !== s.answerKey.toLowerCase()) integrity = 'mismatch';
      else if (o.state === 'deleted') integrity = 'deleted';
      else integrity = o.signatureValid ? 'verified' : 'tampered';
    }
    return {
      submission: s,
      payload: o?.state === 'opened' ? o.payload : undefined,
      integrity,
      unreadable: o?.state === 'unreadable' ? o.error : undefined,
    };
  });
  const count = (k: Integrity) => responses.filter((r) => r.integrity === k).length;
  const summary: IntegritySummary = {
    onChain: chain?.receipts.length ?? 0,
    stored: rows.length,
    verified: count('verified'),
    deleted: count('deleted'),
    missing: chain ? chain.receipts.filter((r) => !seen.has(r.nullifier)).length : 0,
    problems: count('tampered') + count('not_on_chain') + count('mismatch'),
    checked: !!chain && responses.every((r) => r.integrity !== 'checking'),
  };
  return { responses, summary };
}
