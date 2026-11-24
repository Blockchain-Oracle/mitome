import { useEffect, useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckIcon, CopyIcon, ShieldCheckIcon, Trash2Icon, UsersIcon } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { entryLabel } from '@mitome/contract/draw';
import { Seal } from '@mitome/ui/components/seal';
import { Input } from '@mitome/ui/components/input';
import { Textarea } from '@mitome/ui/components/textarea';
import { claimMySpot } from '@/features/draw/claim';
import { Button } from '@mitome/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@mitome/ui/components/dialog';
import { MitomeMark } from '@mitome/ui/components/mitome-mark';
import { Spinner } from '@mitome/ui/components/spinner';
import { cn } from '@mitome/ui/lib/utils';
import { recallAnswer, type SentAnswer } from '@/features/respond/local-store';
import { deleteMyAnswer } from '@/features/respond/delete';
import { FormPending, ReceiptMissing, publicFormQuery, receiptQuery } from '@/features/respond/queries';
import type { Receipt } from '@/features/respond/types';
import { networkOf } from '@/lib/networks';
import { PublicAnnouncements } from '@/features/inbox/public-announcements';

// A public receipt: proof an answer was counted on Midnight, without who sent
// it or what it said. The browser that sent it can also delete the answer.
export const Route = createFileRoute('/r/$id')({
  staticData: { title: 'Receipt', standalone: true },
  loader: async ({ context, params }) => {
    const receipt = await context.queryClient.ensureQueryData(receiptQuery(params.id));
    return { crumb: `Receipt · ${receipt.form.title}` };
  },
  pendingComponent: FormPending,
  errorComponent: ReceiptMissing,
  component: ReceiptPage,
});

const FINAL = new Set(['recorded', 'rejected']);

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null);

function ReceiptPage() {
  const { id } = Route.useParams();
  const queryClient = useQueryClient();
  const { data: receipt } = useQuery({ ...receiptQuery(id), refetchInterval: (q) => (q.state.data && FINAL.has(q.state.data.status) ? false : 2_000) });
  const [mine, setMine] = useState<SentAnswer | undefined>();
  useEffect(() => {
    void recallAnswer(id).then(setMine);
  }, [id]);
  useFinishIfStale(receipt, mine);

  if (!receipt) return <FormPending />;
  const recorded = receipt.status === 'recorded';
  const deleted = !!receipt.deletedAt;

  return (
    <main className="min-h-svh bg-sidebar px-4 py-10 md:py-20">
      <div className="mx-auto w-full max-w-lg space-y-6">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <MitomeMark className="size-5 text-foreground" />
          Mitome receipt
        </div>
        <section className="overflow-hidden rounded-xl border bg-background shadow-window">
          <div className="space-y-2 border-b p-6">
            <p className="text-sm text-muted-foreground">An answer to</p>
            <h1 className="text-2xl font-title tracking-tight text-balance">{receipt.form.title}</h1>
          </div>
          <ol className="space-y-4 p-6">
            <Step done label="Sent" detail={when(receipt.createdAt)} />
            <Step
              done={recorded}
              active={!recorded && receipt.status !== 'rejected'}
              failed={receipt.status === 'rejected'}
              label={receipt.status === 'rejected' ? 'The network refused this answer' : recorded ? 'Recorded on Midnight' : 'Recording on Midnight…'}
              detail={recorded ? when(receipt.recordedAt) : receipt.status === 'rejected' ? receipt.error : 'Usually under a minute'}
            />
            {deleted && <Step done label="Answer deleted by its sender" detail={when(receipt.deletedAt)} />}
          </ol>
          <dl className="space-y-3 border-t bg-muted/30 p-6 text-sm">
            <Detail label="Receipt" value={receipt.id} />
            <Detail label="Network" value={networkOf(receipt.form.network).label} plain />
            <Detail label="Form contract" value={receipt.form.contractAddress} />
            {networkOf(receipt.form.network).explorer && (
              <div className="flex justify-end">
                <a className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground" href={networkOf(receipt.form.network).explorer!(receipt.form.contractAddress)} target="_blank" rel="noreferrer">
                  See the form’s contract on a Midnight explorer
                </a>
              </div>
            )}
            {receipt.txId && <Detail label="Transaction" value={receipt.txId} />}
          </dl>
        </section>

        {receipt.draw && <DrawResult receipt={receipt} mine={mine} onClaimed={() => void queryClient.invalidateQueries({ queryKey: receiptQuery(id).queryKey })} />}

        <PublicAnnouncements slug={receipt.form.slug} network={receipt.form.network} contractAddress={receipt.form.contractAddress} />

        <section className="flex gap-3 rounded-xl border bg-background p-5 text-sm">
          <ShieldCheckIcon className="mt-0.5 size-5 shrink-0 text-verified" />
          <div className="space-y-1">
            <p className="font-medium">What this proves</p>
            <p className="text-muted-foreground">
              Midnight counted one answer to this form under this receipt. It doesn’t say who sent it or what it said: the answer is sealed, and only the form’s team can open
              it. Nobody, Mitome included, can change it without the change showing.
            </p>
          </div>
        </section>

        {mine && !deleted && recorded && <DeleteAnswer receipt={receipt} mine={mine} onDeleted={() => void queryClient.invalidateQueries({ queryKey: receiptQuery(id).queryKey })} />}
      </div>
    </main>
  );
}

