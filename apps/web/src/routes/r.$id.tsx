import { useEffect, useState, type ReactNode } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRightIcon, CalendarDaysIcon, CheckIcon, ChevronDownIcon, CopyIcon, MapPinIcon, ShieldCheckIcon, Trash2Icon, UsersIcon, XIcon } from 'lucide-react';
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
import { MidnightMark } from '@mitome/ui/components/midnight-mark';
import { MoveToPhone, TicketPass } from '@/features/tickets/ticket-pass';
import { takeMovedTicket } from '@/features/tickets/ticket-code';
import { AddToCalendar } from '@/features/tickets/add-to-calendar';
import { RemindMe } from '@/features/tickets/remind-me';
import { eventWhen, mapsUrl } from '@/features/tickets/event';
import { ContactOrganiser } from '@/features/tickets/contact';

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
/** How often a shown ticket asks whether it has been scanned. */
const TICKET_POLL_MS = 4_000;

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null);
/** The receipt's grid cells: day and time, short enough for half a phone's width (the year is in the line above). */
const whenShort = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : null);

function ReceiptPage() {
  const { id } = Route.useParams();
  const queryClient = useQueryClient();
  const { data: receipt } = useQuery({
    ...receiptQuery(id),
    refetchInterval: (q) => {
      const r = q.state.data;
      if (!r || !FINAL.has(r.status)) return 2_000;
      // A ticket waiting at the door: flips to "Checked in" the moment it's scanned.
      return r.ticket?.holds && !r.ticket.checkedInAt ? TICKET_POLL_MS : false;
    },
  });
  const [mine, setMine] = useState<SentAnswer | undefined>();
  const answerKey = receipt?.answerKey;
  useEffect(() => {
    // A ticket moved here from another device arrives in the link's fragment; otherwise, this browser's own.
    void (async () => setMine((await takeMovedTicket(id, answerKey)) ?? (await recallAnswer(id))))();
  }, [id, answerKey]);
  useFinishIfStale(receipt, mine);

  if (!receipt) return <FormPending />;
  const recorded = receipt.status === 'recorded';
  const deleted = !!receipt.deletedAt;

  const rejected = receipt.status === 'rejected';
  const net = networkOf(receipt.form.network);
  const status = rejected ? 'Not recorded' : recorded ? 'Entry recorded' : 'Recording on Midnight…';
  const subtitle = rejected ? receipt.error ?? 'The network refused this answer.' : recorded ? `Recorded on ${net.label}, ${when(receipt.recordedAt)}` : 'Usually under a minute.';

  return (
    <main className="min-h-svh bg-canvas px-4 py-10 md:py-16">
      <div className="mx-auto w-full max-w-md space-y-5">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span className="flex items-center gap-2">
            <MitomeMark className="size-5 text-foreground" />
            Receipt
          </span>
          <Link to="/f/$slug/entries" params={{ slug: receipt.form.slug }} className="flex items-center gap-1 hover:text-foreground">
            <UsersIcon className="size-4" /> All entries
          </Link>
        </div>

        {recorded && receipt.ticket?.holds && <TicketPass receipt={receipt} mine={mine} />}

        <section className="overflow-hidden rounded-2xl border bg-background shadow-window">
          {/* The ticket's top: the seal, stamped once the entry is on Midnight, over a faint field of seals. */}
          <div className="relative flex h-36 items-center justify-center overflow-hidden border-b bg-chalk">
            <div aria-hidden className="absolute inset-0 bg-[url(/favicon.svg)] bg-[length:26px_26px] opacity-[0.06] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" />
            {recorded ? (
              <Seal className="relative size-20 -rotate-6 text-seal duration-500 ease-out animate-in fade-in zoom-in-150 spin-in-12 motion-reduce:animate-none" title="Recorded on Midnight" />
            ) : rejected ? (
              <span className="relative flex size-16 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                <XIcon className="size-7" />
              </span>
            ) : (
              <span className="relative flex size-20 items-center justify-center">
                <span aria-hidden className="absolute inset-0 animate-[spin_8s_linear_infinite] rounded-full border-2 border-dashed border-foreground/20 motion-reduce:animate-none" />
                <Spinner className="size-5 text-muted-foreground" />
              </span>
            )}
          </div>
          <div className="space-y-2 px-6 pt-5 pb-5 text-center">
            <p className={cn('eyebrow', recorded ? 'text-seal' : rejected ? 'text-destructive' : '')} aria-live="polite">
              {status}
            </p>
            <h1 className="text-[22px] leading-snug font-title tracking-tight text-balance">{receipt.form.title}</h1>
            <p className="text-sm text-muted-foreground">{deleted ? `Answer deleted by its sender, ${when(receipt.deletedAt)}` : subtitle}</p>
          </div>
          <dl className="grid grid-cols-2 gap-px border-t bg-border text-sm">
            <Cell label="Entry" value={mine ? entryLabel(BigInt(mine.nullifier)) : (receipt.entry ?? `${receipt.id.slice(0, 12)}…`)} mono />
            <Cell
              label="Network"
              value={
                <span className="flex items-center gap-1.5">
                  <MidnightMark className="size-3.5 text-midnight" title="" aria-hidden />
                  {net.short}
                </span>
              }
            />
            <Cell label="Sent" value={whenShort(receipt.createdAt) ?? '…'} />
            <Cell label="Recorded" value={recorded ? (whenShort(receipt.recordedAt) ?? '…') : rejected ? 'No' : 'Recording…'} />
          </dl>
          <details className="group border-t">
            <summary className="flex cursor-pointer list-none items-center justify-between px-6 py-3.5 text-sm text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
              Proof details
              <ChevronDownIcon className="size-4 transition-transform group-open:rotate-180" />
            </summary>
            <dl className="space-y-3 border-t bg-muted/30 px-6 py-4 text-sm">
              <Detail label="Receipt" value={receipt.id} />
              <Detail label="Form contract" value={receipt.form.contractAddress} />
              {receipt.txId && <Detail label="Transaction" value={receipt.txId} />}
              {net.explorer && (
                <a className="inline-flex items-center gap-1 text-xs text-muted-foreground underline underline-offset-4 hover:text-midnight" href={net.explorer(receipt.form.contractAddress)} target="_blank" rel="noreferrer">
                  See the form’s contract on a Midnight explorer <ArrowUpRightIcon className="size-3" />
                </a>
              )}
            </dl>
          </details>
        </section>

        <ReceiptActions receiptId={receipt.id} mine={mine} />

        {receipt.draw && <DrawResult receipt={receipt} mine={mine} onClaimed={() => void queryClient.invalidateQueries({ queryKey: receiptQuery(id).queryKey })} />}

        {receipt.form.event && !(recorded && receipt.ticket?.holds) && <EventCard receipt={receipt} event={receipt.form.event} />}

        {receipt.form.contact && <ContactOrganiser contact={receipt.form.contact} className="rounded-xl border bg-background p-4" />}

        <PublicAnnouncements slug={receipt.form.slug} network={receipt.form.network} contractAddress={receipt.form.contractAddress} />

        <section className="flex gap-3 rounded-xl border bg-background p-5 text-sm">
          <ShieldCheckIcon className="mt-0.5 size-5 shrink-0 text-midnight" />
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

function Cell({ label, value, mono }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="space-y-1 bg-background px-5 py-3.5">
      <dt className="eyebrow">{label}</dt>
      <dd className={cn('truncate', mono && 'font-mono text-[13px]')}>{value}</dd>
    </div>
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
          this receipt to see if you won{receipt.ticket ? '. If you did, your ticket appears here' : ''}.
        </p>
        <AddToCalendar
          size="sm"
          entry={{ title: `${receipt.form.title}: winners drawn`, event: { startsAt: d.drawAt, endsAt: d.drawAt + 900, timeZone: receipt.form.event?.timeZone }, url: `${window.location.origin}/r/${receipt.id}`, note: 'See if you won:' }}
        />
        <RemindMe receiptId={receipt.id} size="sm" label="Tell me when it’s drawn" />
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

/** The event this entry is for, on every receipt (the ticket shows it when there is one). */
function EventCard({ receipt, event }: { receipt: Receipt; event: NonNullable<Receipt['form']['event']> }) {
  const map = event.place ? mapsUrl(event.place) : null;
  return (
    <section className="space-y-3 rounded-xl border bg-background p-5 text-sm">
      <p className="eyebrow">The event</p>
      <div className="space-y-1.5">
        <p className="flex items-center gap-2">
          <CalendarDaysIcon className="size-4 shrink-0 text-muted-foreground" />
          {eventWhen(event)}
        </p>
        {event.place && (
          <p className="flex items-start gap-2">
            <MapPinIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            {map ? (
              <a href={map} target="_blank" rel="noreferrer" className="underline decoration-current/30 underline-offset-4 hover:decoration-current">
                {event.place}
              </a>
            ) : (
              event.place
            )}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <AddToCalendar size="sm" entry={{ title: receipt.form.title, event, url: `${window.location.origin}/r/${receipt.id}`, note: 'Your receipt:' }} />
        {event.startsAt * 1000 > Date.now() && <RemindMe receiptId={receipt.id} size="sm" />}
      </div>
    </section>
  );
}

/** Keep this receipt: copy its link, take the entry to another device, or see every entry from this browser. */
function ReceiptActions({ receiptId, mine }: { receiptId: string; mine: SentAnswer | undefined }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          void navigator.clipboard.writeText(`${window.location.origin}/r/${receiptId}`);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <CheckIcon /> : <CopyIcon />} {copied ? 'Link copied' : 'Copy link'}
      </Button>
      {mine && <MoveToPhone mine={mine} label="Open on another device" variant="outline" />}
      <Link to="/my-entries" className="ml-auto inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        Your entries <ArrowUpRightIcon className="size-3.5" />
      </Link>
    </div>
  );
}
