// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The owner's view of a form's fair draw, at the top of Results: when it
// happens, the winners, their claims (opened in this browser), and sealing the
// result on Midnight. Sealing is an owner action signed here; it starts on its
// own the first time a team member opens Results after the draw.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useRouteContext } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLinkIcon, UsersIcon } from 'lucide-react';
import { entryLabel } from '@mitome/contract/draw';
import { fromBase64Url, fromHex, openClaim, type ClaimNote } from '@mitome/crypto';
import { Seal } from '@mitome/ui/components/seal';
import { Button } from '@mitome/ui/components/button';
import { Spinner } from '@mitome/ui/components/spinner';
import { toast } from '@mitome/ui/components/sonner';
import { api, type FormDetail } from '@/lib/api';
import { runOwnerAction } from '@/features/forms/owner-actions';
import type { PublicDraw } from '@/features/respond/types';

interface OwnerDraw {
  draw: {
    winnerCount: number;
    blockHeight: number;
    blockHash: string;
    blockTime: string;
    entries: number;
    winners: string[];
    fingerprint: string;
    recordedTxId: string | null;
    recordedAt: string | null;
  } | null;
  claims: { id: string; receiptId: string; nullifier: string; answerKey: string; box: string; createdAt: string }[];
}

const when = (unix: number) => new Date(unix * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function DrawPanel({ form, publicDraw }: { form: FormDetail; publicDraw: PublicDraw }) {
  const { me, keys } = useRouteContext({ from: '/_app' });
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ['forms', 'detail', form.id, 'draw'],
    queryFn: () => api<OwnerDraw>(`/api/forms/${form.id}/draw`),
    refetchInterval: (query) => (query.state.data?.draw?.recordedTxId ? 60_000 : 10_000),
  });
  const draw = q.data?.draw ?? null;

  // Claims, opened with this member's answer key.
  const claims = useMemo(() => {
    if (!q.data || !form.contractAddress) return [];
    return q.data.claims.map((c) => {
      let note: ClaimNote | null = null;
      try {
        note = openClaim(fromBase64Url(c.box), { formAddress: fromHex(form.contractAddress!), answerPublicKey: fromHex(c.answerKey), secretKey: keys.boxSecretKey });
      } catch {
        note = null;
      }
      return { ...c, note };
    });
  }, [q.data, form.contractAddress, keys.boxSecretKey]);
  const claimed = new Map(claims.map((c) => [c.nullifier, c]));

  // Seal it on Midnight once drawn: signed here with the workspace owner key, relayed by Mitome.
  const [sealing, setSealing] = useState(false);
  const tried = useRef(false);
  const seal = async () => {
    if (!draw || draw.recordedTxId || !me.workspace || !form.contractAddress) return;
    setSealing(true);
    const id = toast.loading('Sealing the draw on Midnight…');
    try {
      const result = await runOwnerAction({ id: form.id, contractAddress: form.contractAddress }, me.workspace.id, keys, { action: 'recordDraw', fingerprint: draw.fingerprint });
      if (result.status === 'done') toast.success('The draw is sealed on Midnight. It can’t be redone.', { id });
      else toast.error(result.error ?? 'That didn’t go through. Try again.', { id });
      await queryClient.invalidateQueries({ queryKey: ['forms', 'detail', form.id, 'draw'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'That didn’t go through.', { id });
    } finally {
      setSealing(false);
    }
  };
  useEffect(() => {
    if (draw && !draw.recordedTxId && !tried.current) {
      tried.current = true;
      void seal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw?.fingerprint, draw?.recordedTxId]);

  return (
    <section className="mx-auto w-full max-w-6xl space-y-5 rounded-2xl bg-background p-5 ring-1 ring-foreground/[0.07] md:p-6">
      <div className="flex flex-wrap items-start gap-4">
        <Seal className="size-11" />
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="text-lg font-title tracking-tight">Draw · {publicDraw.winnerCount.toLocaleString()} {publicDraw.winnerCount === 1 ? 'winner' : 'winners'}</h2>
          <p className="text-sm text-muted-foreground">
            {!draw
              ? publicDraw.state === 'open'
                ? `Entries close ${when(publicDraw.closesAt)}. The winners are drawn a minute later by Midnight’s next block.`
                : 'Entries are closed. Waiting for the next Midnight block to draw the winners.'
              : `Drawn by Midnight block #${draw.blockHeight.toLocaleString()} from ${draw.entries.toLocaleString()} ${draw.entries === 1 ? 'entry' : 'entries'}. ${
                  draw.recordedTxId ? 'Sealed on Midnight.' : 'Not sealed on Midnight yet.'
                }`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {draw && !draw.recordedTxId && (
            <Button size="sm" onClick={() => void seal()} disabled={sealing}>
              {sealing && <Spinner />} Seal on Midnight
            </Button>
          )}
          <Button asChild variant="outline" size="sm">
            <Link to="/f/$slug/entries" params={{ slug: form.slug }} target="_blank">
              <UsersIcon /> Public entries <ExternalLinkIcon />
            </Link>
          </Button>
        </div>
      </div>

      {draw && (
        <div className="space-y-2">
          <p className="text-sm font-medium">
            Winners <span className="font-normal text-muted-foreground">· {claims.length} of {draw.winners.length} claimed</span>
          </p>
          <ul className="divide-y rounded-xl ring-1 ring-foreground/[0.07]">
            {draw.winners.map((w, i) => {
              const c = claimed.get(w);
              return (
                <li key={w} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                  <span className="w-6 text-subtle-foreground tabular-nums">{i + 1}</span>
                  <span className="font-mono">{entryLabel(BigInt(w))}</span>
                  {c ? (
                    <span className="min-w-0 flex-1 truncate">
                      {c.note ? (
                        <>
                          {c.note.contact && <span className="font-medium">{c.note.contact}</span>}
                          {c.note.message && <span className="text-muted-foreground"> · {c.note.message}</span>}
                        </>
                      ) : (
                        <span className="text-muted-foreground">Claimed (sealed to another team member’s key)</span>
                      )}
                    </span>
                  ) : (
                    <span className="flex-1 text-muted-foreground">Not claimed yet</span>
                  )}
                </li>
              );
            })}
          </ul>
          {draw.winners.length === 0 && <p className="text-sm text-muted-foreground">Nobody entered, so there are no winners.</p>}
        </div>
      )}
    </section>
  );
}