function Step({ label, detail, done, active, failed }: { label: string; detail?: string | null; done?: boolean; active?: boolean; failed?: boolean }) {
  return (
    <li className="flex gap-3">
      <span
        className={cn(
          'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full',
          done ? 'bg-verified text-white' : failed ? 'bg-destructive text-white' : 'border border-border-strong',
        )}
      >
        {done ? <CheckIcon className="size-3" strokeWidth={3} /> : active ? <Spinner className="size-3" /> : null}
      </span>
      <div>
        <p className={cn('text-sm font-medium', !done && !failed && 'text-muted-foreground')}>{label}</p>
        {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
      </div>
    </li>
  );
}

function Detail({ label, value, plain }: { label: string; value: string; plain?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1">
        <span className={cn('truncate', !plain && 'font-mono text-xs')}>{value}</span>
        {!plain && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Copy ${label.toLowerCase()}`}
            onClick={() => {
              void navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
          </Button>
        )}
      </dd>
    </div>
  );
}

function DeleteAnswer({ receipt, mine, onDeleted }: { receipt: Receipt; mine: SentAnswer; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const remove = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await deleteMyAnswer(receipt.id, receipt.form.contractAddress);
      setOpen(false);
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t delete it. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="flex items-center justify-between gap-4 rounded-xl border bg-background p-5 text-sm">
      <div className="space-y-1">
        <p className="font-medium">You sent this answer from this browser</p>
        <p className="text-muted-foreground">You can delete it. The receipt stays, so the count doesn’t change.</p>
      </div>
      <Button variant="outline" className="shrink-0 text-destructive" onClick={() => setOpen(true)}>
        <Trash2Icon />
        Delete my answer
      </Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete your answer?</DialogTitle>
            <DialogDescription>
              The form’s team won’t be able to read it any more, and it can’t be brought back. Midnight keeps the receipt that an answer was counted, so you can’t answer this
              form again.
            </DialogDescription>
          </DialogHeader>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Keep it
            </Button>
            <Button variant="destructive" onClick={() => void remove()} disabled={busy}>
              {busy && <Spinner />}
              Delete for good
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/**
 * If this browser sent the answer and its proof went stale while the person was
 * away, make the new proof now (the secret and pass are only here).
 */
function useFinishIfStale(receipt: Receipt | undefined, mine: SentAnswer | undefined) {
  const queryClient = useQueryClient();
  const stale = receipt?.status === 'rebuild' && !!mine;
  const id = receipt?.id;
  const slug = receipt?.form.slug;
  useEffect(() => {
    if (!stale || !id || !slug || !mine) return;
    const abort = new AbortController();
    void (async () => {
      const form = await queryClient.fetchQuery(publicFormQuery(slug));
      const { openEngine } = await import('@/features/respond/engine');
      const engine = await openEngine(form);
      await engine.follow(id, { answerKey: { secretKey: mine.answerSecretKey, publicKey: mine.answerPublicKey }, pass: mine.pass, nullifier: mine.nullifier }, () => {
        void queryClient.invalidateQueries({ queryKey: receiptQuery(id).queryKey });
      }, abort.signal);
      engine.stop();
    })().catch(() => undefined);
    return () => abort.abort();
  }, [stale, id, slug, mine, queryClient]);
}

/** This entry's place in the form's fair draw: waiting, won (and claim), or not this time. */
function DrawResult({ receipt, mine, onClaimed }: { receipt: Receipt; mine: SentAnswer | undefined; onClaimed: () => void }) {
  const d = receipt.draw!;
  const entries = (
    <Link to="/f/$slug/entries" params={{ slug: receipt.form.slug }} className="inline-flex items-center gap-1.5 font-medium underline-offset-4 hover:underline">
      <UsersIcon className="size-4" /> See all entries and check the draw
    </Link>
  );
  if (d.won === null) {
    return (
      <section className="space-y-3 rounded-xl border bg-background p-5 text-sm">
        <p className="font-medium">You’re in the draw</p>
        <p className="text-muted-foreground">
          {d.winnerCount.toLocaleString()} {d.winnerCount === 1 ? 'winner is' : 'winners are'} drawn after{' '}
          {new Date(d.drawAt * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}, by Midnight’s next block. Nobody knows it in advance. Come back to
          this receipt to see if you won.
        </p>
        {entries}
      </section>
    );
  }
  if (!d.won) {
    return (
      <section className="space-y-3 rounded-xl border bg-background p-5 text-sm">
        <p className="font-medium">Not this time</p>
        <p className="text-muted-foreground">Your entry was in the draw and the dice picked others. Thanks for entering.</p>
        {entries}
      </section>
    );
  }
  return (
    <section className="space-y-4 rounded-xl bg-seal-soft p-6 ring-1 ring-seal/30">
      <div className="flex items-center gap-4">
        <Seal className="size-14 animate-in zoom-in-50 fade-in duration-500" />
        <div>
          <p className="text-xl font-title tracking-tight">You won</p>
          <p className="text-sm text-muted-foreground">
            Entry <span className="font-mono">{mine ? entryLabel(BigInt(mine.nullifier)) : ''}</span> was drawn.
          </p>
        </div>
      </div>
      {d.claimed ? (
        <p className="text-sm">Your spot is claimed. The form’s team has your note.</p>
      ) : mine ? (
        <ClaimForm receipt={receipt} mine={mine} onClaimed={onClaimed} />
      ) : (
        <p className="text-sm text-muted-foreground">Open this receipt in the browser you entered from to claim your spot.</p>
      )}
      {entries}
    </section>
  );
}

function ClaimForm({ receipt, mine, onClaimed }: { receipt: Receipt; mine: SentAnswer; onClaimed: () => void }) {
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await claimMySpot(receipt, mine, { message: message.trim(), contact: contact.trim() || undefined });
      onClaimed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t send your claim. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="text-sm text-muted-foreground">Tell the form’s team how to reach you about your spot. Only they can read it.</p>
      <Input placeholder="Where to send it (email, handle, …)" value={contact} onChange={(e) => setContact(e.target.value)} maxLength={200} />
      <Textarea placeholder="A note for the team (optional)" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} rows={3} />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy || (!message.trim() && !contact.trim())}>
        {busy && <Spinner />} Claim my spot
      </Button>
    </form>
  );
}

